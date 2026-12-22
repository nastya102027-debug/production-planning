export const materials=['Латунь','Медь','Нержа 304','Нержа 430','Нержавейка','Алюминий','Сталь'];
export const grinding=['ШЛПС','Коста','Вибрационная'];
export const patinas=['Средняя','Тёмная','Светлая'];
export const blank={dimensions:'',patina:'',grinding:'',sample:false,location:''};
export function product(source:string){
  let title=source;
  const take=(pattern:RegExp)=>{
    const match=title.match(pattern)?.[0]??'';
    if(match)title=title.replace(pattern,' ');
    return match;
  };
  const dimensions=take(/\d+(?:[.,]\d+)?(?:\s*[xх×]\s*\d+(?:[.,]\d+)?)+/iu).replace(/\s*[xх×]\s*/giu,'х');
  const code=take(/(?<![\p{L}\d])ЛП(?:СР|СВ|Т)(?![\p{L}\d])/iu).toUpperCase();
  function choice(options:string[]){
    for(const option of options)if(take(new RegExp('(?<![\\p{L}\\d])'+option.replace(' ','\\s*')+'(?![\\p{L}\\d])','iu')))return option;
    return '';
  }
  const metals:Record<string,string>={НШ:'Нержавейка',ЛШ:'Латунь',МШ:'Медь'};
  const polish=take(/(?<![\p{L}\d])[НЛМ]Ш(?![\p{L}\d])/iu).toUpperCase();
  const material=choice(materials)||metals[polish]||(code?'Латунь':'');
  const finish=choice(grinding)||(polish?'Требуется':'');
  title=title.replace(/П\s*-\s*образный/iu,'- П образный').replace(/\s+/g,' ').replace(/^[ ,;-]+|[ ,;-]+$/g,'').replace(/- - /g,'- ');
  return {...blank,title:title||source,material,dimensions,grinding:finish,patina:code==='ЛПТ'?'Тёмная':code?'Средняя':''};
}

// Human-readable suffix travels with the step through the existing route and operation API.
const labels={dimensions:'Размеры',grinding:'Шлифовка',patina:'Патина',sample:'По образцу',location:'Где образец'};
const keys=Object.keys(labels) as (keyof typeof labels)[];
const marker='[Параметры этапа]\n';
export function encode(d:typeof blank & {comment?:string|null}){
  const rows=keys.filter(k=>d[k]).map(k=>labels[k]+': '+(k==='sample'?'Да':d[k]));
  return [d.comment?.trim(),rows.length?marker+rows.join('\n'):''].filter(Boolean).join('\n\n');
}
export function decode(value?:string|null){
  const comment=value??'',start=comment.lastIndexOf(marker);
  const original={...blank,comment};
  if(start<0||start>0&&!comment.slice(0,start).endsWith('\n\n'))return original;
  const result={...blank,comment:comment.slice(0,start).trimEnd()};
  for(const row of comment.slice(start+marker.length).split('\n')){
    const key=keys.find(k=>row.startsWith(labels[k]+': '));
    if(!key)return original;
    if(key==='sample')result.sample=true;
    else result[key]=row.slice(labels[key].length+2);
  }
  // The first release wrote patina before grinding.
  const current=encode(result);
  const legacy=current.slice(0,start)+current.slice(start).replace(/\n(Шлифовка: [^\n]+)\n(Патина: [^\n]+)/, '\n$2\n$1');
  return current===comment||legacy===comment?result:original;
}
