import { expect, it } from "vitest";
import { previewFiles } from "./order-gallery";
import type { OrderFile } from "./order-files";

function attachment(source:OrderFile["source"], name:string, mime="application/octet-stream"):OrderFile {
  return {source,name,mime,id:name,url:"/"+name,title:name,size:1,createdAt:""};
}

it("ставит фото 1С первым, затем РКД, затем чертежи, пропускает чат",()=>{
  const files=[attachment("1c","drawing.PDF"),attachment("chat","screen.png"),
    attachment("rkd","frame.jpg"),attachment("1c","photo","image/png")];
  expect(previewFiles(files).map(f=>f.name)).toEqual(["photo","frame.jpg","drawing.PDF"]);
  expect(files[0].name).toBe("drawing.PDF");
});

it("при отсутствии фото показывает PDF, исключает неподдерживаемые форматы",()=>{
  const pdf=attachment("calculator","drawing","application/pdf");
  expect(previewFiles([attachment("1c","profile.dwg"),pdf])).toEqual([pdf]);
  expect(previewFiles([])).toEqual([]);
});
