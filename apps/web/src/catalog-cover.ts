import models from "./latuning-catalog.json";

function tokens(raw:string) {
  return raw.toLowerCase().replaceAll("ё","е")
    .replace(/(\d+)\s*[xх×*]\s*\d+(?:\s*[xх×*]\s*\d+)*/gu," ")
    .replace(/(\d+)\s*мм(?![а-я])/gu," ")
    .replace(/([a-zа-я])(\d)/gu,"$1 $2")
    .replace(/(\d)([а-яa-z])/gu,"$1 $2")
    .split(/[^а-яa-z0-9]+/u).filter(Boolean)
    .map(w=>{
      if(/^ручк[аиу]$/.test(w))return "ручка";
      if(/^зеркал[оа]$/.test(w))return "зеркало";
      if(/^полос[аы]$/.test(w))return "полоса";
      if(/^пластин[аы]$/.test(w))return "пластина";
      if(/^образн/.test(w))return "образный";
      if(/^кругл/.test(w))return "круглое";
      if(/^овальн/.test(w))return "овальное";
      if(/^прямоугольн/.test(w))return "прямоугольное";
      if(/^поворотн/.test(w))return "поворотное";
      if(/^скруглен/.test(w))return "скругленными";
      if(/^угла/.test(w))return "углами";
      if(w==="л")return "l";
      if(w==="u")return "п";
      if(w==="макси")return "maxi";
      return w;
    }).filter(w=>! /^(из|в|с|со|для|рам[аеы]|латун.*|погонаж|мебельная|дверная|накладная|мм)$/.test(w));
}
const entries=models.map(([group,name,sku],index)=>({
  group,name,sku,index,words:tokens(name.replace(/\s*\(П-образные\)/i,""))
}));

// Не используем близость строк для кодов и версий: Таг, Таг 2 и Таг 45 — разные модели.
export function catalogCover(value:string) {
  const raw=value.toLowerCase().replaceAll("ё","е");
  const words=tokens(raw);
  const family=words.includes("ручка")?"ruchki":words.includes("зеркало")?"zerkala":
    words.some(w=>["профиль","угол","пластина","плинтус","полоса"].includes(w))?"profili":null;
  const sku=raw.match(/(?:арт(?:икул)?[. :№#-]*|^\s*)(\d{5,6})(?!\d)/)?.[1];
  if(sku) {
    const model=entries.find(m=>m.sku===sku);
    if(!model || (family && family!==model.group))return null;
    return model;
  }
  if(!family)return entries.find(m=>m.name.toLowerCase()===raw.trim())??null;
  const matches=entries.filter(m=>{
    if(m.group!==family || !m.words.every(w=>words.includes(w)))return false;
    const extra=words.filter(w=>!m.words.includes(w) && !(m.name.includes("(П-образные)") && ["п","образный"].includes(w)));
    return extra.every(w=>/^\d{3,}$/.test(w)||/^(ручка|профиль|медь|меди|нерж.*|сталь|стали|aisi|шт|матовая|шлифованная|полированная)$/.test(w));
  }).sort((a,b)=>b.words.length-a.words.length);
  if(!matches.length || matches[0].words.length===matches[1]?.words.length)return null;
  return matches[0];
}
