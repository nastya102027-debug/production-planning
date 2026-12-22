type OrderFlags={sourceReclamation?:boolean|null;sourceSample?:boolean|null;comment?:string|null};
type Product={name:string;comment?:string|null};

export function sampleText(value?:string|null){
  // Matching a customer's finish sample is not a request to manufacture a sample.
  const text=(value??"").toLowerCase().replace(/(?<!\p{L})(?:по|согласно|без|не|под)\s+(?:предоставленному\s+|нашему\s+|их\s+)?(?:образ(?:ец|ц[уа])|мок[ -]?ап[уа]?)(?!\p{L})/gu,"");
  return /(?<!\p{L})(?:образец|образц(?:ы|а|ов)|мок[ -]?ап(?:ы|а|ов)?|mock[ -]?ups?)(?!\p{L})/iu.test(text);
}

export function productKind(order:OrderFlags,item:Product,template?:string|null){
  if(order.sourceReclamation)return "Рекламация";
  if(order.sourceSample||[order.comment,item.comment,item.name].some(sampleText))return "Образец";
  const name=item.name.toLowerCase();
  if(/(?<!\p{L})руч(?:к[а-яё]*|ек)(?!\p{L})/u.test(name))return "Ручки";
  if(/(?<!\p{L})(?:зеркал|навигац|индивидуальн)/u.test(name))return "Индивидуальные изделия";
  if(/(?<!\p{L})(?:полос(?:а|ы|у|ой|ка|ки|ок)?|профил(?:ь|я|и|ей|ем)|пластин(?:а|ы|у|ой)?)(?!\p{L})/u.test(name))return "Погонаж";
  const category=template?.trim().toLowerCase();
  return ["Погонаж","Ручки","Фабрики","Люкс","Проекты","Услуги","Образец"].find(k=>k.toLowerCase()===category)??"Индивидуальные изделия";
}

export function reclamationField(row:Record<string,unknown>){
  const configured=process.env.UNF_1C_RECLAMATION_FIELD?.trim();
  return Object.keys(row).find(key=>typeof row[key]==="boolean"&&(configured?key===configured:
    /^(?:это|признак|заказ)?рекламация$/iu.test(key.replace(/[ _]/g,""))));
}
