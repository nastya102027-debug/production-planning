import {it,expect} from "vitest";
import {catalogCover} from "./catalog-cover";
import models from "./latuning-catalog.json";

it("все карточки доступны по названию и артикулу",()=>{
  for(const [,name,sku] of models){
    expect(catalogCover(name)?.sku,name).toBe(sku);
    expect(catalogCover("арт. "+sku)?.name).toBe(name);
  }
});
it("учитывает версии, форму, материал и размеры",()=>{
  expect(catalogCover("Ручка ТАГ-45 латунь 800 мм")?.name).toBe("Ручка Таг 45");
  expect(catalogCover("Ручка Таг 2")?.name).toContain("Таг 2");
  expect(catalogCover("Круглое зеркало в латунной раме Ø800")?.sku).toBe("24328");
  expect(catalogCover("Погонаж П-образный профиль 3000х15х2")?.sku).toBe("24259");
  expect(catalogCover("Плинтус Л-90")?.sku).toBe("136710");
});
it("не выбирает случайный аналог",()=>{
  for(const s of ["Ручка","Ручка Лондон 7","Погонаж","Зеркало арт. 24267","Труба круглая","Зеркало круглое арт. 99999"])
    expect(catalogCover(s),s).toBeNull();
});
