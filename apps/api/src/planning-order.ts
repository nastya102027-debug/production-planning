type Summary={id:string;sourceCreatedAt:Date|null;createdAt:Date;_count:{launches:number}};
export function planningPage(rows:Summary[],page:number){
  const time=(row:Summary)=>(row.sourceCreatedAt??row.createdAt).getTime();
  return rows.sort((a,b)=>Number(a._count.launches>0)-Number(b._count.launches>0)
    ||time(a)-time(b)||a.id.localeCompare(b.id))
    .slice((page-1)*30,page*30).map(row=>row.id);
}
