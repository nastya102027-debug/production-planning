import {it,expect,vi} from "vitest";
import {syncOneCOrders} from "./one-c-sync.js";
vi.mock("./one-c-attachments.js",()=>({syncOneCAttachments:async()=>({})}));
it("repairs metadata for unchanged orders without recreating launches",async()=>{
  const header={Рекламация:true,Ref_Key:"p",DataVersion:"v1",СостояниеЗаказа_Key:"s",Организация_Key:"o",ЗаказПокупателя_Key:"c",Комментарий:"121245 Иван Полосы"};
  const tables:Record<string,unknown[]>={
    Document_ЗаказНаПроизводство:[header],
    Document_ЗаказПокупателя:[{Ref_Key:"c",Number:"ЛТФР-001253"}],
    Catalog_СостоянияЗаказовНаПроизводство:[{Ref_Key:"s",Description:"Партнер Эконитрид"}],
    Catalog_Организации:[{Ref_Key:"o",Description:"ИП Ветров"}]
  };
  const updateMany=vi.fn().mockResolvedValue({count:1});
  const db={order:{findMany:async()=>[{externalId:"p",externalVersion:"v1",sourceCreatedAt:new Date(),sourceStatus:null}],updateMany}};
  const client={list:async(key:string)=>tables[key]??[]};
  const result=await syncOneCOrders(db as never,client as never,"planner");
  expect(result.updated).toBe(1);
  expect(updateMany.mock.calls[0][0].data).toEqual({sourceReclamation:true,sourceSample:false,sourceStatus:"Партнер Эконитрид",organization:"ECONTRID",internalCustomerNumber:"ЛТФР-001253",customerOrderNumber:"121245"});
});
