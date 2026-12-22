import {blank,product,materials,grinding,patinas,decode,encode} from './route-product';
import { useRef, useState } from 'react';
import { createPortal } from "react-dom";
import { OrderFilesDialog } from "./order-files";
import { useTheme } from "./theme";
import { ReactFlow, useReactFlow, ConnectionLineType, Background, Controls, MiniMap, Handle, Position, MarkerType, applyNodeChanges, applyEdgeChanges, type Node, type Edge, type NodeProps, type Connection, type OnConnectEnd, type ReactFlowInstance } from '@xyflow/react';
import dagre from '@dagrejs/dagre';
import '@xyflow/react/dist/style.css';
import './route-graph.css';
import './route-premium.css';
import { workCenterIcon } from './work-center-icons';
import { productionApi as api } from './production-api';
import { incomingDetails } from './route-inheritance';
type Center={id:string;name:string};
type ComponentPart={name:string;material:string;quantity:number;unit:string};
type Details=typeof blank & {manualTitle?:boolean;manualMaterial?:boolean;title:string;workCenterId:string;material?:string|null;quantity?:number|null;unit?:string|null;comment?:string|null;components:ComponentPart[]};
type Step=Omit<Details,keyof typeof blank> & {id:string;position:number;canvasX?:number|null;canvasY?:number|null;workCenter:Center;predecessors:{predecessorId:string}[]};
export type ProductionRoute={id:string;name:string;version:number;steps:Step[]};
type StageNode=Node<Details & {centerName:string},'stage'>;
const edgeStyle={stroke:'#c49b43',strokeWidth:2};
function edge(source:string,target:string):Edge{return {id:`${source}-${target}`,source,target,interactionWidth:28,type:'smoothstep',markerEnd:{type:MarkerType.ArrowClosed,color:'#c49b43'},style:edgeStyle};}
function arrange(nodes:StageNode[],edges:Edge[]):StageNode[]{
  const graph=new dagre.graphlib.Graph();graph.setGraph({rankdir:'LR',nodesep:40,ranksep:70});graph.setDefaultEdgeLabel(()=>({}));
  nodes.forEach(n=>graph.setNode(n.id,{width:264,height:210}));edges.forEach(e=>graph.setEdge(e.source,e.target));dagre.layout(graph);
  return nodes.map(n=>({...n,position:{x:graph.node(n.id).x-132,y:graph.node(n.id).y-105}}));
}
function Stage({id,data,selected}:NodeProps<StageNode>){
  const {deleteElements}=useReactFlow();
  const parts=data.components.filter(part=>part.name.trim());
  const Icon=workCenterIcon(data.centerName);
  return <div className={`graph-stage ${selected?'selected':''}`}>
  <button className="graph-card-delete nodrag nopan" aria-label={`Удалить карточку ${data.centerName}`} title="Удалить карточку" onClick={event=>{event.stopPropagation();void deleteElements({nodes:[{id}]});}}>×</button><Handle type="target" position={Position.Left} aria-label="Вход этапа"/><div className="stage-body nowheel"><div className="stage-heading"><Icon className="stage-icon" aria-hidden="true"/><strong>{data.centerName}</strong></div>
  {data.title.trim()&&data.title.trim()!==data.centerName.trim()&&<b title={data.title}>{data.title}</b>}
  {data.dimensions&&<span>{data.dimensions}</span>}
  {data.material?.trim()&&<ol className="graph-material-list nowheel nodrag">{data.material.split("\n").map(v=>v.trim()).filter(Boolean).map((material,index)=><li key={index} title={material}>{material}</li>)}</ol>}
  {data.grinding&&<span>Шлифовка · {data.grinding}</span>}
  {data.patina&&<span>Патина · {data.patina}</span>}
  {data.nitride&&<span>Нитрид · {data.nitride}</span>}
  {data.finish&&<span>Финишное покрытие · {data.finish}</span>}
  {(data.sample||data.location)&&<span>{data.sample?'По образцу':'Где образец'} · {data.location||'место не указано'}</span>}
  {data.quantity!=null&&<span>Количество: {data.quantity}{data.unit?.trim()?` ${data.unit.trim()}`:''}</span>}
  {parts.length>0&&<div className="stage-components"><b>Составные детали</b><ul>{parts.map((part,index)=><li key={index}>{part.name}{part.material.trim()?` · ${part.material.trim()}`:''} · {part.quantity} {part.unit}</li>)}</ul></div>}
  {data.comment?.trim()&&<span title={data.comment}>Комментарий: {data.comment}</span>}
  </div><Handle type="source" position={Position.Right} aria-label="Выход этапа"/>
</div>;}
const nodeTypes={stage:Stage};
export function RouteBuilder({item,orderId,launchQuantity,centers,initial,onClose,onSaved,templateId,templateMeta,createTemplate=false}:{item:{id:string;name:string};orderId?:string;launchQuantity?:number|"";centers:Center[];initial?:ProductionRoute;onClose:()=>void;onSaved:(route:ProductionRoute)=>void;templateId?:string;templateMeta?:{description?:string|null;category?:string|null};createTemplate?:boolean}){
  const [wide,setWide]=useState(false);
  const [filesOpen,setFilesOpen]=useState(false);
  const defaults=product(item.name);
  const stageQuantity=!templateId&&!createTemplate&&launchQuantity&&launchQuantity>0?launchQuantity:null;
  const initialEdges=initial?.steps.flatMap(s=>s.predecessors.map(p=>edge(p.predecessorId,s.id)))??[];
  const initialNodes:StageNode[]=initial?.steps.map(s=>({id:s.id,type:'stage',position:{x:s.canvasX??0,y:s.canvasY??0},data:{title:s.title,workCenterId:s.workCenter.id,centerName:s.workCenter.name,material:s.material,quantity:s.quantity??stageQuantity,unit:s.unit,...decode(s.comment),manualTitle:true,manualMaterial:true,components:s.components??[]}}))??[];
  const theme=useTheme();
  const [nodes,setNodes]=useState<StageNode[]>(()=>initial?.steps.some(s=>s.canvasX==null||s.canvasY==null)?arrange(initialNodes,initialEdges):initialNodes),[edges,setEdges]=useState<Edge[]>(initialEdges),[name,setName]=useState(initial?.name??''),[search,setSearch]=useState(''),[selected,setSelected]=useState(initialNodes[0]?.id??''),[target,setTarget]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false),[dirty,setDirty]=useState(false),[flow,setFlow]=useState<ReactFlowInstance<StageNode>|null>(null);
  const canvas=useRef<HTMLDivElement>(null);
  const selectedEdge=edges.find(e=>e.selected);
  const chosen=nodes.find(n=>n.id===selected);
  function patch(data:Partial<StageNode['data']>){setNodes(rows=>rows.map(n=>n.id===selected?{...n,data:{...n.data,...data}}:n));setDirty(true);}
  function connect(c:Connection|{source:string;target:string}){
    if(!c.source||!c.target||c.source===c.target)return setError('Нельзя соединить блок с самим собой');
    if(edges.some(e=>e.source===c.source&&e.target===c.target))return setError('Такая связь уже есть');
    const visited=new Set<string>();function reaches(id:string):boolean{if(id===c.source)return true;if(visited.has(id))return false;visited.add(id);return edges.filter(e=>e.source===id).some(e=>reaches(e.target));}
    if(reaches(c.target))return setError('Эта связь создаёт цикл');
    const nextEdges=[...edges,edge(c.source!,c.target!)];
    const inherited=incomingDetails(nodes,nextEdges,c.target);
    if(inherited.material.length>500){setError('Объединённый материал превышает 500 символов. Сократите описание материалов');return;}
    setNodes(rows=>rows.map(n=>n.id===c.target?{...n,data:{...n.data,
      title:n.data.manualTitle?n.data.title:inherited.title||n.data.title,
      material:n.data.manualMaterial?n.data.material:inherited.material||n.data.material}}:n));
    setEdges(nextEdges);setError('');setDirty(true);
  }
  const finishConnection:OnConnectEnd=(event,state)=>{
    if(saving||state.isValid||!state.fromNode)return;
    const point='changedTouches' in event?event.changedTouches[0]:event;
    if(!point)return;
    const element=document.elementFromPoint(point.clientX,point.clientY)?.closest('.react-flow__node');
    if(!element||!canvas.current?.contains(element))return;
    const id=element.getAttribute('data-id');
    if(!id||id===state.fromNode.id)return;
    connect(state.fromHandle?.type==='target'?{source:id,target:state.fromNode.id}:{source:state.fromNode.id,target:id});
  };
  function removeNode(){setNodes(rows=>rows.filter(n=>n.id!==selected));setEdges(rows=>rows.filter(e=>e.source!==selected&&e.target!==selected));setSelected('');setDirty(true);}
  function add(center:Center,dropped?:{x:number;y:number}){if(saving||nodes.length>=100)return;const id=crypto.randomUUID();const bounds=canvas.current?.getBoundingClientRect();const origin=flow&&bounds?flow.screenToFlowPosition({x:bounds.left+40,y:bounds.top+60}):{x:40,y:60};let position=dropped??origin;if(!dropped){let attempts=0;while(nodes.some(n=>Math.abs(n.position.x-position.x)<284&&Math.abs(n.position.y-position.y)<230)&&attempts<100){attempts++;position={x:origin.x+(attempts%2)*320,y:origin.y+Math.floor(attempts/2)*250};}}setNodes(rows=>[...rows,{id,type:'stage',position,data:{...(templateId||createTemplate?{...blank,title:center.name,material:''}:defaults),workCenterId:center.id,centerName:center.name,quantity:stageQuantity,unit:'шт.',comment:'',components:[]}}]);setSelected(id);setDirty(true);}
  function close(){if(!dirty||window.confirm('Закрыть маршрут без сохранения изменений?'))onClose();}
  const graphPayload=(routeName:string)=>{
    const long=nodes.find(n=>encode(n.data).length>2000);
    if(long)throw new Error(long.data.centerName+' — сократите комментарий или параметры. Вместе они занимают больше 2000 символов.');
    return ({name:routeName,nodes:nodes.map(n=>({id:n.id,workCenterId:n.data.workCenterId,title:n.data.title,material:n.data.material??null,quantity:n.data.quantity??null,unit:n.data.unit??null,comment:encode(n.data)||null,components:n.data.components,canvasX:n.position.x,canvasY:n.position.y})),edges:edges.map(e=>({source:e.source,target:e.target}))});};
  async function save(){if(saving)return;setSaving(true);setError('');try{const payload=graphPayload(name);const isTemplate=!!templateId||createTemplate;const saved=await api<ProductionRoute>(templateId?`/route-templates/${templateId}`:createTemplate?'/route-templates':`/order-items/${item.id}/routes`,{method:templateId?'PUT':'POST',body:JSON.stringify(isTemplate?{...payload,nodes:payload.nodes.map(node=>({...node,quantity:null})),description:templateMeta?.description??null,category:templateMeta?.category??null}:payload)});onSaved(saved);}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить');}finally{setSaving(false);}}
  async function saveTemplate(){const templateName=window.prompt('Название шаблона',name);if(!templateName?.trim())return;const description=window.prompt('Краткое описание шаблона','');if(description===null)return;const category=window.prompt('Категория шаблона (необязательно)','');if(category===null)return;setSaving(true);setError('');try{const payload=graphPayload(templateName.trim());await api('/route-templates',{method:'POST',body:JSON.stringify({...payload,nodes:payload.nodes.map(node=>({...node,quantity:null})),description:description.trim()||null,category:category.trim()||null})});setDirty(false);window.alert('Шаблон маршрута сохранён. Его можно выбрать для другой позиции в разделе «Запуски».');}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить шаблон');}finally{setSaving(false);}}
  return <div className="modal-backdrop route-backdrop"><section className="graph-builder" role="dialog" aria-modal="true" aria-label="Конструктор маршрута">
    <header><div><small>ТЕХНОЛОГИЧЕСКИЙ МАРШРУТ</small><h2>{item.name}</h2></div><div className="graph-header-actions">{orderId&&<button type="button" onClick={()=>setFilesOpen(true)}>Чертежи и файлы заказа</button>}<button disabled={saving} onClick={close} aria-label="Закрыть маршрут">×</button></div></header>
    <div className="graph-toolbar"><label>Название маршрута<input value={name} maxLength={200} onChange={e=>{setName(e.target.value);setDirty(true);}}/></label><button onClick={()=>{setNodes(arrange(nodes,edges));setError('');setDirty(true);setTimeout(()=>void flow?.fitView({padding:.18,maxZoom:1.05,duration:200}),80);}}>Выровнять схему</button><button onClick={()=>void flow?.fitView({padding:.15})}>Показать весь маршрут</button><button aria-pressed={wide} onClick={()=>setWide(!wide)}>{wide?'Вернуть панели':'Только схема'}</button></div>
    {!wide&&<aside className="graph-palette"><b>Участки</b><input aria-label="Найти участок" placeholder="Найти участок" value={search} onChange={e=>setSearch(e.target.value)}/>{centers.filter(c=>c.name.toLowerCase().includes(search.toLowerCase())).map(c=>{const Icon=workCenterIcon(c.name);return <button title={"Добавить или перетащить на схему · "+c.name} key={c.id} aria-label={c.name} disabled={saving||nodes.length>=100} draggable={!saving} onDragStart={event=>{event.dataTransfer.setData("application/route-center",c.id);event.dataTransfer.effectAllowed="copy";}} onClick={()=>add(c)}><Icon className="palette-icon" aria-hidden="true"/><span>{c.name}</span><span className="palette-plus" aria-hidden="true">+</span></button>})}</aside>}
    <div className={wide?'graph-workspace wide-canvas':'graph-workspace'}>
    <div ref={canvas} className="graph-canvas" onDragOver={event=>{if(event.dataTransfer.types.includes("application/route-center")){event.preventDefault();event.dataTransfer.dropEffect="copy";}}} onDrop={event=>{event.preventDefault();const center=centers.find(c=>c.id===event.dataTransfer.getData("application/route-center"));if(center&&flow)add(center,flow.screenToFlowPosition({x:event.clientX,y:event.clientY}));}}><ReactFlow<StageNode> colorMode={theme} nodes={nodes} edges={edges} nodeTypes={nodeTypes} onInit={setFlow} onNodesChange={changes=>{setNodes(rows=>applyNodeChanges(changes,rows));if(changes.some(c=>c.type==='position'||c.type==='remove'))setDirty(true);}} onEdgesChange={changes=>{setEdges(rows=>applyEdgeChanges(changes,rows));if(changes.some(c=>c.type==='remove'))setDirty(true);}} onNodesDelete={removed=>{setEdges(rows=>rows.filter(e=>!removed.some(n=>n.id===e.source||n.id===e.target)));}} onEdgeClick={(_,edge)=>{setSelected('');setEdges(rows=>rows.map(e=>({...e,selected:e.id===edge.id})));}} onConnect={connect} onConnectEnd={finishConnection} onNodeClick={(_,n)=>{setWide(false);setSelected(n.id);setTarget('');}} onPaneClick={()=>setSelected('')} fitView fitViewOptions={{padding:.18,maxZoom:1.05}} defaultViewport={{x:0,y:0,zoom:1}} minZoom={.15} maxZoom={1.4} connectOnClick connectionRadius={28} connectionLineType={ConnectionLineType.SmoothStep} connectionLineStyle={{stroke:"#c49b43",strokeWidth:2,strokeDasharray:"5 4"}} snapToGrid snapGrid={[20,20]} deleteKeyCode={['Backspace','Delete']} nodesDraggable={!saving} nodesConnectable={!saving} edgesReconnectable={false}><Background gap={20}/><Controls/><MiniMap pannable zoomable/></ReactFlow>{selectedEdge&&<div className="graph-edge-tools"><span>{nodes.find(n=>n.id===selectedEdge.source)?.data.centerName} → {nodes.find(n=>n.id===selectedEdge.target)?.data.centerName}</span><button disabled={saving} onClick={()=>{setEdges(rows=>rows.filter(e=>e.id!==selectedEdge.id));setDirty(true);}}>Удалить связь</button></div>}<div className="graph-help">Тяните от точки на нужную карточку — стрелка соединится сама</div></div>
    <aside className="graph-inspector">{!chosen?<p>Нажмите на блок, чтобы изменить операцию, материал и составные детали.</p>:<><h3>Параметры этапа</h3>
    {initial&&!templateId&&!createTemplate&&<button onClick={()=>{
      const d=chosen.data;
      patch({title:!d.title||d.title===item.name||d.title===d.centerName?defaults.title:d.title,
        dimensions:d.dimensions||defaults.dimensions,material:d.material||defaults.material,
        patina:d.patina||defaults.patina,grinding:d.grinding||defaults.grinding,nitride:d.nitride||defaults.nitride,finish:d.finish||defaults.finish});
    }}>Дополнить из заказа</button>}<label>Участок<select aria-label="Участок блока" value={chosen.data.workCenterId} onChange={e=>patch({workCenterId:e.target.value,centerName:centers.find(c=>c.id===e.target.value)!.name})}>{!centers.some(c=>c.id===chosen.data.workCenterId)&&<option value={chosen.data.workCenterId}>{chosen.data.centerName} (неактивен)</option>}{centers.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>Наименование<textarea rows={2} value={chosen.data.title} maxLength={500} onChange={e=>patch({title:e.target.value,manualTitle:true})}/></label><label>Размеры<input value={chosen.data.dimensions} onChange={e=>patch({dimensions:e.target.value})}/></label>
    <datalist id="route-metals">{materials.map(v=><option key={v} value={v}/>)}</datalist>
    <div className="graph-material-fields">{(chosen.data.material??'').split('\n').map((material,index,materials)=><div className="graph-material-field" key={index}><label>Материал {index+1}<input list="route-metals" aria-label={`Материал ${index+1}`} value={material} maxLength={Math.max(0,500-(chosen.data.material??'').length+material.length)} onChange={event=>patch({manualMaterial:true,material:materials.map((value,i)=>i===index?event.target.value:value).join('\n')})}/></label><button aria-label={`Удалить материал ${index+1}`} title="Удалить материал" onClick={()=>patch({manualMaterial:true,material:materials.filter((_,i)=>i!==index).join('\n')})}>×</button></div>)}<button disabled={(chosen.data.material??'').length>=499} onClick={()=>patch({manualMaterial:true,material:(chosen.data.material??'')+'\n'})}>Добавить материал</button></div><div className="stage-pair">
    {(['grinding','patina'] as const).map(key=><label key={key}>{key==='patina'?'Патина':'Шлифовка'}
      <input list={key} value={chosen.data[key]} placeholder={key==='patina'?'Без патины':'Выбрать'} onFocus={e=>{if(key==='grinding'&&chosen.data.grinding==='Требуется')e.target.select();}} onChange={e=>patch({[key]:e.target.value})}/>
      <datalist id={key}>{(key==='patina'?patinas:grinding).map(v=><option key={v} value={v}/>)}</datalist>
    </label>)}</div>
    <label>Нитрид — цвет покрытия<input value={chosen.data.nitride} maxLength={500} placeholder="Указать цвет" onChange={e=>patch({nitride:e.target.value})}/></label>
    <label>Финишное покрытие<input list="route-finishes" value={chosen.data.finish} maxLength={500} placeholder="Лак или Антипальчик" onChange={e=>patch({finish:e.target.value})}/><datalist id="route-finishes"><option value="Лак"/><option value="Антипальчик"/></datalist></label>
    <label className="stage-sample"><input type="checkbox" checked={chosen.data.sample} onChange={e=>patch({sample:e.target.checked})}/>По образцу</label>
    <label>Где сейчас образец<input placeholder="Участок или сотрудник" value={chosen.data.location} onChange={e=>patch({location:e.target.value})}/></label>
    <div className="stage-pair"><label>Количество<input type="number" min="0.001" max="1000000000" step="any" value={chosen.data.quantity??''} onChange={e=>patch({quantity:e.target.value===''?null:Number(e.target.value)})}/></label><label>Единица измерения<input value={chosen.data.unit??''} maxLength={40} onChange={e=>patch({unit:e.target.value})}/></label></div><label>Комментарий<textarea aria-label="Комментарий" value={chosen.data.comment??''} maxLength={2000} onChange={e=>patch({comment:e.target.value})}/></label><h4>Составные детали</h4>{chosen.data.components.map((part,i)=><fieldset key={i}><legend>Деталь {i+1}</legend>{(['name','material','quantity','unit'] as const).map(field=><label key={field}>{({name:'Наименование детали',material:'Материал детали',quantity:'Количество деталей',unit:'Единица детали'})[field]}<input type={field==='quantity'?'number':'text'} min={field==='quantity'?.001:undefined} step="any" value={part[field]} onChange={e=>patch({components:chosen.data.components.map((p,j)=>j===i?{...p,[field]:field==='quantity'?Number(e.target.value):e.target.value}:p)})}/></label>)}<button onClick={()=>patch({components:chosen.data.components.filter((_,j)=>i!==j)})}>Удалить деталь {i+1}</button></fieldset>)}<button disabled={chosen.data.components.length>=100} onClick={()=>patch({components:[...chosen.data.components,{name:'',material:'',quantity:1,unit:'шт.'}]})}>Добавить составную деталь</button><h4>Связи</h4><label>Соединить с<select aria-label="Следующий блок" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Выберите блок</option>{nodes.filter(n=>n.id!==selected).map(n=><option key={n.id} value={n.id}>{n.data.centerName} — {n.data.title}</option>)}</select></label><button disabled={!target} onClick={()=>connect({source:selected,target})}>Добавить связь</button>{edges.filter(e=>e.source===selected||e.target===selected).map(e=><div className="graph-link-row" key={e.id}><span>{nodes.find(n=>n.id===e.source)?.data.centerName} → {nodes.find(n=>n.id===e.target)?.data.centerName}</span><button aria-label="Удалить связь" onClick={()=>{setEdges(rows=>rows.filter(row=>row.id!==e.id));setDirty(true);}}>×</button></div>)}<button className="graph-delete" onClick={removeNode}>Удалить блок</button></>}</aside></div>
    {error&&<div className="planning-error" role="alert">{error}</div>}<footer><span>{templateId?'Изменения сохранятся в этом шаблоне.':createTemplate?'Шаблон можно будет дополнить и настроить в библиотеке.':'Сохраняется новая версия. Созданные запуски сохраняют прежний маршрут.'}</span>{!createTemplate&&<button data-edit onClick={()=>void saveTemplate()} disabled={saving||!nodes.length}>Сохранить как шаблон</button>}<button onClick={close} disabled={saving}>Отмена</button><button className="primary" onClick={save} disabled={saving||!name.trim()||!nodes.length}>{saving?'Сохраняю…':templateId?'Сохранить шаблон':createTemplate?'Создать шаблон':'Сохранить маршрут'}</button></footer>
  {filesOpen&&orderId&&createPortal(<OrderFilesDialog orderId={orderId} title={`Файлы заказа · ${item.name}`} onClose={()=>setFilesOpen(false)}/>,document.body)}
  </section></div>;
}
