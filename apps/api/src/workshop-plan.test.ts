import {it,expect} from "vitest";
import {planRows} from "./workshop-plan.js";
import {workshopBook} from "./workshop-book.js";

it("keeps all pending branches but counts each launched position once",async()=>{
  const op={workCenterId:"a",title:"Полоса",workCenter:{name:"Лазер"},quantity:2,
    status:"QUEUED",predecessors:[],successors:["Гибка","Пила"].map(name=>({successor:{status:"QUEUED",workCenter:{name}}}))};
  const batch={quantity:2,launch:{createdAt:new Date("2026-12-14T22:00Z"),number:"A",order:{organization:"ECONTRID",productionOrderNumber:"00ФР-32859",customerOrderNumber:"121245"}},
    orderItem:{name:"Полоса 3000х10х1 ЛШ",unitPrice:90},
    operations:[op,{...op,status:"COMPLETED"},{...op,status:"CANCELLED"},{...op,workCenterId:"b",workCenter:{name:"Гибка"},predecessors:[{predecessor:{status:"QUEUED"}}],successors:[]}],
    route:{steps:[{workCenterId:"a",title:"Полоса",quantity:4,material:"Латунь",comment:"[Параметры этапа]\nШлифовка: Коста"}]}};
  const {jobs,positions}=planRows([batch] as never);
  expect(positions.map(p=>p.amount)).toEqual([180]);
  expect(jobs).toHaveLength(2);
  expect(jobs[0]).toMatchObject({qty:4,start:"2026-12-15",production:"32859",next:"Гибка, Пила",spec:"Полоса\nШлифовка: Коста"});
  expect(jobs[1]).toMatchObject({state:"Ждёт передачи",qty:2});
  const book=workshopBook(jobs,positions,"15.12.2026",false);
  expect(book.worksheets.map(s=>s.name)).toEqual(["План цехов","Гибка","Лазер"]);
  expect(book.worksheets[0].autoFilter).toBe("A3:L5");
  expect(book.worksheets[0].pageSetup.printTitlesRow).toBe("1:3");
  expect(book.worksheets[1].getCell("I4").value).toBeNull();
  expect((await book.xlsx.writeBuffer()).byteLength).toBeGreaterThan(1000);
  expect(workshopBook(jobs,positions,"15.12.2026",true).getWorksheet("Сводка")?.getCell("J4").value).toBe(180);
});
