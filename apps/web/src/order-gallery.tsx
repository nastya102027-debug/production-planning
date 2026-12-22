/// <reference types="vite/client" />
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Maximize2, Paperclip, X } from "lucide-react";
import { productionApi } from "./production-api";
import { catalogCover } from "./catalog-cover";
import { productCover } from "./product-cover";
import type { OrderFile } from "./order-files";

const pdf = (f: OrderFile) => f.mime === "application/pdf" || /\.pdf$/i.test(f.name);

export function previewFiles(files:OrderFile[], orderId:string) {
  return files.filter(f =>
    f.source === "1c" &&
    f.url === `/api/orders/${orderId}/files/1c/${f.id}` &&
    (pdf(f) || /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(f.name) ||
      /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(f.mime))
  ).sort((a,b)=>Number(pdf(a))-Number(pdf(b)));
}

function Sheet({file, width}: {file:OrderFile; width:number}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stop = false;
    let dispose: (() => void) | undefined;
    async function draw() {
      const [lib, worker] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]);
      if (stop) return;
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      const task = lib.getDocument({url:file.url, isEvalSupported:false, disableAutoFetch:true, disableStream:true});
      dispose = () => { void task.destroy().catch(()=>{}); };
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const canvas = ref.current;
      if (stop || !canvas) return;
      const base = page.getViewport({scale:1});
      const viewport = page.getViewport({scale:width/Math.max(base.width,base.height)});
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({canvas,viewport}).promise;
    }
    void draw().catch(()=>{if(!stop)setFailed(true);}).finally(()=>{dispose?.(); dispose=undefined;});
    return () => {stop=true; dispose?.(); dispose=undefined;};
  }, [file.url,width]);
  return failed ? <span>PDF · открыть файл</span> : <canvas ref={ref} aria-label={file.name}/>;
}

function Picture({file,width}: {file:OrderFile; width:number}) {
  const [failed,setFailed]=useState(false);
  if (pdf(file)) return <Sheet file={file} width={width}/>;
  return failed ? <span>Нет превью</span> : <img alt={file.name} src={file.url} decoding="async" onError={()=>setFailed(true)}/>;
}

export function OrderGallery({orderId, revision, openFiles, itemName}: {itemName:string; orderId:string; revision:number; openFiles:()=>void}) {
  const box=useRef<HTMLDivElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const [visible,setVisible]=useState(false);
  const [files,setFiles]=useState<OrderFile[]>([]);
  const [state,setState]=useState("Загрузка…");
  const [index,setIndex]=useState(0);
  const [expanded,setExpanded]=useState(false);
  const [large,setLarge]=useState(false);
  const touch=useRef<number | undefined>(undefined);
  useEffect(()=>{
    const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{rootMargin:"160px"});
    observer.observe(box.current!);
    return ()=>observer.disconnect();
  },[]);
  const active=visible || expanded;
  useEffect(()=>{
    if(!active){setFiles([]);setIndex(0);setState("Загрузка…");return;}
    const controller=new AbortController();
    productionApi<{files:OrderFile[]}>(`/orders/${orderId}/files`,{signal:controller.signal}).then(data=>{
      if(controller.signal.aborted)return;
      const next=previewFiles(data.files,orderId);
      setFiles(next); setState(data.files.some(f=>f.source==="1c")?"Нет превью 1С":"Нет вложений 1С");
      setIndex(0);
      if(!next.length){setExpanded(false);setLarge(false);}
    }).catch(()=>{if(!controller.signal.aborted){setState("Ошибка загрузки");setFiles([]);setExpanded(false);}});
    return ()=>controller.abort();
  },[active,orderId,revision]);
  const file=files[index];
  const empty=!file && state==="Нет вложений 1С";
  const illustration=empty ? productCover(itemName) : null;
  const model=empty ? catalogCover(itemName) : null;
  // Если задана отделка, не заменяем подходящий образец стали фотографией латунного профиля.
  const catalog=model && !(illustration && /нерж|aisi|нитрид|pvd|сталь|стали/i.test(itemName)) ? model : null;
  const cover=catalog ? null : illustration;
  const hint=catalog ? `Аналог из каталога · ${catalog.name} · арт. ${catalog.sku}. Размер и отделка могут отличаться. Нет вложений 1С` : "";
  function step(delta:number){
    if(files.length>1)setIndex(n=>(n+delta+files.length)%files.length);
  }
  const arrows=files.length>1 && <>
    <button type="button" aria-label="Предыдущий файл" onClick={()=>step(-1)}><ChevronLeft size={17}/></button>
    <span>{index+1} / {files.length}</span>
    <button type="button" aria-label="Следующий файл" onClick={()=>step(1)}><ChevronRight size={17}/></button>
  </>;
  return <>
    <div className="lt-gallery" ref={box} onClick={e=>e.stopPropagation()}
      onTouchStart={e=>touch.current=e.touches[0].clientX}
      onTouchEnd={e=>{const dx=(touch.current??0)-e.changedTouches[0].clientX;if(Math.abs(dx)>40)step(Math.sign(dx));}}
      onKeyDown={e=>{e.stopPropagation();if(e.key==="ArrowRight")step(1);if(e.key==="ArrowLeft")step(-1);if(e.key==="Escape")setExpanded(false);}}>
      <button type="button" className="lt-cover" data-example={!!cover || !!catalog} aria-expanded={expanded} title={hint || (file ? "1С · "+file.name : (cover ? "Иллюстрация · "+itemName+" · " : "")+state+" · Все файлы заказа")}
        aria-label={hint || (file?"Просмотр 1С: "+file.name:state+" · Все файлы заказа")} onClick={()=>file?setExpanded(!expanded):openFiles()}>
        {file && active?<Picture key={file.url} file={file} width={320}/>:catalog?
          <span className="lt-example"><span className="lt-catalog-art" aria-hidden="true"
            style={{backgroundPosition:(catalog.index%10)*100/9+"% "+Math.floor(catalog.index/10)*10+"%"}}/>
            <span>Аналог · {catalog.sku}</span></span>:cover?
          <span className="lt-example"><span className="lt-product-art" aria-hidden="true"
            style={{aspectRatio:cover.ratio,backgroundPosition:cover.x+"% "+cover.y+"%"}}/>
            <span>{cover.label}</span></span>:<><Paperclip size={16}/>{state}</>}
      </button>
      {arrows&&<div className="lt-arrows">{arrows}</div>}
    </div>
    {expanded&&file&&<div className="lt-expanded" onClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==="Escape"&&!large)setExpanded(false);}}>
      <Picture key={file.url} file={file} width={1500}/>
      <div><small>1С · Вложение заказа</small><b>{file.name}</b>
        {arrows&&<div className="lt-arrows">{arrows}</div>}
        <button onClick={()=>{setLarge(true);dialog.current?.showModal();}}><Maximize2 size={16}/> На весь экран</button>
        <a href={file.url} target="_blank" rel="noopener noreferrer">Открыть оригинал</a>
        <a href={file.url} download={file.name}><Download size={16}/> Скачать</a>
        <button onClick={()=>setExpanded(false)}><X size={16}/> Свернуть</button>
      </div>
      <dialog ref={dialog} aria-label={file.name} onClose={()=>setLarge(false)}>
        <div><button onClick={()=>dialog.current?.close()}><X/> Закрыть</button>{arrows}{file.name}</div>
        {large&&<Picture key={file.url} file={file} width={3000}/>}
      </dialog>
    </div>}
  </>;
}
