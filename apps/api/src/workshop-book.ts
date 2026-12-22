import ExcelJS from "exceljs";

export type Job={
  start:string;ship:string;org:string;center:string;buyer:string;kind:string;production:string;
  product:string;spec:string;qty:number|string;material:string;note:string;next:string;
  state:string;urgent:boolean;launch:string;
};
export type Position=Pick<Job,"start"|"ship"|"org"|"buyer"|"production"|"launch"|"product"|"qty"|"kind">&{amount:number|null};
type Value=string|number|null|Date;
const navy="193344", teal="146965", white="FFFFFF";
const fill=(rgb:string):ExcelJS.Fill=>({type:"pattern",pattern:"solid",fgColor:{argb:"FF"+rgb}});
const font=(rgb:string,size=11,bold=false)=>({name:"Calibri",size,bold,color:{argb:"FF"+rgb}});
function sheet(book:ExcelJS.Workbook,name:string,title:string,subtitle:string,headers:string[],widths:number[]){
  const ws=book.addWorksheet(name,{views:[{state:"frozen",ySplit:3,showGridLines:false}],
    pageSetup:{paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0,
      horizontalCentered:true,margins:{left:.25,right:.25,top:.32,bottom:.4,header:.1,footer:.18}},
    headerFooter:{oddFooter:"&LЛАТУНИНГ   /   &A&RСтр. &P из &N"}});
  widths.forEach((v,i)=>ws.getColumn(i+1).width=v);
  [title,subtitle].forEach((value,i)=>{
    ws.mergeCells(i+1,1,i+1,widths.length);
    const cell=ws.getCell(i+1,1);
    cell.value=value; cell.fill=fill(i?"E6F2F1":navy);cell.font=font(i?navy:white,i?11:16,true);
    cell.alignment={vertical:"middle",indent:1,wrapText:true};ws.getRow(i+1).height=i?26:32;
  });
  const head=ws.addRow(headers);head.height=34;
  head.eachCell(c=>{c.font=font(white,11,true);c.fill=fill(teal);c.alignment={vertical:"middle",horizontal:"center",wrapText:true}});
  ws.pageSetup.printTitlesRow="1:3";
  return {row(values:Value[],urgent=false,partner=false){
    const row=ws.addRow(values);
    let lines=1;
    widths.forEach((width,i)=>{
      const cell=row.getCell(i+1),v=values[i];
      if(v instanceof Date)cell.numFmt="dd.mm.yy";
      else if(typeof v==="string")lines=Math.max(lines,v.split("\n").reduce((n,t)=>n+Math.max(1,Math.ceil(t.length/Math.max(1,width*.70-1))),0));
      cell.font=font(urgent?"922D15":partner?"144785":navy,11,urgent||i===2);
      cell.fill=fill(urgent?"FFF0DC":partner?"E4F0FF":row.number%2?"F1F5F6":white);
      const side={style:"thin" as const,color:{argb:"FFB7C7CC"}};
      cell.border={top:side,bottom:side,left:side,right:side};
      cell.alignment={wrapText:true,vertical:"middle",horizontal:typeof v==="number"?"center":"left"};
    });
    row.height=Math.min(405,Math.max(39,lines*16+10));return row;
  },finish(){
    const end=ws.getColumn(widths.length).letter;
    ws.autoFilter='A3:'+end+Math.max(3,ws.rowCount);
    ws.pageSetup.printArea='A1:'+end+Math.max(3,ws.rowCount);
  }};
}
function date(value:string){return value?new Date(value.slice(0,10)+"T00:00:00Z"):null}
export function workshopBook(jobs:Job[],positions:Position[],day:string,management:boolean){
  const book=new ExcelJS.Workbook();
  const centers=[...new Set(jobs.map(j=>j.center))].sort((a,b)=>a.localeCompare(b,"ru"));
  jobs.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||(a.ship||"9999").localeCompare(b.ship||"9999")||a.start.localeCompare(b.start)||a.production.localeCompare(b.production,"ru",{numeric:true}));
  if(management){
    const total=positions.reduce((n,p)=>n+(p.amount??0),0);
    const missing=positions.filter(p=>p.amount===null).length;
    const summary=sheet(book,"Сводка","Производственный план   /   "+day,
      centers.length+" участков   ·   "+jobs.length+" операций   ·   "+positions.length+" позиций   ·   Сумма по известным ценам "+total.toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽"+(missing?"   ·   Без суммы: "+missing:""),
      ["Запуск","Отгрузка","Заказ","ЗП","Организация","Партия","Тип заказа","Изделие","Кол-во","Сумма, ₽"],[12,12,14,14,17,20,20,42,10,17]);
    for(const p of positions){
      const row=summary.row([date(p.start),date(p.ship),p.buyer,p.production,p.org,p.launch,p.kind,p.product,p.qty,p.amount],false,p.org==="ЭкоНитрид");
      row.getCell(10).numFmt='#,##0.00';
    }
    summary.finish();
    const all=sheet(book,"Общий план","Все участки   /   "+day,"Одна строка — одна операция. Стоимость каждой позиции учтена в сводке один раз.",
      ["Запуск","Отгрузка","Заказ","ЗП","Организация","Участок","Тип заказа","Изделие","Характеристика","Кол-во","Материал","Комментарий","Передать","Статус","Подпись","Готово, дата"],[12,12,13,12,16,19,17,34,30,10,15,28,18,17,12,13]);
    for(const j of jobs)all.row([date(j.start),date(j.ship),j.buyer,j.production,j.org,j.center,j.kind,j.product,j.spec,j.qty,j.material,j.note,j.next,j.state,null,null],j.urgent,j.org==="ЭкоНитрид");
    all.finish();
  }
  if(!management){
    const plan=sheet(book,"План цехов","План цехов   /   "+day,
      "Выберите участок в фильтре. В плане есть и задания, которые ещё ждут передачи.",
      ["Участок","Запуск","Отгрузка","Организация","Заказ / ЗП","Тип / изделие","Характеристика / материал","Кол-во","Статус / комментарий","Передать","Подпись","Дата готовности"],
      [16,11,11,15,14,24,22,9,21,15,11,13]);
    for(const j of jobs)plan.row([j.center,date(j.start),date(j.ship),j.org,[j.buyer,j.production&&"ЗП "+j.production].filter(Boolean).join("\n"),[j.kind,j.product].filter(Boolean).join("\n"),
      [j.material&&!j.spec.toLowerCase().includes(j.material.toLowerCase())?j.material:"",j.spec].filter(Boolean).join("\n"),j.qty,
      [...new Set([j.urgent?"СРОЧНО":"",j.state,j.note].filter(Boolean))].join("\n"),j.next,null,null],j.urgent,j.org==="ЭкоНитрид");
    plan.finish();
  }
  for(const center of centers){
    const rows=jobs.filter(j=>j.center===center);
    const base=center.replace(/[\\/:?*\[\]']/g," ").trim().slice(0,31)||"Участок";
    let name=base;
    for(let i=2;book.worksheets.some(s=>s.name.toLowerCase()===name.toLowerCase());i++)name=base.slice(0,25)+" "+i;
    const table=sheet(book,name,center+"   /   "+day,
      rows.length+" заданий   ·   Срочных "+rows.filter(j=>j.urgent).length+"   ·   После выполнения укажите дату и поставьте подпись",
      ["Запуск","Отгрузка","Заказ / ЗП","Тип / изделие","Характеристика / материал","Кол-во","Статус / комментарий","Передать","Подпись","Дата готовности"],[11,11,17,26,23,9,24,16,12,13]);
    for(const j of rows)table.row([date(j.start),date(j.ship),[j.buyer,j.production&&"ЗП "+j.production,j.org].filter(Boolean).join("\n"),[j.kind,j.product].filter(Boolean).join("\n"),
      [...new Set([j.material&&!j.spec.toLowerCase().includes(j.material.toLowerCase())?j.material:"",j.spec].filter(Boolean))].join("\n"),j.qty,
      [...new Set([j.urgent?"СРОЧНО":"",j.state,j.note].filter(Boolean))].join("\n"),j.next,null,null],j.urgent,j.org==="ЭкоНитрид");
    table.finish();
  }
  return book;
}
