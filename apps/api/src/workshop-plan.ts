import type {PrismaClient,Prisma} from "@prisma/client";
import {workshopBook,type Job,type Position} from "./workshop-book.js";

const orgs={ECONTRID:"ЭкоНитрид",LATUNING:"Латунинг",IP_VETROV:"ИП Ветров"};
export function localDay(date:Date){
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow"}).format(date);
}
const operations={
  workCenter:{select:{name:true}},
  predecessors:{select:{predecessor:{select:{status:true}}}},
  successors:{select:{successor:{select:{status:true,workCenter:{select:{name:true}}}}}}
} as const;
const include={
  launch:{include:{order:true}},orderItem:true,
  route:{include:{sourceTemplate:{select:{category:true}},steps:{orderBy:{position:"asc" as const}}}},
  operations:{include:operations}
} as const;
type Batch=Prisma.ProductionLaunchItemGetPayload<{include:typeof include}>;
export function planRows(batches:Batch[]){
  const jobs:Job[]=[],positions:Position[]=[];
  for(const batch of batches){
    const {launch,orderItem:item}=batch,order=launch.order;
    const remaining=batch.operations.filter(o=>o.status!=="COMPLETED"&&o.status!=="CANCELLED");
    if(!remaining.length)continue;
    const category=batch.route.sourceTemplate?.category?.trim().toLowerCase();
    const kind=["Погонаж","Ручки","Индивидуальное изделие","Фабрики","Люкс","Проекты","Услуги","Образец","Рекламация"].find(k=>k.toLowerCase()===category)??"";
    const common={
      start:localDay(launch.createdAt),ship:order.dueDate?.toISOString().slice(0,10)??"",
      buyer:order.customerOrderNumber??"",production:order.productionOrderNumber.replace(/^00ФР-0*(?=\d)/iu,""),
      org:order.organization?orgs[order.organization]:"",launch:launch.number,product:item.name,kind
    };
    positions.push({...common,qty:batch.quantity,amount:Math.round(Number(item.unitPrice)*batch.quantity*100)/100});
    for(const op of remaining){
      const center=op.workCenter.name;
      // Older operations have no step ID. Never borrow a material from an ambiguous branch.
      const candidates=batch.route.steps.filter(s=>s.workCenterId===op.workCenterId&&(s.title||center)===op.title);
      const step=candidates.length===1?candidates[0]:undefined;
      const [comment,params=""]=(step?.comment??"").split("[Параметры этапа]\n");
      const components=Array.isArray(step?.components)?step.components: [];
      const parts=components.flatMap(part=>part&&typeof part==="object"&&!Array.isArray(part)&&part.name?
        [[part.name,part.material,part.quantity,part.unit].filter(Boolean).join(" ")]:[]);
      const state=op.status==="PAUSED"?"Приостановлено":op.status==="IN_PROGRESS"?"В работе":
        op.predecessors.some(p=>p.predecessor.status!=="COMPLETED")?"Ждёт передачи":"К работе";
      const urgent=op.priority==="HIGH"||op.priority==="CRITICAL"||/срочно/iu.test([item.comment,order.comment,op.comment,comment].join(" "));
      const notes=[comment.trim(),item.comment,op.comment,op.stopReason,order.comment?.replace(/Источник: 1С\s*$/u,"").trim(),
        candidates.length>1?"Уточнить этап по маршруту":""].filter(Boolean);
      jobs.push({...common,center,material:step?.material??"",urgent,state,
        spec:[op.title!==center&&op.title!==item.name?op.title:"",params,...parts].filter(Boolean).join("\n"),
        qty:step?.quantity!=null&&step.unit&&step.unit!=="шт."?step.quantity+" "+step.unit:step?.quantity??op.quantity,
        note:[...new Set(notes)].join("\n"),
        next:[...new Set(op.successors.filter(s=>s.successor.status!=="CANCELLED").map(s=>s.successor.workCenter.name))].join(", ")
      });
    }
  }
  return {jobs,positions};
}
export async function exportWorkshopPlan(db:PrismaClient,management:boolean){
  const batches=await db.productionLaunchItem.findMany({
    where:{launch:{order:{archivedAt:null,archiveClearedAt:null}},orderItem:{archivedAt:null},
      operations:{some:{status:{in:["QUEUED","IN_PROGRESS","PAUSED"]}}}},
    include,orderBy:{launch:{createdAt:"asc"}}
  });
  const {jobs,positions}=planRows(batches);
  if(!jobs.length)return null;
  const day=localDay(new Date());
  const book=workshopBook(jobs,positions,day.split("-").reverse().join("."),management);
  return {day,buffer:await book.xlsx.writeBuffer()};
}
