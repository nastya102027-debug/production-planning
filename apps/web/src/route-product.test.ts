import {expect,it} from 'vitest';
import {product,encode,decode,blank} from './route-product';
it('splits a profile and respects workshop codes',()=>{
  expect(product('Профиль П-образный 3000x10х16×10x1 ЛПСР')).toMatchObject({title:'Профиль - П образный',dimensions:'3000х10х16х10х1',material:'Латунь',patina:'Средняя'});
  expect(product('ручка лпсв').patina).toBe('Средняя');
  expect(product('ручка ЛПТ').patina).toBe('Тёмная');
  expect(product('Ящик 3000 до 30 шт по 30 мм').dimensions).toBe('');
  expect(product('Лист Нержа 304 Коста')).toMatchObject({title:'Лист',material:'Нержа 304',grinding:'Коста'});
});
it('round trips edits, unchecked sample location and legacy notes',()=>{
  for(const sample of [true,false]){
    const data={...blank,dimensions:'3х4',grinding:'ШЛПС',sample,location:'У мастера',comment:'Сверить\nкромки'};
    expect(decode(encode(data))).toEqual(data);
  }
  expect(decode('Текст [Параметры этапа]\nдругое').comment).toBe('Текст [Параметры этапа]\nдругое');
});
it.each([['НШ','Нержавейка'],['лш','Латунь'],['МШ','Медь']])('recognizes %s without assuming patina or method', (code,material)=>{
  expect(product('Ручка 20х40 '+code)).toMatchObject({title:'Ручка',material,grinding:'',patina:''});
});
it('keeps explicit grade, method and optional patina',()=>{
  expect(product('Профиль Нержа 430 НШ Коста')).toMatchObject({material:'Нержа 430',grinding:'Коста',patina:''});
  expect(product('Ручка ЛШ ЛПТ ШЛПС')).toMatchObject({material:'Латунь',grinding:'ШЛПС',patina:'Тёмная'});
  expect(product('КРОНШТЕЙН').grinding).toBe('');
});
it('reads prior parameters and writes grinding first',()=>{
  const data=decode('Важно\n\n[Параметры этапа]\nПатина: Средняя\nШлифовка: Коста\nПо образцу: Да');
  expect(data).toMatchObject({patina:'Средняя',grinding:'Коста',sample:true,comment:'Важно'});
  expect(encode(data)).toContain('Шлифовка: Коста\nПатина: Средняя');
});
it('recognizes the requested product dimensions, nitride and finish without guessing BB',()=>{
  expect(product('Фасадная кассета 390х450х22х1мм НШ Champagne Light CLVF')).toMatchObject({title:'Фасадная кассета',dimensions:'390х450х22х1 мм',material:'Нержавейка',grinding:'Вибрационная (шагрень)',patina:'',nitride:'Champagne Light',finish:'Антипальчик'});
  expect(product('Фасадная кассета 390х450х22х1мм НШ Black BB')).toMatchObject({material:'Нержавейка',nitride:'Black',grinding:'',patina:'',finish:''});
  expect(product('Профиль НШ Silver')).toMatchObject({nitride:'',finish:'',grinding:''});
  expect(product('Профиль НШ Лак').finish).toBe('Лак');
  expect(product('НШ')).toMatchObject({title:'',material:'Нержавейка',dimensions:'',grinding:'',patina:'',nitride:'',finish:''});
  expect(product('Профиль НШ V')).toMatchObject({grinding:'Вибрационная (шагрень)',finish:''});
  expect(product('Профиль НШ F')).toMatchObject({grinding:'',finish:'Антипальчик'});
  expect(product('Профиль НШ VF')).toMatchObject({grinding:'Вибрационная (шагрень)',finish:'Антипальчик'});
  expect(product('Профиль НШ Black BB')).toMatchObject({nitride:'Black',grinding:'',finish:''});
});
it('round trips manually edited coatings without changing legacy comments',()=>{
  const data={...blank,dimensions:'3х4 мм',grinding:'Вибрационная (шагрень)',patina:'',nitride:'Другой цвет',finish:'Лак',sample:false,location:'',comment:'Сверить кромки'};
  expect(decode(encode(data))).toEqual(data);
  const old='Важно\n\n[Параметры этапа]\nРазмеры: 3х4\nПатина: Средняя\nШлифовка: Коста\nПо образцу: Да';
  expect(decode(old)).toMatchObject({dimensions:'3х4',patina:'Средняя',grinding:'Коста',nitride:'',finish:'',comment:'Важно'});
  expect(decode('Свободный старый комментарий').comment).toBe('Свободный старый комментарий');
});
