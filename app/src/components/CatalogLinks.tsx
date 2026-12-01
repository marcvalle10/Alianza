import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Input, ui } from './ui';
import { emptyLinks, hasLinks, recordsFor, catalogRequestDefaults, type Catalog, type CatalogLinks } from '../domain/catalog';
import { clientOwner, type Ticket, type TicketRequest } from '../domain/tickets';
import { useCatalog } from '../services/use-catalog';
import { useTicketCommercialLock } from '../services/commercial';
import { updateTicketLinks } from '../services/tickets';
import { useSession } from '../services/session';
import { friendlyError } from '../services/firebase';

export type Option = {value:string; label:string};
export function CatalogSelect({label,value,options,onChange,disabled=false,placeholder='Seleccionar'}:{label:string;value:string;options:Option[];onChange(value:string):void;disabled?:boolean;placeholder?:string}) {
  const [open,setOpen] = useState(false), [search,setSearch] = useState('');
  const chosen=options.find(o=>o.value===value)?.label || (value ? 'Registro no disponible' : placeholder);
  const visible=options.filter(o=>o.label.toLowerCase().includes(search.toLowerCase()));
  return <View style={{gap:6}}>
    <Text style={ui.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label+': '+chosen} accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={()=>{setSearch('');setOpen(o=>!o);}} style={[ui.input,{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},disabled && ui.disabled]}>
      <Text style={{color:'#17394f',flex:1}}>{chosen}</Text><Text style={ui.dark}>{open?'▴':'▾'}</Text>
    </Pressable>
    {open && !disabled && <View style={{gap:6,padding:8,borderWidth:1,borderColor:'#dce5ed',borderRadius:8}}>
      {options.length > 6 && <Input label={'Buscar '+label.toLowerCase()} value={search} onChange={setSearch}/>}
      {visible.map(o=><Button key={o.value||'empty'} title={o.label} secondary={o.value!==value} onPress={()=>{onChange(o.value);setOpen(false);}} />)}
      {!visible.length && <Text style={ui.subtitle}>No hay registros disponibles.</Text>}
    </View>}
  </View>;
}
const options=(rows:{id:string;name:string}[]):Option[]=>[{value:'',label:'Sin vínculo'},...rows.map(r=>({value:r.id,label:r.name}))];

export function LinkFields({catalog, owner, value, onChange, disabled=false, onApply}:{
  catalog:Catalog;owner:string;value:CatalogLinks;onChange(value:CatalogLinks):void;disabled?:boolean;onApply?(defaults:Partial<TicketRequest>):void;
}) {
  const available=recordsFor(catalog,owner);
  const active=Boolean(available.client?.active);
  const sites=active?available.sites:[];
  const siteActive=sites.some(s=>s.id===value.siteId);
  const assets=siteActive?available.assets.filter(a=>a.siteId===value.siteId):[];
  const projects=siteActive?available.projects.filter(p=>p.siteId===value.siteId):[];
  return <View style={{gap:12}}>
    {!active && <Text style={ui.subtitle}>La cuenta aún no tiene una ficha de cliente activa. Puedes registrar un reporte sin vínculo o solicitar su alta en el catálogo.</Text>}
    <CatalogSelect label="Sucursal vinculada" value={value.siteId || ''} options={options(sites)} disabled={disabled} onChange={siteId=>onChange({siteId:siteId||null,assetId:null,projectId:null})}/>
    <CatalogSelect label="Equipo vinculado" value={value.assetId || ''} options={options(assets)} disabled={disabled || !siteActive} onChange={assetId=>onChange({...value,assetId:assetId||null})}/>
    <CatalogSelect label="Proyecto vinculado" value={value.projectId || ''} options={options(projects)} disabled={disabled || !siteActive} onChange={projectId=>onChange({...value,projectId:projectId||null})}/>
    {onApply && active && <Button title="Completar campos vacíos desde catálogo" secondary disabled={disabled} onPress={()=>onApply(catalogRequestDefaults(catalog,owner,value))}/>}
    {hasLinks(value) && <Button title="Quitar todos los vínculos" secondary disabled={disabled} onPress={()=>onChange(emptyLinks())}/>}
  </View>;
}
export function NewTicketLinks({owner,value,onChange,disabled,onApply}:{
  owner:string;value:CatalogLinks;onChange(value:CatalogLinks):void;disabled?:boolean;onApply(defaults:Partial<TicketRequest>):void;
}) {
  const {catalog,error}=useCatalog(owner,Boolean(owner));
  if (!owner) return <View style={ui.card}><Text style={ui.label}>Vincular al catálogo (opcional)</Text><Text style={ui.subtitle}>Selecciona primero la cuenta cliente.</Text></View>;
  return <View style={ui.card}><Text style={ui.label}>Vincular al catálogo (opcional)</Text><Text style={ui.subtitle}>Asocia el servicio con una sucursal, equipo o proyecto de este cliente. No se modificará el formato original.</Text>{error && <Text style={ui.error}>{error}</Text>}
    <LinkFields key={owner} catalog={catalog} owner={owner} value={value} onChange={onChange} disabled={disabled} onApply={onApply}/>
  </View>;
}
export function TicketCatalogPanel({ticket, editable}: {ticket:Ticket;editable:boolean}) {
  const {membership,user}=useSession();
  const owner=clientOwner(ticket)||'';
  const canBrowse=membership?.role==='admin'||membership?.role==='client';
  const {catalog,error:catalogError}=useCatalog(owner,Boolean(owner&&canBrowse));
  const [open,setOpen]=useState(false), [linkVersion,setLinkVersion]=useState<number|null>(null), [links,setLinks]=useState<CatalogLinks>(ticket.links||emptyLinks());
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{setOpen(false);setLinks(ticket.links||emptyLinks());setError('');setMessage('');},[ticket.id,ticket.tenantId]);
  const saved=ticket.links||emptyLinks();
  const commercialLocked=useTicketCommercialLock(ticket.id,membership?.role==='admin');
  const canEdit=!commercialLocked&&editable&&membership?.role==='admin'&&ticket.workflowVersion===2&&Boolean(owner)&&!['Concluido','Cancelado','Pendiente de conformidad'].includes(ticket.status);
  async function save() {
    if(!membership||!user||!canEdit||busy)return;
    setBusy(true);setError('');setMessage('');
    try {await updateTicketLinks(membership,ticket.id,links,linkVersion);setOpen(false);setMessage('Vinculación guardada en la bitácora.');}
    catch(e){setError(friendlyError(e));}finally{setBusy(false);}
  }
  const labels=[['Sucursal',saved.siteId,catalog.sites],['Equipo',saved.assetId,catalog.assets],['Proyecto',saved.projectId,catalog.projects]] as const;
  return <View style={ui.card}>
    <Text style={ui.label}>Vínculos del expediente</Text>
    {!hasLinks(saved) ? <Text style={ui.subtitle}>Este expediente no está vinculado a registros del catálogo.</Text> : labels.filter(([,id])=>id).map(([label,id,rows])=><View key={label}><Text style={ui.label}>{label}</Text><Text>{canBrowse ? rows.find(r=>r.id===id)?.name||'Registro vinculado' : 'Vinculado · consulta los datos del formato de servicio'}</Text></View>)}
    {saved.projectId && canBrowse && <Button title="Consultar proyecto vinculado" secondary onPress={()=>router.push({pathname:'/catalog',params:{kind:'projects',recordId:saved.projectId!}})}/>}
    {commercialLocked&&<Text style={ui.notice}>Vínculos preservados: ya existen registros comerciales del ticket.</Text>}
    {canEdit && !open && <Button title="Editar vínculos" secondary onPress={()=>{setLinks(saved);setLinkVersion(ticket.updatedAt?.toDate().getTime()??null);setOpen(true);setError('');}}/>}
    {canEdit && open && <><LinkFields catalog={catalog} owner={owner} value={links} onChange={setLinks} disabled={busy}/><View style={ui.row}><Button title={busy?'Guardando…':'Guardar vínculos'} disabled={busy||JSON.stringify(links)===JSON.stringify(saved)} onPress={()=>void save()}/><Button title="Cancelar vínculos" secondary disabled={busy} onPress={()=>setOpen(false)}/></View></>}
    {catalogError && <Text style={ui.error}>{catalogError}</Text>}{error && <Text style={ui.error}>{error}</Text>}{message && <Text style={ui.notice}>{message}</Text>}
  </View>;
}
