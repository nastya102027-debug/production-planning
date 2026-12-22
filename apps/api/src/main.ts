import {productKind} from "./product-kind.js";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import argon2 from "argon2";
import path from "node:path";
import { rateLimit } from "express-rate-limit";
import { PrismaClient, Prisma, UserRole, OperationStatus } from "@prisma/client";
import { z } from "zod";
import { addWorkingDays, isDateOnly, parseDateOnly } from "./working-days.js";

import { productionRouter } from "./production.js";
import { chatRouter } from "./chat.js";
import { createEventHub } from "./event-hub.js";
import { intakeRouter, orderFilesRouter } from "./order-files.js";
import { ProductionError } from "./production-rules.js";
import { staffRouter } from "./staff.js";
import { dashboardTotals } from "./dashboard.js";
import { parseImportedOrders, previewOrderCsv } from "./order-csv.js";
import { isReadOnlyViolation, seesEverything } from "./access.js";
import { oneCClientFromEnv } from "./one-c-client.js";
import { syncOneCOrders } from "./one-c-sync.js";

const prisma = new PrismaClient();
const app = express();
const production = process.env.NODE_ENV === "production";
const webOrigin = process.env.WEB_ORIGIN ?? process.env.RENDER_EXTERNAL_URL;
if (production && (!webOrigin || new URL(webOrigin).protocol !== "https:")) throw new Error("Production requires an HTTPS WEB_ORIGIN");
app.disable("x-powered-by");
if (process.env.TRUST_PROXY_HOPS) app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
const configuredSecret = process.env.SESSION_SECRET;
if (!configuredSecret || configuredSecret.length < 32) throw new Error("SESSION_SECRET должен содержать минимум 32 символа");
const secret: string = configuredSecret;

type Session = { sub: string; role: UserRole };
declare global { namespace Express { interface Request { session?: Session } } }

app.use(helmet());
app.use(cors({ origin: webOrigin ?? "http://localhost:5173", credentials: true }));
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  // приёмник 1С ходит не из браузера и без куки — его пускает ключ, а не источник запроса
  if (production && !["GET", "HEAD", "OPTIONS"].includes(req.method) && req.path !== "/1c/files" && req.get("origin") !== webOrigin) return res.status(403).json({ message: "Недопустимый источник запроса" });
  next();
});
app.use("/api/1c", intakeRouter(prisma));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

async function auth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = jwt.verify(req.cookies.session ?? "", secret) as unknown as Session;
    const user = await prisma.user.findFirst({ where: { id: token.sub, active: true }, select: { id: true, role: true } });
    if (!user) return res.status(401).json({ message: "Требуется вход" });
    if (isReadOnlyViolation(user.role, req.method, req.originalUrl.split("?")[0])) return res.status(403).json({ message: "У директора доступ только на просмотр" });
    req.session = { sub: user.id, role: user.role }; next();
  } catch { res.status(401).json({ message: "Требуется вход" }); }
}
// разделы Планера; директору они открыты на просмотр — изменения для него отсекает auth
function planner(req: Request, res: Response, next: NextFunction) {
  if (!seesEverything(req.session?.role)) return res.status(403).json({ message: "Недостаточно прав" });
  next();
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.post("/api/auth/login", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, skipSuccessfulRequests: true }), async (req, res) => {
  const data=z.object({login:z.string().min(1),password:z.string().min(7)}).safeParse(req.body);
  if(!data.success) return res.status(400).json({message:"Проверьте логин и пароль"});
  const user=await prisma.user.findUnique({where:{login:data.data.login}});
  if(!user?.active || !(await argon2.verify(user.passwordHash,data.data.password))) return res.status(401).json({message:"Неверный логин или пароль"});
  const token=jwt.sign({sub:user.id,role:user.role},secret,{expiresIn:"12h"});
  res.cookie("session",token,{httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",maxAge:12*60*60*1000});
  res.json({id:user.id,firstName:user.firstName,lastName:user.lastName,role:user.role});
});
app.post("/api/auth/logout", (_req,res)=>{res.clearCookie("session");res.status(204).end();});
app.get("/api/me",auth,async(req,res)=>{
  const user=await prisma.user.findUnique({where:{id:req.session!.sub},select:{id:true,firstName:true,lastName:true,role:true,workCenters:{select:{workCenter:{select:{id:true,name:true}}}}}});
  if(!user)return res.status(401).json({message:"Пользователь не найден"});res.json(user);
});
app.get("/api/work-centers",auth,async(req,res)=>{
  if(seesEverything(req.session!.role))return res.json(await prisma.workCenter.findMany({where:{active:true},orderBy:{name:"asc"}}));
  const links=await prisma.userWorkCenter.findMany({where:{userId:req.session!.sub},select:{workCenter:true}});res.json(links.map(x=>x.workCenter));
});
app.get("/api/work-centers/rates",auth,planner,async(_req,res)=>res.json((await prisma.workCenter.findMany({where:{active:true},select:{id:true,name:true,hourlyRate:true},orderBy:{name:"asc"}})).map(center=>({...center,hourlyRate:center.hourlyRate===null?null:Number(center.hourlyRate)}))));
app.put("/api/work-centers/:id/rate",auth,planner,async(req,res)=>{const id=z.string().uuid().parse(req.params.id),input=z.object({hourlyRate:z.number().finite().min(0).max(1000000).nullable()}).parse(req.body);const center=await prisma.workCenter.update({where:{id},data:{hourlyRate:input.hourlyRate},select:{id:true,name:true,hourlyRate:true}}).catch(()=>null);if(!center)throw new ProductionError(404,"Участок не найден");await prisma.auditLog.create({data:{actorId:req.session!.sub,action:"WORK_CENTER_RATE_UPDATED",entityType:"WorkCenter",entityId:id,after:input}});res.json({...center,hourlyRate:center.hourlyRate===null?null:Number(center.hourlyRate)});});
app.get("/api/stop-reasons",auth,async(_req,res)=>res.json(await prisma.stopReasonCatalog.findMany({where:{active:true},orderBy:{name:"asc"}})));
app.get("/api/stop-reasons/manage",auth,planner,async(_req,res)=>res.json(await prisma.stopReasonCatalog.findMany({orderBy:{name:"asc"}})));
app.post("/api/stop-reasons",auth,planner,async(req,res)=>{const name=z.object({name:z.string().trim().min(1).max(200)}).parse(req.body).name;try{const reason=await prisma.stopReasonCatalog.create({data:{name}});await prisma.auditLog.create({data:{actorId:req.session!.sub,action:"STOP_REASON_CREATED",entityType:"StopReasonCatalog",entityId:reason.id,after:{name}}});res.status(201).json(reason);}catch{res.status(409).json({message:"Такая причина уже есть"});}});
app.patch("/api/stop-reasons/:id",auth,planner,async(req,res)=>{const id=z.string().uuid().parse(req.params.id),input=z.object({active:z.boolean()}).parse(req.body);const reason=await prisma.stopReasonCatalog.update({where:{id},data:input});await prisma.auditLog.create({data:{actorId:req.session!.sub,action:"STOP_REASON_UPDATED",entityType:"StopReasonCatalog",entityId:id,after:input}});res.json(reason);});
const operationStatusCodes=["QUEUED","IN_PROGRESS","PAUSED","COMPLETED","CANCELLED"] as const;
const operationStatusInput=z.object({name:z.string().trim().min(1).max(80),color:z.string().regex(/^#[0-9a-fA-F]{6}$/,"Цвет должен быть в формате #RRGGBB")});
app.get("/api/operation-statuses",auth,async(_req,res)=>res.json(await prisma.operationStatusCatalog.findMany()));
app.put("/api/operation-statuses/:code",auth,planner,async(req,res)=>{const code=z.enum(operationStatusCodes).parse(req.params.code) as OperationStatus,input=operationStatusInput.parse(req.body);const status=await prisma.operationStatusCatalog.update({where:{code},data:input});await prisma.auditLog.create({data:{actorId:req.session!.sub,action:"OPERATION_STATUS_UPDATED",entityType:"OperationStatusCatalog",entityId:code,before:{code},after:input}});res.json(status);});
const mappingInput=z.object({targetField:z.enum(["productionOrderNumber","customerOrderNumber","organization","dueDate","itemName","quantity","unitPrice"]),sourceField:z.string().trim().min(1).max(200),active:z.boolean()});
app.get("/api/integrations/1c/mapping",auth,planner,async(_req,res)=>res.json(await prisma.integrationFieldMapping.findMany({where:{source:"1C"},orderBy:{targetField:"asc"}})));
app.put("/api/integrations/1c/mapping",auth,planner,async(req,res)=>{const rows=z.array(mappingInput).max(7).parse(req.body);const unique=new Set(rows.map(row=>row.targetField));if(unique.size!==rows.length)return res.status(400).json({message:"Поле заказа нельзя сопоставить дважды"});await prisma.$transaction(async tx=>{await tx.integrationFieldMapping.deleteMany({where:{source:"1C"}});if(rows.length)await tx.integrationFieldMapping.createMany({data:rows.map(row=>({...row,source:"1C"}))});await tx.auditLog.create({data:{actorId:req.session!.sub,action:"INTEGRATION_MAPPING_UPDATED",entityType:"Integration",after:{source:"1C",fields:rows.map(row=>row.targetField)}}});});res.json(await prisma.integrationFieldMapping.findMany({where:{source:"1C"},orderBy:{targetField:"asc"}}));});
let oneCSyncRunning=false;
app.post("/api/integrations/1c/sync",auth,planner,async(req,res)=>{
  if(oneCSyncRunning)return res.status(409).json({message:"Обмен с 1С уже выполняется"});
  oneCSyncRunning=true;
  try{res.json(await syncOneCOrders(prisma,oneCClientFromEnv(),req.session!.sub));}
  finally{oneCSyncRunning=false;}
});
const hub = createEventHub();
app.use("/api/chat", auth, chatRouter(prisma, hub));
app.use("/api", auth, orderFilesRouter(prisma));
app.use("/api", auth, productionRouter(prisma, hub));
app.get("/api/planner/dashboard",auth,planner,async(_req,res)=>{
  const [orders,stopped,problems]=await prisma.$transaction([
    prisma.order.findMany({where:{archivedAt:null},select:{id:true,productionOrderNumber:true,status:true,dueDate:true,procurement:{select:{status:true}},items:{select:{quantity:true,completedQuantity:true,unitPrice:true,launchItems:{select:{quantity:true}}}}}}),
    prisma.operation.count({where:{status:"PAUSED"}}),
    prisma.notificationRecipient.count({where:{userId:_req.session!.sub,readAt:null}})
  ]);
  res.json({groups:dashboardTotals(orders),stopped,unread:problems,asOf:new Date().toISOString()});
});
app.get("/api/planner/summary",auth,planner,async(_req,res)=>{
  const [orders,inProcurement,operations,stopped]=await Promise.all([
    prisma.order.count({where:{archivedAt:null}}),prisma.procurement.count({where:{status:{not:"READY"}}}),
    prisma.operation.count({where:{status:{in:["QUEUED","IN_PROGRESS","PAUSED"]}}}),prisma.operation.count({where:{status:"PAUSED"}})
  ]);res.json({orders,inProcurement,operations,stopped});
});
app.get("/api/planner/search",auth,planner,async(req,res)=>{
  const query=z.object({q:z.string().trim().min(2).max(100)}).parse(req.query).q;
  const contains={contains:query,mode:"insensitive" as const};
  const [orders,launches,operations,users]=await Promise.all([
    prisma.order.findMany({where:{archivedAt:null,OR:[{productionOrderNumber:contains},{customerOrderNumber:contains},{items:{some:{name:contains}}}]},select:{id:true,productionOrderNumber:true,customerOrderNumber:true},take:6}),
    prisma.productionLaunch.findMany({where:{number:contains},select:{id:true,number:true,order:{select:{productionOrderNumber:true}}},take:6}),
    prisma.operation.findMany({where:{OR:[{title:contains},{launchItem:{orderItem:{name:contains}}}]},select:{id:true,title:true,workCenterId:true,launchItem:{select:{orderItem:{select:{name:true,order:{select:{productionOrderNumber:true}}}}}}},take:6}),
    prisma.user.findMany({where:{role:"EMPLOYEE",active:true,OR:[{firstName:contains},{lastName:contains},{login:contains}]},select:{id:true,firstName:true,lastName:true},take:6})
  ]);
  res.json({items:[...orders.map(row=>({type:"order",id:row.id,title:`Заказ № ${row.productionOrderNumber}`,detail:row.customerOrderNumber||"Без номера покупателя"})),...launches.map(row=>({type:"launch",id:row.id,title:`Запуск № ${row.number}`,detail:`Заказ № ${row.order.productionOrderNumber}`})),...operations.map(row=>({type:"operation",id:row.id,centerId:row.workCenterId,title:row.title,detail:`${row.launchItem.orderItem.name} · заказ № ${row.launchItem.orderItem.order.productionOrderNumber}`})),...users.map(row=>({type:"employee",id:row.id,title:`${row.lastName} ${row.firstName}`,detail:"Сотрудник"}))]});
});

const orderItemInput = z.object({
  name: z.string().trim().min(1).max(200),
  quantity: z.number().int().positive(),
  unitPrice: z.number().nonnegative(),
  comment: z.string().trim().max(1000).nullable().optional()
});
const createOrderInput = z.object({
  productionOrderNumber: z.string().trim().min(1).max(80),
  customerOrderNumber: z.string().trim().min(1).max(80).optional(),
  organization: z.enum(["IP_VETROV", "LATUNING", "ECONTRID"]),
  drawingApprovalDate: z.string().refine(isDateOnly, "Укажите корректную дату согласования чертежей"),
  productionLeadDays: z.number().int().positive().max(3650),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "CRITICAL"]).default("NORMAL"),
  comment: z.string().trim().max(2000).optional(),
  items: z.array(orderItemInput).min(1).max(200)
});

function presentOrder(order: any) {
  const items = order.items.map((item: any) => ({
    ...item,productKind:productKind(order,item),
    unitPrice: Number(item.unitPrice),
    total: Number(item.unitPrice) * item.quantity,
    completedTotal: Number(item.unitPrice) * item.completedQuantity
  }));
  return {
    ...order,
    items,
    total: items.reduce((sum: number, item: any) => sum + item.total, 0),
    completedTotal: items.reduce((sum: number, item: any) => sum + item.completedTotal, 0)
  };
}

const contractorCenters=new Set(["Лазер","Гибка","Нитрид","Малярка Порошок"]);
function operationMoney(operation:any,now:Date){
  const seconds=operation.timeEntries.reduce((sum:number,entry:any)=>sum+Math.max(0,((entry.finishedAt??(operation.status==="IN_PROGRESS"?now:entry.startedAt)).getTime()-entry.startedAt.getTime())/1000),0);
  const rate=Number(operation.hourlyRate??operation.workCenter.hourlyRate??0);
  return {seconds,rate,amount:seconds/3600*rate};
}
function orderFinance(order:any,now:Date){
  const income=new Map<string,number>(),expense=new Map<string,number>(),missingRates=new Set<string>();
  for(const item of order.items)for(const launch of item.launchItems)for(const operation of launch.operations){
    if(operation.status==="QUEUED"||operation.status==="CANCELLED")continue;
    const money=operationMoney(operation,now);if(!money.rate)missingRates.add(operation.workCenter.name);
    if(order.organization==="ECONTRID")income.set(operation.workCenter.name,(income.get(operation.workCenter.name)??0)+money.amount);
    if(contractorCenters.has(operation.workCenter.name))expense.set(operation.workCenter.name,(expense.get(operation.workCenter.name)??0)+money.amount);
  }
  const rows=(values:Map<string,number>)=>[...values.entries()].map(([workCenter,amount])=>({workCenter,amount:Math.round(amount*100)/100})).sort((a,b)=>b.amount-a.amount||a.workCenter.localeCompare(b.workCenter,"ru"));
  const total=(values:{amount:number}[])=>Math.round(values.reduce((sum,row)=>sum+row.amount,0)*100)/100;
  const incomeRows=rows(income),expenseRows=rows(expense);
  return {orderId:order.id,income:order.organization==="ECONTRID"?{total:total(incomeRows),centers:incomeRows}:null,contractor:{total:total(expenseRows),centers:expenseRows},missingRates:[...missingRates].sort((a,b)=>a.localeCompare(b,"ru"))};
}

app.get("/api/orders/finance",auth,planner,async(req,res)=>{
  const ids=z.string().max(5000).optional().parse(req.query.ids)?.split(",").filter(Boolean)??[];
  if(!ids.length)return res.json({items:[]});if(ids.length>100)throw new ProductionError(400,"Слишком много заказов");
  const orders=await prisma.order.findMany({where:{id:{in:ids},archiveClearedAt:null},include:{items:{where:{archivedAt:null},include:{launchItems:{include:{operations:{include:{workCenter:true,timeEntries:true}}}}}}}});
  res.json({items:orders.map(order=>orderFinance(order,new Date()))});
});

app.get("/api/orders/source-statuses", auth, planner, async (_req,res)=>{
  const rows=await prisma.order.findMany({where:{sourceStatus:{not:null},archiveClearedAt:null},
    distinct:["sourceStatus"],select:{sourceStatus:true},orderBy:{sourceStatus:"asc"}});
  res.json(rows.map(row=>row.sourceStatus));
});

app.get("/api/orders", auth, planner, async (req, res) => {
  const query = z.object({
    search: z.string().trim().max(100).optional(), archived: z.enum(["true", "false"]).optional(),
    sourceStatus:z.string().trim().min(1).optional(),
    status: z.enum(["DRAFT","PROCUREMENT","READY_FOR_LAUNCH","IN_PRODUCTION","PARTIALLY_READY","COMPLETED","ARCHIVED"]).optional(),
    organization: z.enum(["IP_VETROV","LATUNING","ECONTRID"]).optional(), source: z.enum(["1C","MANUAL"]).optional(),
    from: z.string().refine(isDateOnly).optional(), to: z.string().refine(isDateOnly).optional()
  }).parse(req.query);
  const dateRange={...(query.from?{gte:parseDateOnly(query.from)}:{}),...(query.to?{lt:new Date(parseDateOnly(query.to).getTime()+86_400_000)}:{})};
  const filters:Prisma.OrderWhereInput[]=[];
  if(query.from||query.to)filters.push({OR:[{sourceCreatedAt:dateRange},{sourceCreatedAt:null,createdAt:dateRange}]});
  if(query.search){const contains={contains:query.search,mode:"insensitive" as const};filters.push({OR:[{productionOrderNumber:contains},{customerOrderNumber:contains},{internalCustomerNumber:contains},{customer:contains}]});}
  const orders = await prisma.order.findMany({
    where: {
      archivedAt: query.archived === "true" ? { not: null } : null, archiveClearedAt:null,
      ...(query.sourceStatus?{sourceStatus:query.sourceStatus}:query.status?{status:query.status,sourceStatus:null}:{}), ...(query.organization?{organization:query.organization}:{}),
      ...(query.source==="1C"?{externalSource:"1C"}:query.source==="MANUAL"?{externalSource:null}:{}),
      AND:filters
    },
    include: { items: { where: { archivedAt: null } }, procurement: true, _count:{select:{launches:true}} },
    orderBy: [{ sourceCreatedAt: { sort:"desc",nulls:"last" } }, { createdAt: "desc" }],
    take: 100
  });
  res.json(orders.map(presentOrder));
});

app.get("/api/orders/export", auth, planner, async (req, res) => {
  const query = z.object({ search: z.string().trim().max(100).optional(), archived: z.enum(["true", "false"]).optional() }).parse(req.query);
  const orders = await prisma.order.findMany({
    where: {
      archivedAt: query.archived === "true" ? { not: null } : null, archiveClearedAt: null,
      ...(query.search ? { OR: [
        { productionOrderNumber: { contains: query.search, mode: "insensitive" } },
        { customerOrderNumber: { contains: query.search, mode: "insensitive" } },
        { customer: { contains: query.search, mode: "insensitive" } }
      ] } : {})
    },
    include: { items: { where: { archivedAt: null } }, },
    orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
    take: 5000
  });
  const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const rows = [["Производство №", "Заказ клиента №", "Организация", "Статус", "Срок", "Позиция", "Количество", "Цена за единицу", "Сумма"]];
  for (const order of orders) for (const item of order.items) rows.push([
    order.productionOrderNumber, order.customerOrderNumber, order.organization, order.sourceStatus||order.status,
    order.dueDate?.toISOString().slice(0, 10), item.name, item.quantity, Number(item.unitPrice).toFixed(2),
    (Number(item.unitPrice) * item.quantity).toFixed(2)
  ] as string[]);
  res.setHeader("Content-Disposition", `attachment; filename="production-orders.csv"`);
  res.type("text/csv").send("\uFEFF" + rows.map(row => row.map(escape).join(",")).join("\r\n"));
});

app.post("/api/orders/import/preview", auth, planner, async (req, res) => {
  const csv = z.object({ csv: z.string().max(5_000_000) }).parse(req.body).csv;
  res.json(previewOrderCsv(csv));
});

app.post("/api/orders/import", auth, planner, async (req, res) => {
  const csv=z.object({csv:z.string().max(5_000_000)}).parse(req.body).csv, preview=previewOrderCsv(csv);
  if(preview.errors.length)return res.status(400).json({message:"Исправьте ошибки в CSV перед импортом",errors:preview.errors});
  const imported=parseImportedOrders(csv); if(!imported.length)return res.status(400).json({message:"В файле нет позиций заказов"});
  const duplicates=await prisma.order.findMany({where:{productionOrderNumber:{in:imported.map(order=>order.productionOrderNumber)}},select:{productionOrderNumber:true}});
  if(duplicates.length)return res.status(409).json({message:`Заказы уже существуют: ${duplicates.map(order=>order.productionOrderNumber).join(", ")}`});
  await prisma.$transaction(async tx=>{for(const order of imported){const created=await tx.order.create({data:{productionOrderNumber:order.productionOrderNumber,customerOrderNumber:order.customerOrderNumber,organization:order.organization,status:order.status,dueDate:order.dueDate?parseDateOnly(order.dueDate):null,sourceCreatedAt:new Date(),items:{create:order.items}}});await tx.auditLog.create({data:{actorId:req.session!.sub,action:"ORDER_IMPORTED",entityType:"Order",entityId:created.id,after:{productionOrderNumber:created.productionOrderNumber,itemCount:order.items.length}}});}});
  res.status(201).json({orders:imported.length,items:preview.rows});
});

app.get("/api/orders/:id", auth, planner, async (req, res) => {
  const query = z.object({ items: z.enum(["active", "all"]).optional() }).parse(req.query);
  const order = await prisma.order.findFirst({ where: { id: String(req.params.id), archivedAt: null }, include: { items: query.items === "all" ? true : { where: { archivedAt: null } }, procurement: true, launches: true } });
  if (!order) return res.status(404).json({ message: "Заказ не найден" });
  res.json(presentOrder(order));
});

app.post("/api/orders", auth, planner, async (req, res) => {
  const parsed = createOrderInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Проверьте поля заказа", fields: parsed.error.flatten() });
  const input = parsed.data;
  const drawingApprovalDate = parseDateOnly(input.drawingApprovalDate);
  const dueDate = addWorkingDays(drawingApprovalDate, input.productionLeadDays);
  const exists = await prisma.order.findUnique({ where: { productionOrderNumber: input.productionOrderNumber } });
  if (exists) return res.status(409).json({ message: "Заказ с таким номером уже существует" });
  const order = await prisma.$transaction(async tx => {
    const created = await tx.order.create({
      data: {
        productionOrderNumber: input.productionOrderNumber,
        customerOrderNumber: input.customerOrderNumber || null,
        organization: input.organization,
        drawingApprovalDate,
        productionLeadDays: input.productionLeadDays,
        dueDate,
        priority: input.priority,
        sourceCreatedAt: new Date(),
        comment: input.comment || null,
        items: { create: input.items.map(item => ({
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          comment: item.comment || null
        })) }
      },
      include: { items: true, procurement: true }
    });
    await tx.auditLog.create({ data: { actorId: req.session!.sub, action: "ORDER_CREATED", entityType: "Order", entityId: created.id, after: { productionOrderNumber: created.productionOrderNumber, customerOrderNumber: created.customerOrderNumber, itemCount: created.items.length } } });
    return created;
  });
  res.status(201).json(presentOrder(order));
});

app.put("/api/orders/:id", auth, planner, async (req, res) => {
  const input = createOrderInput.extend({ updatedAt: z.string().datetime(), items: z.array(orderItemInput.extend({ id: z.string().uuid().optional() })).min(1).max(200) }).parse(req.body);
  const id = z.string().uuid().parse(req.params.id);
  const order = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
    const before = await tx.order.findFirst({ where: { id, archivedAt: null }, include: { items: { where: { archivedAt: null }, include: { launchItems: true, routes: true } }, launches: true } });
    if (!before) throw new ProductionError(404, "Заказ не найден");
    if (before.updatedAt.toISOString() !== input.updatedAt) throw new ProductionError(409, "Заказ изменён. Закройте форму и обновите список перед редактированием");
    const ids = input.items.flatMap(item => item.id ? [item.id] : []);
    if (new Set(ids).size !== ids.length || ids.some(itemId => !before.items.some(item => item.id === itemId))) throw new ProductionError(400, "Проверьте позиции заказа");
    for (const item of before.items) {
      const next = input.items.find(row => row.id === item.id);
      const launched = item.launchItems.reduce((sum, row) => sum + row.quantity, 0);
      if (!next && (item.routes.length || launched || item.completedQuantity)) throw new ProductionError(409, `Позиция «${item.name}» связана с маршрутом или запуском и не может быть удалена`);
      if (next && next.quantity < Math.max(launched, item.completedQuantity)) throw new ProductionError(409, `Количество «${item.name}» не может быть меньше запущенного: ${Math.max(launched, item.completedQuantity)}`);
      if (!next) await tx.orderItem.delete({ where: { id: item.id } });
    }
    for (const item of input.items) {
      const data = { name: item.name, quantity: item.quantity, unitPrice: item.unitPrice, comment: item.comment ?? null };
      if (item.id) await tx.orderItem.update({ where: { id: item.id }, data });
      else await tx.orderItem.create({ data: { ...data, orderId: id } });
    }
    const drawingApprovalDate = parseDateOnly(input.drawingApprovalDate);
    const dueDate = addWorkingDays(drawingApprovalDate, input.productionLeadDays);
    const updated = await tx.order.update({ where: { id }, data: { productionOrderNumber: input.productionOrderNumber, customerOrderNumber: input.customerOrderNumber ?? null, organization: input.organization, priority: input.priority, drawingApprovalDate, productionLeadDays: input.productionLeadDays, dueDate, comment: input.comment ?? before.comment }, include: { items: { where: { archivedAt: null } }, procurement: true } });
    // Only stages that inherited the order deadline follow changes to that deadline.
    await tx.operation.updateMany({ where: { launchItem: { launch: { orderId: id, plannedFinish: null } }, status: { notIn: ["COMPLETED", "CANCELLED"] } }, data: { dueDate } });
    if (updated.items.some(item => item.completedQuantity > 0)) {
      updated.status = updated.items.every(item => item.completedQuantity >= item.quantity) ? "COMPLETED" : "PARTIALLY_READY";
      const final = await tx.order.update({ where: { id }, data: { status: updated.status } });
      updated.updatedAt = final.updatedAt;
    }
    await tx.auditLog.create({ data: { actorId: req.session!.sub, action: "ORDER_UPDATED", entityType: "Order", entityId: id, before: JSON.parse(JSON.stringify(before)), after: JSON.parse(JSON.stringify(updated)) } });
    return updated;
  });
  res.json(presentOrder(order));
});

app.patch("/api/orders/:orderId/items/:itemId/archive", auth, planner, async (req, res) => {
  const orderId = z.string().uuid().parse(req.params.orderId);
  const itemId = z.string().uuid().parse(req.params.itemId);
  const input = z.object({ archived: z.boolean(), updatedAt: z.string().datetime() }).parse(req.body);
  const item = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const before = await tx.orderItem.findFirst({ where: { id: itemId, orderId, order: { archivedAt: null } } });
    if (!before) throw new ProductionError(404, "Позиция заказа не найдена");
    if (before.updatedAt.toISOString() !== input.updatedAt) throw new ProductionError(409, "Позиция уже изменена. Обновите заказ");
    const updated = await tx.orderItem.update({ where: { id: itemId }, data: { archivedAt: input.archived ? new Date() : null } });
    await tx.auditLog.create({ data: { actorId: req.session!.sub, action: input.archived ? "ORDER_ITEM_ARCHIVED" : "ORDER_ITEM_RESTORED", entityType: "OrderItem", entityId: itemId, before: { archivedAt: before.archivedAt }, after: { archivedAt: updated.archivedAt, orderId } } });
    return updated;
  });
  res.json(item);
});

app.post("/api/archive/clear", auth, planner, async(req,res)=>{
  const input=z.union([z.object({all:z.literal(true)}).strict(),z.object({id:z.string().uuid(),updatedAt:z.string().datetime()}).strict()]).parse(req.body);
  const result=await prisma.$transaction(async tx=>{
    const cleared=await tx.order.updateMany({where:{archivedAt:{not:null},archiveClearedAt:null,...('id' in input?{id:input.id,updatedAt:new Date(input.updatedAt)}:{})},data:{archiveClearedAt:new Date()}});
    if('id' in input&&!cleared.count)throw new ProductionError(409,"Запись уже изменена или отсутствует в архиве. Обновите список");
    await tx.auditLog.create({data:{actorId:req.session!.sub,action:"ARCHIVE_CLEARED",entityType:"Order",...('id' in input?{entityId:input.id}:{}),after:{...input,count:cleared.count}}});
    return cleared;
  });res.json(result);
});

app.patch("/api/orders/:id/archive", auth, planner, async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const input = z.object({ archived: z.boolean(), updatedAt: z.string().datetime() }).parse(req.body);
  const order = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
    const before = await tx.order.findUnique({ where: { id } });
    if (!before || before.archiveClearedAt) throw new ProductionError(404, "Заказ не найден в архиве");
    if (before.updatedAt.toISOString() !== input.updatedAt) throw new ProductionError(409, "Заказ изменён. Обновите список");
    const updated = await tx.order.update({ where: { id }, data: { archivedAt: input.archived ? new Date() : null }, include: { items: true } });
    await tx.auditLog.create({ data: { actorId: req.session!.sub, action: input.archived ? "ORDER_ARCHIVED" : "ORDER_RESTORED", entityType: "Order", entityId: id } });
    return updated;
  });
  res.json(presentOrder(order));
});

const procurementInput = z.object({
  startedAt: z.string().datetime().optional(),
  expectedAt: z.string().datetime().optional(),
  responsibleId: z.string().uuid().optional(),
  status: z.enum(["NOT_REQUIRED", "WAITING", "ORDERED", "PARTIALLY_RECEIVED", "READY"]).default("WAITING"),
  comment: z.string().trim().max(2000).optional()
});

function presentProcurement(record: any) {
  const now = Date.now();
  const expected = record.expectedAt ? new Date(record.expectedAt).getTime() : null;
  const due = record.order.dueDate ? new Date(record.order.dueDate).getTime() : null;
  let deadlineState = "UNKNOWN";
  if (record.status === "READY") deadlineState = "READY";
  else if (expected && expected < now) deadlineState = "OVERDUE";
  else if (expected && due && expected > due) deadlineState = "LATE_FOR_ORDER";
  else if (expected) deadlineState = "SCHEDULED";
  return { ...record, order: presentOrder(record.order), deadlineState };
}

app.use("/api/staff", auth, planner, staffRouter(prisma));
app.get("/api/users", auth, planner, async (_req, res) => {
  res.json(await prisma.user.findMany({ where: { active: true }, select: { id: true, firstName: true, lastName: true, role: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }));
});

app.get("/api/procurement", auth, planner, async (_req, res) => {
  const records = await prisma.procurement.findMany({
    include: { responsible: { select: { id: true, firstName: true, lastName: true } }, order: { include: { items: true } } },
    orderBy: [{ expectedAt: "asc" }, { startedAt: "asc" }],
    take: 100
  });
  res.json(records.map(presentProcurement));
});

app.post("/api/orders/:id/procurement", auth, planner, async (req, res) => {
  const parsed = procurementInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Проверьте данные закупки", fields: parsed.error.flatten() });
  const orderId = String(req.params.id);
  const order = await prisma.order.findFirst({ where: { id: orderId, archivedAt: null } });
  if (!order) return res.status(404).json({ message: "Заказ не найден" });
  const record = await prisma.$transaction(async tx => {
    const procurement = await tx.procurement.upsert({
      where: { orderId },
      update: {
        startedAt: parsed.data.startedAt ? new Date(parsed.data.startedAt) : undefined,
        expectedAt: parsed.data.expectedAt ? new Date(parsed.data.expectedAt) : null,
        responsibleId: parsed.data.responsibleId || null,
        status: parsed.data.status,
        comment: parsed.data.comment || null,
        readyAt: parsed.data.status === "READY" ? new Date() : null
      },
      create: {
        orderId,
        startedAt: parsed.data.startedAt ? new Date(parsed.data.startedAt) : new Date(),
        expectedAt: parsed.data.expectedAt ? new Date(parsed.data.expectedAt) : null,
        responsibleId: parsed.data.responsibleId || null,
        status: parsed.data.status,
        comment: parsed.data.comment || null,
        readyAt: parsed.data.status === "READY" ? new Date() : null
      },
      include: { responsible: true, order: { include: { items: true } } }
    });
    await tx.order.updateMany({ where: { id: orderId, status: { in: ["DRAFT", "PROCUREMENT", "READY_FOR_LAUNCH"] } }, data: { status: parsed.data.status === "READY" ? "READY_FOR_LAUNCH" : "PROCUREMENT" } });
    await tx.auditLog.create({ data: { actorId: req.session!.sub, action: "PROCUREMENT_UPDATED", entityType: "Procurement", entityId: procurement.id, after: { orderId, status: procurement.status, expectedAt: procurement.expectedAt } } });
    return procurement;
  });
  res.status(201).json(presentProcurement(record));
});

app.patch("/api/procurement/:id", auth, planner, async (req, res) => {
  const parsed = procurementInput.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Проверьте данные закупки", fields: parsed.error.flatten() });
  const current = await prisma.procurement.findUnique({ where: { id: String(req.params.id) } });
  if (!current) return res.status(404).json({ message: "Закупка не найдена" });
  const data = parsed.data;
  const record = await prisma.$transaction(async tx => {
    const updated = await tx.procurement.update({
      where: { id: current.id },
      data: {
        startedAt: data.startedAt ? new Date(data.startedAt) : undefined,
        expectedAt: data.expectedAt ? new Date(data.expectedAt) : undefined,
        responsibleId: data.responsibleId,
        status: data.status,
        comment: data.comment,
        ...(data.status ? { readyAt: data.status === "READY" ? new Date() : null } : {})
      },
      include: { responsible: true, order: { include: { items: true } } }
    });
    if (data.status) await tx.order.updateMany({ where: { id: current.orderId, status: { in: ["DRAFT", "PROCUREMENT", "READY_FOR_LAUNCH"] } }, data: { status: data.status === "READY" ? "READY_FOR_LAUNCH" : "PROCUREMENT" } });
    await tx.auditLog.create({ data: { actorId: req.session!.sub, action: "PROCUREMENT_UPDATED", entityType: "Procurement", entityId: current.id, after: data } });
    return updated;
  });
  res.json(presentProcurement(record));
});

app.use("/api", (_req, res) => { res.status(404).json({ message: "Не найдено" }); });
if (production) {
  const frontend = path.resolve(process.cwd(), "apps/web/dist");
  // привязка Android-приложения к сайту: без неё приложение показывает адресную строку. Папки с точкой статика не отдаёт, поэтому отдельный маршрут.
  app.get("/.well-known/assetlinks.json", (_req, res) => res.type("application/json").sendFile(path.join(frontend, "assetlinks.json")));
  app.use(express.static(frontend, { dotfiles: "deny", setHeaders(res, file) {
    // сервис-воркер и манифест браузер должен перечитывать, иначе приложение застрянет на старой версии
    if (/[\\/](sw\.js|manifest\.webmanifest|offline\.html)$/.test(file)) res.setHeader("Cache-Control", "no-cache");
    if (file.endsWith(".apk")) { res.setHeader("Content-Type", "application/vnd.android.package-archive"); res.setHeader("Content-Disposition", 'attachment; filename="latuning-crm.apk"'); }
  } }));
  app.use((req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method) || req.path.split("/").some(part => part.startsWith(".")) || path.extname(req.path)) return next();
    res.sendFile(path.join(frontend, "index.html"));
  });
}
app.use((error:unknown,_req:Request,res:Response,_next:NextFunction)=>{
  if (error instanceof ProductionError) return res.status(error.status).json({ message: error.message });
  if (error instanceof z.ZodError) return res.status(400).json({ message: "Проверьте заполненные поля", fields: error.flatten() });
  if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) return res.status(409).json({ message: "Данные уже изменены или номер занят. Обновите страницу и повторите действие" });
  console.error("Request failed", error instanceof Error ? error.stack : "UnknownError"); res.status(500).json({message:"Внутренняя ошибка сервера"});
});
const server = app.listen(Number(process.env.PORT ?? process.env.API_PORT ?? 3000), process.env.HOST ?? "0.0.0.0", () => console.log("Application ready"));
process.on("SIGTERM", () => { server.close(() => { void prisma.$disconnect().finally(() => process.exit(0)); }); setTimeout(() => process.exit(1), 10000).unref(); });
