// Иллюстрации только для пустой обложки, никогда не возвращаем URL вложения.
export function productCover(name:string) {
  const s=name.toLowerCase().replaceAll("ё","е");
  const brass=/латун|(?:^|[^а-я])л(?:63|68|70)(?!\d)/.test(s);
  const steel=/нерж|aisi\s*[- ]?\d{3}|12х18н10|08х18н10/.test(s);
  const coated=/(?:нитрид|\bpvd\b|\btin\b)/.test(s) && !/без\s+(?:нитрид|pvd)|не\s+нитрид/.test(s);
  if(brass===steel || brass && coated)return null;
  const dark=/черн|графит|black/.test(s);
  const gold=/золот|gold/.test(s);
  if(coated && (dark && gold || /бронз|медн|розов|шампан|синее/.test(s)))return null;
  const column=brass?0:!coated?1:dark?3:2;
  const row=/решетк/.test(s)?3:/уголок|уголк/.test(s)?4:/швеллер|[пu][- ]?образн/.test(s)?1:
    /полос/.test(s)?0:/труб/.test(s)?(/квадрат/.test(s)?5:/прямоуг|профил|овал/.test(s)?-1:2):-1;
  if(row<0)return null;
  return {x:column*100/3,ratio:314/[224,221,214,199,179,178][row],y:[0,21.9,43.7,64.1,81.55,100][row],
    label:coated&&!dark&&!gold?"Пример · тон условный":"Пример изделия"};
}
