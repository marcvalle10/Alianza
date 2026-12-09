import { useEffect, useRef, useState } from 'react';
import { Switch, Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Input, ui } from './ui';
import { CatalogSelect } from './CatalogLinks';
import QuotePdfButton from './QuotePdfButton';
import { useSession } from '../services/session';
import { useCommercial, useCommercialCommand, useTicketMaterials, commercialError } from '../services/commercial';
import { useCatalog } from '../services/use-catalog';
import { useOperations } from './Operations';
import { type Project, projectOpen } from '../domain/catalog';
import { type Ticket } from '../domain/tickets';
import { type CommercialData, type Product, type Quote, type DraftLine, type ScopeType, type MaterialUsage, type Movement, type Expense, units, quoteLabels, expenseLabels, bps, cents, milli, mxn, qtyText, quotePreview, budgetFor } from '../domain/commercial';

type Tab='products'|'inventory'|'quotes'|'materials'|'budget';
const tabLabels:Record<Tab,string>={products:'Productos',inventory:'Inventario',quotes:'Cotizaciones',materials:'Materiales',budget:'Presupuesto'};
const heading={color:'#17394f',fontSize:19,fontWeight:'700' as const};
const muted=ui.subtitle;
const date=(v?:{toDate():Date}|null)=>v?.toDate().toLocaleString('es-MX')||'Pendiente';
const openTicket=(t:Ticket)=>Boolean(t.clientUid)&&!['Concluido','Cancelado','Pendiente de conformidad'].includes(t.status);
const materialOptions=(products:Product[])=>products.filter(p=>p.kind==='material'&&p.active).map(p=>({value:p.id,label:p.sku+' · '+p.name+' ('+qtyText(p.stockMilli)+' '+p.unit+')'}));
const ticketOptions=(tickets:Ticket[])=>tickets.map(t=>({value:t.id,label:t.request.equipment+' · '+t.id+' · '+t.status}));
const projectOptions=(projects:Project[])=>projects.map(p=>({value:p.id,label:p.name+' · '+p.status}));
function Tag({label}:{label:string}){return <Text style={{alignSelf:'flex-start',backgroundColor:'#e3edf6',paddingHorizontal:10,paddingVertical:6,borderRadius:8,color:'#1d5f7f',fontSize:12,fontWeight:'700'}}>{label}</Text>;}
type Runner={busy:boolean;run(action:string,payload:()=>Record<string,unknown>,onDone?:(result:{id:string})=>void,message?:string):Promise<void>};
function useRunner(){
  const command=useCommercialCommand(),lock=useRef(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  async function run(action:string,payload:()=>Record<string,unknown>,done?:(result:{id:string})=>void,success='Operación registrada correctamente.'){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');setMessage('');
    try{const result=await command(action,payload());done?.(result);setMessage(success);}
    catch(e){setError(commercialError(e));}finally{lock.current=false;setBusy(false);}
  }
  return {busy,error,message,run,clear:()=>{setError('');setMessage('');}};
}
function MoneySummary({subtotal,tax,total}:{subtotal:number;tax:number;total:number}){
  return <View style={{backgroundColor:'#eaf2f7',borderRadius:12,padding:16,gap:8}}>
    <View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><Text style={muted}>Subtotal</Text><Text style={ui.dark}>{mxn(subtotal)}</Text></View>
    <View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><Text style={muted}>IVA</Text><Text style={ui.dark}>{mxn(tax)}</Text></View>
    <View style={{flexDirection:'row',justifyContent:'space-between',gap:8,borderTopColor:'#afc6d7',borderTopWidth:1,paddingTop:10}}><Text style={heading}>Total MXN</Text><Text style={heading}>{mxn(total)}</Text></View>
  </View>;
}
function ProductPanel({data,runner}:{data:CommercialData;runner:Runner}){
  type Draft={productId?:string;expectedRevision?:number;sku:string;name:string;brand:string;description:string;kind:'material'|'service';unit:string;price:string;active:boolean};
  const blank=():Draft=>({sku:'',name:'',brand:'',description:'',kind:'material',unit:'pieza',price:'',active:true});
  const [form,setForm]=useState<Draft|null>(null),[search,setSearch]=useState(''),[showAll,setShowAll]=useState(false);
  const edit=(p:Product)=>setForm({productId:p.id,expectedRevision:p.revision,sku:p.sku,name:p.name,brand:p.brand||'',description:p.description,kind:p.kind,unit:p.unit,price:(p.priceCents/100).toFixed(2),active:p.active});
  const set=(key:keyof Draft,value:string|boolean)=>setForm(f=>f?{...f,[key]:value}:null);
  function save(f:Draft){void runner.run('saveProduct',()=>({...(f.productId?{productId:f.productId,expectedRevision:f.expectedRevision}:{}),sku:f.sku,name:f.name,brand:f.brand,description:f.description,kind:f.kind,unit:f.unit,priceCents:cents(f.price),active:f.active}),()=>setForm(null),'Producto guardado.');}
  return <View style={{gap:14}}>
    {form?<View style={ui.card}>
      <Text style={heading}>{form.productId?'Editar producto':'Nuevo producto / servicio'}</Text>
      <Input label="SKU" value={form.sku} onChange={v=>set('sku',v)} disabled={runner.busy||Boolean(form.productId)}/>
      <Input label="Nombre del producto" value={form.name} onChange={v=>set('name',v)} disabled={runner.busy}/>
      <Input label="Marca (opcional)" value={form.brand} onChange={v=>set('brand',v)} disabled={runner.busy}/>
      <Input label="Descripción" value={form.description} onChange={v=>set('description',v)} multiline disabled={runner.busy}/>
      <CatalogSelect label="Tipo" value={form.kind} options={[{value:'material',label:'Material / refacción'},{value:'service',label:'Servicio / mano de obra'}]} disabled={runner.busy||Boolean(form.productId)} onChange={v=>set('kind',v)}/>
      <CatalogSelect label="Unidad" value={form.unit} options={units.map(v=>({value:v,label:v}))} disabled={runner.busy||Boolean(form.productId)} onChange={v=>set('unit',v)}/>
      <Input label="Precio de venta unitario (MXN, sin IVA)" value={form.price} onChange={v=>set('price',v)} disabled={runner.busy}/>
      {form.productId&&<View style={ui.row}><Switch accessibilityLabel="Producto activo" value={form.active} disabled={runner.busy} onValueChange={v=>set('active',v)}/><Text style={muted}>{form.active?'Activo':'Archivado'}</Text></View>}
      <View style={ui.row}><Button title="Guardar producto" disabled={runner.busy||!form.name.trim()||!form.sku.trim()} onPress={()=>save(form)}/><Button title="Cancelar edición" secondary disabled={runner.busy} onPress={()=>setForm(null)}/></View>
    </View>:<View style={ui.card}><Text style={heading}>Catálogo comercial</Text><Button title="Nuevo producto" disabled={runner.busy} onPress={()=>setForm(blank())}/><Input label="Buscar producto o SKU" value={search} onChange={setSearch}/><Button title={showAll?'Mostrar solo activos':'Mostrar también archivados'} secondary onPress={()=>setShowAll(v=>!v)}/></View>}
    {!form&&data.products.filter(p=>(showAll||p.active)&&(p.sku+' '+p.name).toLowerCase().includes(search.toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name)).map(p=><View key={p.id} style={ui.card}>
      <View style={ui.row}><Tag label={p.kind==='material'?'Material':'Servicio'}/><Tag label={p.active?'Activo':'Archivado'}/></View><Text style={heading}>{p.name}</Text><Text style={muted}>{p.sku} · {p.unit}{p.brand?' · '+p.brand:''}</Text><Text>{p.description}</Text><Text style={ui.dark}>Precio de venta: {mxn(p.priceCents)}</Text>{p.kind==='material'&&<Text style={muted}>Existencias: {qtyText(p.stockMilli)} {p.unit} · Costo promedio: {mxn(data.costs.find(c=>c.id===p.id)?.unitCostCents||0)}</Text>}
      <Button title={'Editar · '+p.name} secondary disabled={runner.busy} onPress={()=>edit(p)}/>
    </View>)}
    {!form&&!data.products.length&&<Text style={ui.notice}>Crea productos o servicios para empezar a cotizar.</Text>}
  </View>;
}
const movementName=(kind:Movement['kind'])=>kind==='receipt'?'Entrada':kind==='consume'?'Consumo':'Devolución';
function InventoryPanel({data,tickets,admin,runner}:{data:CommercialData;tickets:Ticket[];admin:boolean;runner:Runner}){
  const [productId,setProductId]=useState(''),[quantity,setQuantity]=useState(''),[cost,setCost]=useState(''),[note,setNote]=useState('');
  const [returnId,setReturnId]=useState(''),[returnReason,setReturnReason]=useState(''),[search,setSearch]=useState('');
  const [releasing,setReleasing]=useState('');
  return <View style={{gap:14}}>
    {admin&&<View style={ui.card}><Text style={heading}>Entrada de almacén</Text><Text style={muted}>Registra la cantidad adquirida y su costo unitario neto. Se actualizará el costo promedio.</Text>
      <CatalogSelect label="Material" value={productId} options={materialOptions(data.products)} onChange={setProductId} disabled={runner.busy}/>
      <Input label="Cantidad de entrada" value={quantity} onChange={setQuantity} disabled={runner.busy}/>
      <Input label="Costo unitario de compra (MXN, sin IVA)" value={cost} onChange={setCost} disabled={runner.busy}/>
      <Input label="Referencia / observación de entrada" value={note} onChange={setNote} disabled={runner.busy}/>
      <Button title="Registrar entrada" disabled={runner.busy||!productId||!quantity||!cost} onPress={()=>void runner.run('receiveStock',()=>({productId,quantityMilli:milli(quantity),unitCostCents:cents(cost,'Costo unitario'),note}),()=>{setQuantity('');setCost('');setNote('');},'Entrada registrada y existencias actualizadas.')}/>
    </View>}
    <View style={ui.card}><Text style={heading}>Existencias de almacén</Text><Input label="Buscar material" value={search} onChange={setSearch}/>{data.products.filter(p=>p.kind==='material'&&p.active&&(p.sku+' '+p.name).toLowerCase().includes(search.toLowerCase())).map(p=><View key={p.id} style={{borderBottomColor:'#dce5ed',borderBottomWidth:1,paddingBottom:10,gap:4}}><Text style={ui.label}>{p.name} · {p.sku}</Text><Text style={heading}>{qtyText(p.stockMilli)} {p.unit}</Text><Text>Disponible {qtyText(p.stockMilli-(p.reservedMilli??0))} · Reservado {qtyText(p.reservedMilli??0)} {p.unit}</Text>{admin&&<Text style={muted}>Costo promedio: {mxn(data.costs.find(c=>c.id===p.id)?.unitCostCents||0)}</Text>}</View>)}</View>
    {admin && <View style={ui.card}>
      <Text style={heading}>Surtido de cotizaciones</Text>
      {!data.supplies.length && <Text style={muted}>Sin tareas de surtido.</Text>}
      {data.quotes.filter(q=>q.status==='approved'&&q.lines.some(line=>line.kind==='material')&&!data.supplies.some(s=>s.id===q.id)).map(q=>
        <Button key={q.id} title={`Preparar surtido · ${q.title}`} disabled={runner.busy}
          onPress={()=>void runner.run('prepareSupply',()=>({quoteId:q.id}),()=>{},'Tarea de surtido preparada.')} />)}
      {data.supplies.map(s=><View key={s.id} style={{gap:8,borderBottomWidth:1,borderBottomColor:'#dce5ed',paddingBottom:10}}>
        <Text style={ui.label}>{s.title}</Text>
        <Text>{s.status==='pending'?'Por reservar':s.status==='released'?'Liberado':s.lines.every(l=>l.usedMilli===l.quantityMilli)?'Surtido completo':'Reservado'}</Text>
        {s.lines.map(l=><Text key={l.productId}>{l.name} · {qtyText(l.usedMilli)} de {qtyText(l.quantityMilli)} {l.unit} consumidos</Text>)}
        {s.status==='pending'&&<Button title={`Reservar material · ${s.title}`} disabled={runner.busy}
          onPress={()=>void runner.run('reserveSupply',()=>({quoteId:s.id}),()=>{},'Material reservado.')} />}
        {s.status==='reserved'&&s.lines.some(l=>l.usedMilli<l.quantityMilli)&&
          <Button title={releasing===s.id?'Confirmar liberación':'Liberar saldo de reserva'} secondary disabled={runner.busy}
            onPress={()=>releasing===s.id?void runner.run('releaseSupply',()=>({quoteId:s.id}),()=>setReleasing(''),'Saldo liberado.'):setReleasing(s.id)} />}
      </View>)}
    </View>}
    {admin&&<View style={ui.card}><Text style={heading}>Historial de movimientos</Text>{!data.movements.length&&<Text style={muted}>Todavía no hay movimientos registrados.</Text>}{[...data.movements].sort((a,b)=>(b.createdAt?.toDate().getTime()||0)-(a.createdAt?.toDate().getTime()||0)).map(m=>{
      const reversible=m.kind==='consume'&&!data.movements.some(r=>r.kind==='return'&&r.originId===m.id)&&tickets.some(t=>t.id===m.ticketId&&openTicket(t));
      return <View key={m.id} style={{borderBottomColor:'#dce5ed',borderBottomWidth:1,paddingBottom:12,gap:6}}><Text style={ui.label}>{movementName(m.kind)} · {m.productName}</Text><Text>{qtyText(m.quantityMilli)} {m.unit} · {mxn(m.amountCents)}</Text><Text style={muted}>{date(m.createdAt)}{m.ticketId?' · Ticket '+m.ticketId:''}</Text>{m.note&&<Text style={muted}>{m.note}</Text>}
        {reversible&&returnId!==m.id&&<Button title="Devolver consumo" secondary disabled={runner.busy} onPress={()=>{setReturnId(m.id);setReturnReason('');}}/>}{returnId===m.id&&<><Input label="Motivo de devolución completa" value={returnReason} onChange={setReturnReason}/><Button title="Confirmar devolución" disabled={runner.busy||!returnReason.trim()} onPress={()=>void runner.run('returnStock',()=>({movementId:m.id,note:returnReason}),()=>{setReturnId('');setReturnReason('');},'Devolución registrada.')}/><Button title="Cancelar devolución" secondary onPress={()=>setReturnId('')}/></>}
      </View>;
    })}</View>}
  </View>;
}
function UsageList({items}:{items:MaterialUsage[]}){
  return <View style={{gap:10}}>{!items.length&&<Text style={muted}>Sin materiales registrados.</Text>}{items.map(m=><View key={m.id} style={{borderBottomColor:'#dce5ed',borderBottomWidth:1,paddingBottom:10,gap:3}}><Text style={ui.label}>{m.productName} · {m.sku}</Text><Text>{m.kind==='return'?'Devolución':'Consumo'} · {qtyText(m.quantityMilli)} {m.unit}</Text><Text style={muted}>{date(m.createdAt)}</Text></View>)}</View>;
}
function MaterialsPanel({data,tickets,runner,initialTicket}:{data:CommercialData;tickets:Ticket[];runner:Runner;initialTicket:string}){
  const [ticketId,setTicketId]=useState(initialTicket),[productId,setProductId]=useState(''),[quantity,setQuantity]=useState(''),[note,setNote]=useState('');
  useEffect(()=>{if(initialTicket)setTicketId(initialTicket);},[initialTicket]);
  const ticket=tickets.find(t=>t.id===ticketId),{items,error}=useTicketMaterials(ticketId,Boolean(ticket));
  return <View style={ui.card}><Text style={heading}>Material utilizado en servicio</Text><Text style={muted}>El consumo baja las existencias y queda vinculado al ticket y al proyecto que tiene asignado.</Text>
    <CatalogSelect label="Ticket de servicio" value={ticketId} options={ticketOptions(tickets)} onChange={setTicketId} disabled={runner.busy}/>
    {ticket&&openTicket(ticket)?<><CatalogSelect label="Material a consumir" value={productId} options={materialOptions(data.products)} onChange={setProductId} disabled={runner.busy}/><Input label="Cantidad utilizada" value={quantity} onChange={setQuantity} disabled={runner.busy}/><Input label="Observación de consumo" value={note} onChange={setNote} disabled={runner.busy}/>
      <Button title="Registrar consumo" disabled={runner.busy||!productId||!quantity} onPress={()=>void runner.run('consumeStock',()=>({ticketId,productId,quantityMilli:milli(quantity),note}),()=>{setQuantity('');setNote('');},'Consumo registrado en almacén y expediente.')}/></>:ticket?<Text style={ui.notice}>El expediente no acepta nuevos movimientos. Puedes consultar su historial.</Text>:null}
    {error&&<Text style={ui.error}>{error}</Text>}{ticket&&<><Text style={heading}>Historial del ticket</Text><UsageList items={items}/><Button title="Abrir expediente" secondary onPress={()=>router.push({pathname:'/tickets/[id]',params:{id:ticketId}})}/></>}
  </View>;
}
type Scope={type:ScopeType;id:string};
function ScopeFields({value,onChange,tickets,projects,openOnly=false,disabled=false}:{value:Scope;onChange(v:Scope):void;tickets:Ticket[];projects:Project[];openOnly?:boolean;disabled?:boolean}){
  const options=value.type==='ticket'?ticketOptions(openOnly?tickets.filter(openTicket):tickets):projectOptions(openOnly?projects.filter(projectOpen):projects);
  return <View style={{gap:10}}><CatalogSelect label="Tipo de referencia" value={value.type} options={[{value:'ticket',label:'Ticket / servicio'},{value:'project',label:'Proyecto'}]} onChange={v=>onChange({type:v as ScopeType,id:''})} disabled={disabled}/>
    <CatalogSelect label={value.type==='ticket'?'Seleccionar ticket':'Seleccionar proyecto'} value={value.id} options={options} onChange={id=>onChange({...value,id})} disabled={disabled}/></View>;
}
type QuoteDraft={quoteId?:string;expectedRevision?:number;scope:Scope;title:string;notes:string;tax:string;lines:DraftLine[]};
function QuotesPanel({data,tickets,projects,admin,runner,initialScope,initialQuoteId}:{data:CommercialData;tickets:Ticket[];projects:Project[];admin:boolean;runner:Runner;initialScope:Scope|null;initialQuoteId:string}){
  const [selected,setSelected]=useState(initialQuoteId),[form,setForm]=useState<QuoteDraft|null>(null),[search,setSearch]=useState(''),[scopeFilter,setScopeFilter]=useState<Scope|null>(initialScope);
  const [confirmed,setConfirmed]=useState(false),[decisionNote,setDecisionNote]=useState(''),[cancelReason,setCancelReason]=useState(''),[cancelling,setCancelling]=useState(false);
  const [onlyPending,setOnlyPending]=useState(false);
  const serial=useRef(0);const newLine=()=>({key:'line-'+(++serial.current),productId:'',quantity:'1',price:''});
  const quote=data.quotes.find(q=>q.id===selected);
  useEffect(()=>{setScopeFilter(initialScope);setSelected(initialQuoteId);setForm(null);},[initialScope?.type,initialScope?.id,initialQuoteId]);
  useEffect(()=>{setConfirmed(false);setDecisionNote('');setCancelReason('');setCancelling(false);},[selected,quote?.revision]);
  function start(q?:Quote){setForm(q?{quoteId:q.id,expectedRevision:q.revision,scope:{type:q.scopeType,id:q.scopeId},title:q.title,notes:q.notes,tax:String(q.taxBps/100),lines:q.lines.map(r=>({key:'line-'+(++serial.current),productId:r.productId,quantity:String(r.quantityMilli/1000),price:(r.unitPriceCents/100).toFixed(2)}))}:{scope:scopeFilter||{type:'project',id:''},title:'',notes:'',tax:'16',lines:[newLine()]});}
  function changeLine(key:string,patch:Partial<DraftLine>){setForm(f=>f?{...f,lines:f.lines.map(r=>r.key===key?{...r,...patch}:r)}:null);}
  const displayed=data.quotes.filter(q=>(!scopeFilter||(q.scopeType===scopeFilter.type&&q.scopeId===scopeFilter.id))&&(!onlyPending||q.status==='sent')&&(q.id+' '+q.title+' '+q.clientLabel+' '+q.scopeName).toLowerCase().includes(search.toLowerCase())).sort((a,b)=>(b.createdAt?.toDate().getTime()||0)-(a.createdAt?.toDate().getTime()||0));
  let preview:ReturnType<typeof quotePreview>|null=null;if(form)try{preview=quotePreview(form.lines,form.tax);}catch{/* Show validation on save. */}
  if(form)return <View style={ui.card}><Text style={heading}>{form.quoteId?'Editar cotización':'Nueva cotización digital'}</Text>
    <ScopeFields value={form.scope} onChange={scope=>setForm(f=>f?{...f,scope}:null)} tickets={tickets} projects={projects} openOnly disabled={runner.busy||Boolean(form.quoteId)}/>
    <Input label="Título de cotización" value={form.title} onChange={title=>setForm(f=>f?{...f,title}:null)} disabled={runner.busy}/>
    <Text style={ui.label}>Partidas · máximo 50</Text>
    {form.lines.map((r,i)=><View key={r.key} style={{padding:14,borderWidth:1,borderColor:'#dce5ed',borderRadius:10,gap:10}}><Text style={ui.label}>Partida {i+1}</Text><CatalogSelect label={'Producto de partida '+(i+1)} value={r.productId} options={data.products.filter(p=>p.active).map(p=>({value:p.id,label:p.sku+' · '+p.name}))} disabled={runner.busy} onChange={productId=>changeLine(r.key,{productId,price:((data.products.find(p=>p.id===productId)?.priceCents||0)/100).toFixed(2)})}/>
      <Input label={'Cantidad partida '+(i+1)} value={r.quantity} onChange={quantity=>changeLine(r.key,{quantity})} disabled={runner.busy}/><Input label={'Precio unitario partida '+(i+1)+' (MXN)'} value={r.price} onChange={price=>changeLine(r.key,{price})} disabled={runner.busy}/>
      {preview&&<Text style={ui.dark}>Importe: {mxn(preview.amounts[i])}</Text>}{form.lines.length>1&&<Button title={'Quitar partida '+(i+1)} secondary disabled={runner.busy} onPress={()=>setForm(f=>f?{...f,lines:f.lines.filter(l=>l.key!==r.key)}:null)}/>}</View>)}
    <Button title="Agregar partida" secondary disabled={runner.busy||form.lines.length>=50} onPress={()=>setForm(f=>f?{...f,lines:[...f.lines,newLine()]}:null)}/>
    <Input label="IVA (%)" value={form.tax} onChange={tax=>setForm(f=>f?{...f,tax}:null)} disabled={runner.busy}/><Input label="Condiciones de cotización" value={form.notes} onChange={notes=>setForm(f=>f?{...f,notes}:null)} multiline disabled={runner.busy}/>
    {preview?<MoneySummary subtotal={preview.subtotalCents} tax={preview.taxCents} total={preview.totalCents}/>:<Text style={ui.notice}>Completa las partidas y el IVA para visualizar los importes.</Text>}
    <View style={ui.row}><Button title="Guardar borrador" disabled={runner.busy||!form.scope.id||!form.title.trim()} onPress={()=>void runner.run('saveQuote',()=>({...(form.quoteId?{quoteId:form.quoteId,expectedRevision:form.expectedRevision}:{}),scopeType:form.scope.type,scopeId:form.scope.id,title:form.title,notes:form.notes,taxBps:bps(form.tax),lines:form.lines.map(r=>({productId:r.productId,quantityMilli:milli(r.quantity),unitPriceCents:cents(r.price)}))}),result=>{setSelected(result.id);setForm(null);},'Borrador guardado con totales verificados.')}/><Button title="Cancelar edición" secondary disabled={runner.busy} onPress={()=>setForm(null)}/></View>
  </View>;
  if(quote)return <View style={ui.card}><View style={ui.row}><Button title="Volver a cotizaciones" secondary onPress={()=>setSelected('')}/>{admin&&quote.status==='draft'&&<Button title="Editar borrador" disabled={runner.busy} onPress={()=>start(quote)}/>}</View>
    <Tag label={quoteLabels[quote.status]}/><Text style={heading}>{quote.title}</Text><Text style={muted}>{quote.clientLabel} · {quote.scopeName}</Text><Text style={muted}>Folio: {quote.id}</Text>
    {quote.lines.map((r,i)=><View key={i} style={{paddingVertical:12,borderBottomWidth:1,borderBottomColor:'#dce5ed',gap:6}}><Text style={ui.label}>{r.sku} · {r.name}{r.brand?' · '+r.brand:''}</Text>{r.description&&<Text style={muted}>{r.description}</Text>}<Text>{qtyText(r.quantityMilli)} {r.unit} × {mxn(r.unitPriceCents)}</Text><Text style={ui.dark}>{mxn(r.amountCents)}</Text></View>)}
    <MoneySummary subtotal={quote.subtotalCents} tax={quote.taxCents} total={quote.totalCents}/><Text style={muted}>IVA: {quote.taxBps/100}%</Text>
    <Text style={ui.label}>Condiciones</Text><Text>{quote.notes||'Sin condiciones adicionales.'}</Text>
    {quote.decisionAt&&<Text style={ui.notice}>{quoteLabels[quote.status]} por {quote.decisionName||'Cliente'} · {date(quote.decisionAt)}{quote.decisionNote?' · '+quote.decisionNote:''}</Text>}{quote.cancelReason&&<Text style={ui.notice}>Motivo: {quote.cancelReason}</Text>}
    {admin&&quote.status==='draft'&&<Button title="Enviar al cliente" disabled={runner.busy} onPress={()=>void runner.run('sendQuote',()=>({quoteId:quote.id,expectedRevision:quote.revision}),undefined,'Cotización enviada. Ya no se puede modificar.')}/>}
    {admin&&['draft','sent'].includes(quote.status)&&<>{!cancelling?<Button title="Cancelar cotización" secondary disabled={runner.busy} onPress={()=>setCancelling(true)}/>:<><Input label="Motivo de cancelación de cotización" value={cancelReason} onChange={setCancelReason}/><Button title="Confirmar cancelación de cotización" disabled={runner.busy||!cancelReason.trim()} onPress={()=>void runner.run('cancelQuote',()=>({quoteId:quote.id,expectedRevision:quote.revision,reason:cancelReason}),()=>setCancelling(false),'Cotización cancelada.')}/></>}</>}
    {!admin&&quote.status==='sent'&&<View style={ui.card}><Text style={ui.label}>Decisión del cliente</Text><Text style={muted}>Revisa las partidas, condiciones e importe. Tu decisión queda asociada a tu cuenta verificada.</Text><Input label="Observación / motivo de rechazo" value={decisionNote} onChange={setDecisionNote} multiline disabled={runner.busy}/><View style={ui.row}><Switch accessibilityLabel="Confirmo que revisé la cotización" value={confirmed} onValueChange={setConfirmed} disabled={runner.busy}/><Text>Confirmo que revisé el importe vigente.</Text></View><View style={ui.row}><Button title="Aprobar cotización" disabled={runner.busy||!confirmed} onPress={()=>void runner.run('decideQuote',()=>({quoteId:quote.id,expectedRevision:quote.revision,expectedTotalCents:quote.totalCents,decision:'approved',confirm:confirmed,note:decisionNote}),()=>setConfirmed(false),'Cotización aprobada.')}/><Button title="Rechazar cotización" secondary disabled={runner.busy||!confirmed||!decisionNote.trim()} onPress={()=>void runner.run('decideQuote',()=>({quoteId:quote.id,expectedRevision:quote.revision,expectedTotalCents:quote.totalCents,decision:'rejected',confirm:confirmed,note:decisionNote}),()=>setConfirmed(false),'Cotización rechazada.')}/></View></View>}
    <QuotePdfButton quote={quote}/><Text style={muted}>Propuesta comercial en MXN. No es un CFDI ni una factura.</Text>
  </View>;
  return <View style={{gap:12}}><View style={ui.card}><Text style={heading}>{admin?'Cotizaciones digitales':'Mis cotizaciones'}</Text>{admin&&<Button title="Nueva cotización" disabled={runner.busy} onPress={()=>start()}/>}
    {scopeFilter&&<><Text style={muted}>Filtrando cotizaciones de la referencia seleccionada.</Text><Button title="Ver todas las cotizaciones" secondary onPress={()=>setScopeFilter(null)}/></>}
    <Input label="Buscar cotización" value={search} onChange={setSearch}/><Button title={onlyPending?'Ver todos los estados':'Solo pendientes de autorización'} secondary onPress={()=>setOnlyPending(v=>!v)}/></View>
    {!displayed.length&&<Text style={ui.notice}>No hay cotizaciones que mostrar.</Text>}{displayed.map(q=><View key={q.id} style={ui.card}><Tag label={quoteLabels[q.status]}/><Text style={heading}>{q.title}</Text><Text style={muted}>{q.clientLabel} · {q.scopeName}</Text><Text style={heading}>{mxn(q.totalCents)}</Text><Button title={'Ver cotización · '+q.title} secondary onPress={()=>setSelected(q.id)}/></View>)}</View>;
}
function BudgetPanel({data,tickets,projects,runner,initialScope}:{data:CommercialData;tickets:Ticket[];projects:Project[];runner:Runner;initialScope:Scope|null}){
  const [scope,setScope]=useState<Scope>(initialScope||{type:'project',id:''}),[expenseTicket,setExpenseTicket]=useState(''),[category,setCategory]=useState('labor'),[amount,setAmount]=useState(''),[note,setNote]=useState('');
  const [reverse,setReverse]=useState<Expense|null>(null),[reason,setReason]=useState('');
  useEffect(()=>{if(initialScope){setScope(initialScope);setExpenseTicket(initialScope.type==='ticket'?initialScope.id:'');}},[initialScope?.type,initialScope?.id]);
  const budget=budgetFor(data,scope.type,scope.id);
  const candidates=tickets.filter(t=>openTicket(t)&&(scope.type==='ticket'?t.id===scope.id:t.links?.projectId===scope.id));
  const selectedTicket=scope.type==='ticket'&&candidates.some(t=>t.id===scope.id)?scope.id:expenseTicket;
  return <View style={{gap:14}}><View style={ui.card}><Text style={heading}>Presupuesto y costo real</Text><Text style={muted}>Comparación neta, antes de IVA. El presupuesto es la cotización aprobada de esta referencia; los costos son materiales consumidos y gastos reales registrados.</Text><ScopeFields value={scope} onChange={s=>{setScope(s);setExpenseTicket('');}} tickets={tickets} projects={projects} disabled={runner.busy}/></View>
    {scope.id&&<><View style={ui.card}><Text style={ui.label}>Presupuesto aprobado (sin IVA)</Text><Text style={heading}>{budget.approved?mxn(budget.approved.subtotalCents):'Sin presupuesto aprobado'}</Text><View style={ui.row}><View style={{flexGrow:1,flexBasis:'44%'}}><Text style={muted}>Materiales netos</Text><Text style={heading}>{mxn(budget.materialsCents)}</Text></View><View style={{flexGrow:1,flexBasis:'44%'}}><Text style={muted}>Gastos adicionales</Text><Text style={heading}>{mxn(budget.expenseCents)}</Text></View></View><Text style={ui.label}>Costo real total registrado</Text><Text style={heading}>{mxn(budget.actualCents)}</Text>{budget.balanceCents!==null&&<Text style={[ui.notice,{color:budget.balanceCents<0?'#922c2c':'#176347'}]}>Diferencia neta presupuesto − costo: {mxn(budget.balanceCents)}</Text>}<Text style={muted}>No es utilidad contable. Las cotizaciones de tickets no se suman al presupuesto del proyecto para evitar duplicidades.</Text></View>
      <View style={ui.card}><Text style={heading}>Registrar gasto real</Text>{candidates.length?<><CatalogSelect label="Ticket para gasto" value={selectedTicket} options={ticketOptions(candidates)} disabled={runner.busy||scope.type==='ticket'} onChange={setExpenseTicket}/><CatalogSelect label="Categoría de gasto" value={category} options={Object.entries(expenseLabels).map(([value,label])=>({value,label}))} onChange={setCategory} disabled={runner.busy}/><Input label="Costo real (MXN, sin IVA)" value={amount} onChange={setAmount} disabled={runner.busy}/><Input label="Descripción del gasto" value={note} onChange={setNote} disabled={runner.busy}/>
        <Button title="Registrar gasto real" disabled={runner.busy||!selectedTicket||!amount||!note.trim()} onPress={()=>void runner.run('recordExpense',()=>({ticketId:selectedTicket,category,amountCents:cents(amount,'Costo real',1),note}),()=>{setAmount('');setNote('');},'Gasto real registrado.')}/></>:<Text style={muted}>No hay tickets abiertos para registrar gastos.</Text>}</View>
      <View style={ui.card}><Text style={heading}>Materiales y gastos</Text>{budget.movements.map(m=><Text key={m.id} style={muted}>{movementName(m.kind)} · {m.productName} · {qtyText(m.quantityMilli)} {m.unit} · {mxn(m.amountCents)}</Text>)}{budget.expenses.map(e=>{
        const canReverse=e.kind==='expense'&&!data.expenses.some(r=>r.kind==='reversal'&&r.originId===e.id)&&tickets.some(t=>t.id===e.ticketId&&openTicket(t));
        return <View key={e.id} style={{borderBottomWidth:1,borderBottomColor:'#dce5ed',paddingBottom:10,gap:6}}><Text style={ui.label}>{expenseLabels[e.category]} · {mxn(e.amountCents)}</Text><Text style={muted}>{e.note} · {date(e.createdAt)}</Text>
          {canReverse&&reverse?.id!==e.id&&<Button title="Revertir gasto" secondary onPress={()=>{setReverse(e);setReason('');}}/>}{reverse?.id===e.id&&<><Input label="Motivo de reversión" value={reason} onChange={setReason}/><Button title="Confirmar reversión" disabled={runner.busy||!reason.trim()} onPress={()=>void runner.run('reverseExpense',()=>({expenseId:e.id,note:reason}),()=>setReverse(null),'Reversión registrada.')}/><Button title="Cancelar reversión" secondary onPress={()=>setReverse(null)}/></>}
        </View>;
      })}{!budget.movements.length&&!budget.expenses.length&&<Text style={muted}>Sin costos registrados.</Text>}</View>
    </>}
  </View>;
}
export function CommercialPanel(){
  const {membership,companyNames}=useSession();
  const params=useLocalSearchParams<{tab?:Tab;ticketId?:string;scopeType?:ScopeType;scopeId?:string;quoteId?:string}>();
  const admin=membership?.role==='admin',tech=membership?.role==='technician';
  const allowed:Tab[]=admin?['products','inventory','quotes','materials','budget']:tech?['inventory','materials']:['quotes'];
  const [tab,setTab]=useState<Tab>(allowed.includes(params.tab as Tab)?params.tab as Tab:admin?'products':tech?'materials':'quotes');
  useEffect(()=>{if(params.tab&&allowed.includes(params.tab))setTab(params.tab);},[params.tab,membership?.role]);
  const {data,error}=useCommercial(),{catalog,error:catalogError}=useCatalog(),{items:tickets,error:ticketError}=useOperations();
  const runner=useRunner(),width=useWindowDimensions().width;
  const initialScope:Scope|null=params.scopeId&&['ticket','project'].includes(params.scopeType||'')?{type:params.scopeType as ScopeType,id:params.scopeId}:null;
  return <View style={{gap:14}}>
    <View style={[ui.card,{backgroundColor:'#17394f',borderColor:'#17394f'}]}><Text style={{color:'#a8d3e6',fontSize:13,fontWeight:'600'}}>ALIANZA · GESTIÓN COMERCIAL</Text><Text style={{color:'#fff',fontSize:22,fontWeight:'700'}}>{admin?'Cotiza, controla existencias y mide costos':tech?'Materiales de tus servicios':'Revisa tus propuestas comerciales'}</Text><Text style={{color:'#dceaf1'}}>{membership?companyNames[membership.tenantId]||membership.tenantId:''} · Importes en MXN</Text></View>
    <View style={ui.row}>{allowed.map(t=><View key={t} style={{flexGrow:1,flexBasis:width<650?'44%':'18%'}}><Button title={tabLabels[t]} secondary={tab!==t} disabled={runner.busy} onPress={()=>{setTab(t);runner.clear();}}/></View>)}</View>
    {(runner.error||error||catalogError||ticketError)&&<Text style={ui.error}>{runner.error||error||catalogError||ticketError}</Text>}{runner.message&&<Text style={ui.notice}>{runner.message}</Text>}
    {tab==='products'&&admin?<ProductPanel data={data} runner={runner}/>:tab==='inventory'&&(admin||tech)?<InventoryPanel data={data} tickets={tickets} admin={admin} runner={runner}/>:tab==='materials'&&(admin||tech)?<MaterialsPanel data={data} tickets={tickets} runner={runner} initialTicket={params.ticketId||''}/>:tab==='budget'&&admin?<BudgetPanel data={data} tickets={tickets} projects={catalog.projects} runner={runner} initialScope={initialScope}/>:tab==='quotes'&&!tech?<QuotesPanel data={data} tickets={tickets} projects={catalog.projects} admin={admin} runner={runner} initialScope={initialScope} initialQuoteId={typeof params.quoteId==='string'?params.quoteId:''}/>:<Text style={ui.notice}>Selecciona un módulo autorizado.</Text>}
  </View>;
}
export function TicketCommercialCard({ticket}:{ticket:Ticket}){
  const {membership}=useSession(),{items,error}=useTicketMaterials(ticket.id);
  const staff=membership?.role==='admin'||membership?.role==='technician';
  return <View style={ui.card}><Text style={heading}>Materiales y gestión comercial</Text><UsageList items={items}/>{error&&<Text style={ui.error}>{error}</Text>}
    {staff&&<Button title="Consultar / registrar materiales" secondary onPress={()=>router.push({pathname:'/commercial',params:{tab:'materials',ticketId:ticket.id}})}/>}
    {membership?.role!=='technician'&&<Button title="Cotizaciones del ticket" secondary onPress={()=>router.push({pathname:'/commercial',params:{tab:'quotes',scopeType:'ticket',scopeId:ticket.id}})}/>}
    {membership?.role==='admin'&&<Button title="Presupuesto y costos del ticket" secondary onPress={()=>router.push({pathname:'/commercial',params:{tab:'budget',scopeType:'ticket',scopeId:ticket.id}})}/>}
  </View>;
}
