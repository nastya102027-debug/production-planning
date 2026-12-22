import {it,expect} from "vitest";
import {planningPage} from "./planning-order.js";
it("sorts unlaunched orders by document date across page boundaries",()=>{
  const rows=Array.from({length:32},(_,i)=>({id:String(i),createdAt:new Date(100-i),sourceCreatedAt:i===31?null:new Date(i),_count:{launches:i===0?1:0}}));
  expect(planningPage(rows,1)).toEqual(Array.from({length:30},(_,i)=>String(i+1)));
  expect(planningPage(rows,2)).toEqual(["31","0"]);
});
