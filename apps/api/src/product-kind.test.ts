import {it,expect} from "vitest";
import {productKind,reclamationField} from "./product-kind.js";
it.each(["Полоска 3000х10","Полоса ЛШ","Профиль П-образный","Профиля","Пластины"])("recognizes %s",name=>{
  expect(productKind({},{name})).toBe("Погонаж");
});
it("distinguishes products and samples from finish references",()=>{
  expect(productKind({comment:"По образцу заказчика"},{name:"Ручка-профиль"})).toBe("Ручки");
  expect(productKind({},{name:"Комплект ручек"})).toBe("Ручки");
  for(const name of ["Зеркало","Навигация"])expect(productKind({},{name})).toBe("Индивидуальные изделия");
  for(const comment of ["Сделать образец","МОКАП","мок-ап"])expect(productKind({comment},{name:"Профиль"})).toBe("Образец");
  expect(productKind({sourceReclamation:true,comment:"Образец"},{name:"Ручка"})).toBe("Рекламация");
  expect(productKind({comment:"Рекламация"},{name:"Ручка"})).toBe("Ручки");
  expect(reclamationField({ЭтоРекламация:false})).toBe("ЭтоРекламация");
  expect(reclamationField({Рекламация:"текст"})).toBeUndefined();
});
