import { expect, it } from "vitest";
import { previewFiles } from "./order-gallery";
import type { OrderFile } from "./order-files";

function attachment(source:OrderFile["source"], name:string, mime="application/octet-stream", order="a"):OrderFile {
  const id = name.split(".")[0];
  return {source,name,mime,id,url:`/api/orders/${order}/files/1c/${id}`,title:name,size:1,createdAt:""};
}

it("показывает только вложения 1С текущего заказа, сначала фото",()=>{
  const files=[attachment("1c","drawing.PDF"),attachment("chat","screen.png"),
    attachment("rkd","frame.jpg"),attachment("1c","photo","image/png")];
  expect(previewFiles(files,"a").map(f=>f.name)).toEqual(["photo","drawing.PDF"]);
  expect(files[0].name).toBe("drawing.PDF");
});

it("не подменяет отсутствующий чертёж калькулятором, чатом или ручной РКД",()=>{
  expect(previewFiles([attachment("calculator","drawing.pdf"),attachment("chat","part.jpg"),
    attachment("rkd","drawing.pdf")],"a")).toEqual([]);
  expect(previewFiles([],"a")).toEqual([]);
});

it("отсекает чужой заказ и несовпадающий идентификатор файла",()=>{
  const file=attachment("1c","drawing.pdf");
  expect(previewFiles([file],"b")).toEqual([]);
  expect(previewFiles([{...file,id:"different"}],"a")).toEqual([]);
});

it("оставляет доступными все PDF из 1С без угадывания редакции",()=>{
  const files=[attachment("1c","v2","application/pdf"),attachment("1c","v1.pdf")];
  expect(previewFiles([...files,attachment("1c","part.dwg")],"a")).toEqual(files);
});
