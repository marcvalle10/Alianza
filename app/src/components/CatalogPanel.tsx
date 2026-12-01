import { useEffect, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Input, ui } from './ui';
import { CatalogSelect } from './CatalogLinks';
import { catalogKinds, catalogLabels, completion, isoDay, projectOpen, projectStatuses, type Catalog, type CatalogKind, type CatalogRecord, type ClientProfile, type Site, type Asset, type Project } from '../domain/catalog';
import type { Ticket } from '../domain/tickets';
import { blankDraft, saveCatalog, type CatalogDraft } from '../services/catalog';
import { useCatalog } from '../services/use-catalog';
import { useSession } from '../services/session';
import { watchCompanyUsers, type CompanyUser } from '../services/users';
import { friendlyError } from '../services/firebase';
import { useOperations } from './Operations';

const singular:Record<CatalogKind,string>={clients:'cliente',sites:'sucursal',assets:'equipo',projects:'proyecto'};
const titleText={color:'#17394f',fontSize:19,fontWeight:'700' as const};
const badge=(value:string)=><Text style={{color:'#1d5f7f',fontSize:12,fontWeight:'700',backgroundColor:'#e1eff6',paddingHorizontal:10,paddingVertical:6,borderRadius:8,alignSelf:'flex-start'}}>{value}</Text>;
function viewTicket(t:Ticket) {router.push({pathname:'/tickets/[id]',params:{id:t.id}});}
function relatedTickets(kind:CatalogKind,id:string,tickets:Ticket[],owner?:string) {
  return tickets.filter(t=>kind==='clients'?t.clientUid===owner:kind==='sites'?t.links?.siteId===id:kind==='assets'?t.links?.assetId===id:t.links?.projectId===id);
}
function fromRecord(kind:CatalogKind,row:CatalogRecord):CatalogDraft {
  const d={...blankDraft(),clientUid:row.clientUid,name:row.name};
  if(kind==='clients'){const c=row as ClientProfile;return {...d,contact:c.contact,email:c.email,phone:c.phone,active:c.active};}
  if(kind==='sites'){const s=row as Site;return {...d,address:s.address,department:s.department,contact:s.contact,active:s.active};}
  if(kind==='assets'){const a=row as Asset;return {...d,siteId:a.siteId,brand:a.brand,model:a.model,serial:a.serial,location:a.location,notes:a.notes,active:a.active};}
  const p=row as Project;return {...d,siteId:p.siteId,description:p.description,leadUid:p.leadUid||'',status:p.status,start:isoDay(p.startAt),due:isoDay(p.dueAt)};
}
function labelFor(catalog:Catalog,kind:CatalogKind,id:string) {return catalog[kind].find(r=>r.id===id)?.name || 'Registro vinculado';}
function Related({tickets,kind}:{tickets:Ticket[];kind:CatalogKind}) {
  return <View style={{gap:10}}><Text style={ui.label}>{kind==='projects'?'Órdenes de trabajo / tickets':'Historial de servicios'}</Text>{!tickets.length && <Text style={ui.subtitle}>Todavía no hay expedientes vinculados.</Text>}
    {tickets.map(t=><View key={t.id} style={{borderBottomColor:'#dce5ed',borderBottomWidth:1,paddingBottom:10,gap:6}}><Text style={ui.label}>{t.request.equipment} · {t.status}</Text><Text style={ui.subtitle} numberOfLines={2}>{t.request.description}</Text><Button title="Abrir ticket" secondary onPress={()=>viewTicket(t)}/></View>)}
  </View>;
}
export function CatalogPanel() {
  const {user,membership,companyNames}=useSession();
  const params=useLocalSearchParams<{kind?:string;recordId?:string}>();
  const admin=membership?.role==='admin', technician=membership?.role==='technician';
  const allowed=technician?['projects'] as CatalogKind[]:[...catalogKinds];
  const [kind,setKind]=useState<CatalogKind>(technician?'projects':'clients');
  const [selected,setSelected]=useState(''),[search,setSearch]=useState(''),[filterClient,setFilterClient]=useState(''),[filterSite,setFilterSite]=useState('');
  const [showArchived,setShowArchived]=useState(false),[form,setForm]=useState<{id?:string;version?:number|null;draft:CatalogDraft}|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [people,setPeople]=useState<CompanyUser[]>([]);
  const {catalog,error:catalogError}=useCatalog();
  const {items:tickets,error:ticketError,loading}=useOperations();
  const {width}=useWindowDimensions();
  useEffect(()=>{
    if(allowed.includes(params.kind as CatalogKind)){setKind(params.kind as CatalogKind);setSelected(typeof params.recordId==='string'?params.recordId:'');setForm(null);}
  },[params.kind,params.recordId,technician]);
  useEffect(()=>{
    if(admin&&membership)return watchCompanyUsers(membership.tenantId,setPeople,e=>setError(friendlyError(e)),true);
  },[admin,membership?.tenantId]);
  const rows=catalog[kind] as CatalogRecord[];
  const record=rows.find(r=>r.id===selected);
  const visible=rows.filter(r=>(showArchived||('status' in r?projectOpen(r):r.active))&&(!filterClient||r.clientUid===filterClient)&&(!filterSite||('siteId'in r&&r.siteId===filterSite))&&`${r.name} ${'serial'in r?r.serial:''} ${'description'in r?r.description:''} ${'address'in r?r.address:''}`.toLowerCase().includes(search.toLowerCase()));
  function reset(next:CatalogKind){setKind(next);setSelected('');setForm(null);setSearch('');setFilterClient('');setFilterSite('');setMessage('');setError('');}
  function start(row?:CatalogRecord){setError('');setMessage('');setForm(row?{id:row.id,version:row.updatedAt?.toDate().getTime()??null,draft:fromRecord(kind,row)}:{draft:{...blankDraft(),clientUid:filterClient,siteId:filterSite}});}
  const set=(key:keyof CatalogDraft,value:string|boolean)=>setForm(f=>f?{...f,draft:{...f.draft,[key]:value}}:f);
  async function submit(){
    if(!membership||!form||busy||!admin)return;
    setBusy(true);setError('');
    try{const id=await saveCatalog(membership,kind,form.draft,form.id,form.version);setSelected(id);setForm(null);setMessage('Registro guardado correctamente.');}
    catch(e){setError(friendlyError(e));}finally{setBusy(false);}
  }
  async function toggleActive(row:CatalogRecord){
    if(!membership||busy||!admin||!('active'in row))return;
    setBusy(true);setError('');setMessage('');
    try{await saveCatalog(membership,kind,{...fromRecord(kind,row),active:!row.active},row.id,row.updatedAt?.toDate().getTime()??null);setMessage(row.active?'Registro archivado. Se conserva su historial.':'Registro reactivado.');}
    catch(e){setError(friendlyError(e));}finally{setBusy(false);}
  }
  const draft=form?.draft;
  const customerOptions=kind==='clients'?people.filter(p=>p.role==='client'&&p.active&&(!catalog.clients.some(c=>c.id===p.uid)||draft?.clientUid===p.uid)).map(p=>({value:p.uid,label:p.name||p.uid})):
    catalog.clients.filter(c=>c.active||draft?.clientUid===c.id).map(c=>({value:c.id,label:c.name+(c.active?'':' (archivado)')}));
  const clientChoices=draft?.clientUid&&!customerOptions.some(c=>c.value===draft.clientUid)?[...customerOptions,{value:draft.clientUid,label:'Cuenta vinculada'}]:customerOptions;
  const siteChoices=catalog.sites.filter(s=>s.clientUid===draft?.clientUid&&(s.active||draft?.siteId===s.id)).map(s=>({value:s.id,label:s.name+(s.active?'':' (archivada)')}));
  function input(key:keyof CatalogDraft,label:string,multiline=false){return <Input key={key} label={label} value={String(draft?.[key]??'')} onChange={v=>set(key,v)} disabled={busy} multiline={multiline} email={key==='email'}/>;}
  return <View style={{gap:16}}>
    <View style={[ui.card,{backgroundColor:'#17394f',borderColor:'#17394f'}]}><Text style={{color:'#a8d3e6',fontSize:13,fontWeight:'600'}}>OPERACIÓN EMPRESARIAL · 1.2</Text><Text style={{color:'#fff',fontSize:22,fontWeight:'700'}}>{technician?'Proyectos a tu cargo':'Organiza clientes, equipos y órdenes de trabajo'}</Text><Text style={{color:'#dceaf1',lineHeight:21}}>{membership?companyNames[membership.tenantId]||membership.tenantId:''} · {technician?'Consulta los proyectos que diriges y tus tickets asignados.':'Clientes, ubicaciones, equipos e historial dentro de tu empresa.'}</Text></View>
    <View style={ui.row}>{allowed.map(k=><View key={k} style={{flexGrow:1,flexBasis:width<600?'44%':'18%'}}><Button title={catalogLabels[k]+' · '+catalog[k].length} secondary={kind!==k} disabled={busy} onPress={()=>reset(k)}/></View>)}</View>
    {(catalogError||ticketError||error)&&<Text style={ui.error}>{error||catalogError||ticketError}</Text>}{message&&<Text style={ui.notice}>{message}</Text>}
    {draft && form ? <View style={ui.card}>
      <Text style={titleText}>{form.id?'Editar':kind==='sites'?'Nueva':'Nuevo'} {singular[kind]}</Text><Text style={ui.subtitle}>Usa únicamente información pertinente y ficticia en este entorno.</Text>
      <CatalogSelect label="Cuenta cliente" value={draft.clientUid} options={clientChoices} disabled={busy||Boolean(form.id)} onChange={uid=>setForm(f=>f?{...f,draft:{...f.draft,clientUid:uid,siteId:''}}:f)}/>
      {kind!=='clients'&&!clientChoices.length&&<Text style={ui.notice}>Primero crea una ficha de cliente activa.</Text>}
      {(kind==='assets'||kind==='projects')&&<CatalogSelect label="Sucursal" value={draft.siteId} options={siteChoices} disabled={busy||Boolean(form.id)||!draft.clientUid} onChange={v=>set('siteId',v)}/>}
      {input('name',kind==='projects'?'Nombre del proyecto':kind==='clients'?'Nombre del cliente':kind==='sites'?'Nombre de la sucursal':'Nombre del equipo')}
      {kind==='clients'&&<>{input('contact','Contacto responsable')}{input('email','Correo de contacto')}{input('phone','Teléfono de contacto')}</>}
      {kind==='sites'&&<>{input('address','Domicilio de sucursal',true)}{input('department','Área / departamento')}{input('contact','Contacto en sitio')}</>}
      {kind==='assets'&&<>{input('brand','Marca')}{input('model','Modelo')}{input('serial','Número de serie / inventario')}{input('location','Ubicación del equipo')}{input('notes','Notas del equipo',true)}</>}
      {kind==='projects'&&<>{input('description','Alcance del proyecto',true)}<CatalogSelect label="Técnico líder" value={draft.leadUid} options={[{value:'',label:'Sin líder'},...people.filter(p=>p.role==='technician'&&p.active).map(p=>({value:p.uid,label:p.name||p.uid}))]} disabled={busy} onChange={v=>set('leadUid',v)}/>
        <CatalogSelect label="Estado del proyecto" value={draft.status} options={projectStatuses.filter(s=>form.id||!['Finalizado','Cancelado'].includes(s)).map(s=>({value:s,label:s}))} disabled={busy} onChange={v=>set('status',v)}/>
        {input('start','Fecha de inicio (AAAA-MM-DD)')}{input('due','Fecha objetivo (AAAA-MM-DD)')}
        {form.id&&['Finalizado','Cancelado'].includes(draft.status)&&<Text style={ui.notice}>El estado del proyecto es administrativo. Los tickets conservan sus propios estados, cierres y conformidades.</Text>}
      </>}
      <View style={ui.row}><Button title={busy?'Guardando…':'Guardar registro'} disabled={busy||!draft.clientUid||!draft.name.trim()||((kind==='assets'||kind==='projects')&&!draft.siteId)} onPress={()=>void submit()}/><Button title="Cancelar edición" disabled={busy} secondary onPress={()=>setForm(null)}/></View>
    </View>:record?<View style={ui.card}>
      <View style={ui.row}><Button title={'Volver a '+catalogLabels[kind].toLowerCase()} secondary onPress={()=>setSelected('')}/>{admin&&<Button title={'Editar '+singular[kind]} disabled={busy} onPress={()=>start(record)}/>}</View>
      <Text style={[titleText,{fontSize:23}]}>{record.name}</Text>{badge('status'in record?record.status:record.active?'Activo':'Archivado')}
      {kind!=='clients'&&!technician&&<Text style={ui.subtitle}>Cliente: {labelFor(catalog,'clients',record.clientUid)}</Text>}
      {kind==='clients'&&<><Text>{(record as ClientProfile).contact||'Sin contacto registrado'}</Text><Text style={ui.subtitle}>{[(record as ClientProfile).email,(record as ClientProfile).phone].filter(Boolean).join(' · ')||'Sin datos de contacto'}</Text><Text style={ui.label}>{catalog.sites.filter(s=>s.clientUid===record.clientUid).length} sucursales · {catalog.assets.filter(a=>a.clientUid===record.clientUid).length} equipos · {catalog.projects.filter(p=>p.clientUid===record.clientUid).length} proyectos</Text></>}
      {kind==='sites'&&<><Text>{(record as Site).address}</Text><Text style={ui.subtitle}>{[(record as Site).department,(record as Site).contact].filter(Boolean).join(' · ')}</Text><Text>{catalog.assets.filter(a=>a.siteId===record.id).length} equipos registrados</Text></>}
      {kind==='assets'&&<><Text style={ui.subtitle}>Sucursal: {labelFor(catalog,'sites',(record as Asset).siteId)}</Text><Text>{[(record as Asset).brand,(record as Asset).model].filter(Boolean).join(' · ')||'Sin marca / modelo'}</Text><Text>Serie: {(record as Asset).serial||'Sin registrar'}</Text><Text>Ubicación: {(record as Asset).location||'Sin registrar'}</Text><Text style={ui.subtitle}>{(record as Asset).notes}</Text></>}
      {kind==='projects'&&(()=>{const p=record as Project;const related=relatedTickets(kind,p.id,tickets,p.clientUid);const progress=completion(related);const leader=people.find(u=>u.uid===p.leadUid)?.name;return <>
        <Text>{p.description}</Text>{!technician&&<Text style={ui.subtitle}>Sucursal: {labelFor(catalog,'sites',p.siteId)}</Text>}
        <Text style={ui.subtitle}>Inicio: {isoDay(p.startAt)||'Sin fecha'} · Objetivo: {isoDay(p.dueAt)||'Sin fecha'}</Text>
        {admin&&<Text style={ui.subtitle}>Líder: {leader||(p.leadUid?'Asignado':'Sin asignar')}</Text>}
        <Text style={ui.label}>{technician?'Avance de tus tickets visibles':'Avance de tickets vinculados'} · {loading?'…':progress.percent+'%'}</Text>
        <View style={{height:10,borderRadius:5,backgroundColor:'#dce5ed',overflow:'hidden'}}><View style={{width:`${progress.percent}%`,height:10,backgroundColor:'#2587ad'}}/></View>
        {!technician&&<Button title="Cotizaciones del proyecto" secondary onPress={()=>router.push({pathname:'/commercial',params:{tab:'quotes',scopeType:'project',scopeId:p.id}})}/>}
        {admin&&<Button title="Presupuesto y costos del proyecto" secondary onPress={()=>router.push({pathname:'/commercial',params:{tab:'budget',scopeType:'project',scopeId:p.id}})}/>}
        <Text style={ui.subtitle}>{progress.closed} concluidos de {progress.total} tickets no cancelados.</Text>
        {!technician&&projectOpen(p)&&catalog.clients.some(c=>c.id===p.clientUid&&c.active)&&catalog.sites.some(s=>s.id===p.siteId&&s.active)&&<Button title="Nuevo reporte para este proyecto" onPress={()=>router.push({pathname:'/tickets/new',params:{clientUid:p.clientUid,siteId:p.siteId,projectId:p.id}})}/>}
      </>;})()}
      {admin&&'active'in record&&<Button title={record.active?'Archivar registro':'Reactivar registro'} secondary disabled={busy} onPress={()=>void toggleActive(record)}/>}
      {!technician&&kind!=='projects'&&'active'in record&&record.active&&catalog.clients.some(c=>c.id===record.clientUid&&c.active)&&(kind!=='assets'||catalog.sites.some(s=>s.id===(record as Asset).siteId&&s.active))&&
        <Button title="Nuevo reporte desde este registro" onPress={()=>router.push({pathname:'/tickets/new',params:{clientUid:record.clientUid,...(kind==='sites'?{siteId:record.id}:kind==='assets'?{siteId:(record as Asset).siteId,assetId:record.id}:{})}})}/>}
      <Related kind={kind} tickets={relatedTickets(kind,record.id,tickets,record.clientUid)}/>
    </View>:<>
      <View style={ui.card}><View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:10,alignItems:'center'}}><Text style={titleText}>{catalogLabels[kind]}</Text>{admin&&<Button title={(kind==='sites'?'Nueva ':'Nuevo ')+singular[kind]} onPress={()=>start()}/>}</View>
        <View style={{flexDirection:width>=900?'row':'column',gap:12,alignItems:width>=900?'flex-start':'stretch'}}>
          <View style={{flex:width>=900?1:undefined,minWidth:0}}><Input label={'Buscar '+catalogLabels[kind].toLowerCase()} value={search} onChange={setSearch}/></View>
          {!technician&&kind!=='clients'&&<View style={{flex:width>=900?1:undefined,minWidth:0}}><CatalogSelect label="Filtrar cliente" value={filterClient} options={[{value:'',label:'Todos los clientes'},...catalog.clients.map(c=>({value:c.id,label:c.name}))]} onChange={v=>{setFilterClient(v);setFilterSite('');}}/></View>}
          {!technician&&(kind==='assets'||kind==='projects')&&<View style={{flex:width>=900?1:undefined,minWidth:0}}><CatalogSelect label="Filtrar sucursal" value={filterSite} options={[{value:'',label:'Todas las sucursales'},...catalog.sites.filter(s=>!filterClient||s.clientUid===filterClient).map(s=>({value:s.id,label:s.name}))]} onChange={setFilterSite}/></View>}
        </View>
        <View style={ui.row}><Button title="Activos / abiertos" secondary={showArchived} onPress={()=>setShowArchived(false)}/><Button title="Todos, incluidos históricos" secondary={!showArchived} onPress={()=>setShowArchived(true)}/></View>
      </View>
      {!visible.length&&<View style={ui.card}><Text style={ui.label}>Sin registros que mostrar</Text><Text style={ui.subtitle}>{admin?'Agrega un registro desde el botón Nuevo.':'El personal de Alianza gestionará las altas que correspondan.'}</Text></View>}
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>{visible.map(r=><View key={r.id} style={[ui.card,{flexGrow:1,flexBasis:width<650?'100%':'43%'}]}>
        {badge('status'in r?r.status:r.active?'Activo':'Archivado')}<Text style={titleText}>{r.name}</Text><Text style={ui.subtitle}>{kind==='projects'?(r as Project).description:kind==='sites'?(r as Site).address:kind==='assets'?[(r as Asset).brand,(r as Asset).model,(r as Asset).serial].filter(Boolean).join(' · '):(r as ClientProfile).contact||'Ficha de cliente'}</Text>
        <Text style={ui.subtitle}>{relatedTickets(kind,r.id,tickets,r.clientUid).length} servicios vinculados</Text>{kind==='projects'&&<Text style={ui.label}>Avance visible: {completion(relatedTickets(kind,r.id,tickets,r.clientUid)).percent}% · Objetivo: {isoDay((r as Project).dueAt)||'Sin fecha'}</Text>}<Button title={'Ver '+singular[kind]+' · '+r.name} secondary onPress={()=>setSelected(r.id)}/>
      </View>)}</View>
    </>}
    {!user&&<Text style={ui.notice}>Inicia sesión para consultar tu empresa.</Text>}
  </View>;
}
