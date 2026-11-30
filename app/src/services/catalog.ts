import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, Timestamp, where } from 'firebase/firestore';
import { type Catalog, type CatalogKind, type CatalogRecord, type ProjectStatus, catalogKinds, emptyCatalog, parseDay, projectStatuses } from '../domain/catalog';
import type { Membership } from '../domain/tickets';
import { getFirebase } from './firebase';

export type CatalogDraft = {
  clientUid: string; siteId: string; name: string; contact: string; email: string; phone: string;
  address: string; department: string; brand: string; model: string; serial: string; location: string; notes: string;
  description: string; leadUid: string; status: ProjectStatus; start: string; due: string; active: boolean;
};
export const blankDraft = (): CatalogDraft => ({clientUid:'',siteId:'',name:'',contact:'',email:'',phone:'',address:'',department:'',brand:'',model:'',serial:'',location:'',notes:'',description:'',leadUid:'',status:'Planeado',start:'',due:'',active:true});
const col = (tenant: string, kind: CatalogKind) => collection(getFirebase().db,'tenants',tenant,kind);

export function watchCatalog(member: Membership, uid: string, next: (value: Catalog) => void, error: (e: unknown) => void, clientFilter?: string) {
  const values = emptyCatalog();
  let live = true;
  const kinds = member.role === 'technician' ? ['projects'] as const : catalogKinds;
  const stops = kinds.map(kind => {
    const base = col(member.tenantId,kind);
    const source = member.role === 'admin' ? (clientFilter ? query(base,where('clientUid','==',clientFilter)) : query(base)) :
      query(base,where(member.role === 'client' ? 'clientUid' : 'leadUid','==',uid));
    return onSnapshot(source,snapshot=>{
      if (!live) return;
      const rows = snapshot.docs.map(d => ({...d.data(),id:d.id} as CatalogRecord)).sort((a,b)=>a.name.localeCompare(b.name));
      Object.assign(values,{[kind]:rows});
      next({...values});
    },e => { if (live) error(e); });
  });
  return () => { live = false; stops.forEach(stop => stop()); };
}
const clean = (value: string, max: number, label: string, required = false) => {
  const result = value.trim();
  if ((required && !result) || result.length > max) throw new Error(`${label}: ${required ? 'obligatorio, ' : ''}máximo ${max} caracteres.`);
  return result;
};

export async function saveCatalog(member: Membership, kind: CatalogKind, draft: CatalogDraft, id?: string, expectedVersion?: number | null) {
  const { db, auth } = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid || member.role !== 'admin') throw new Error('Solo administración puede modificar el catálogo.');
  if (!draft.clientUid) throw new Error('Selecciona una cuenta cliente.');
  const base = {tenantId:member.tenantId,clientUid:draft.clientUid,name:clean(draft.name,120,'Nombre',true),updatedBy:uid,updatedAt:serverTimestamp()};
  let body;
  if (kind === 'clients') {
    const email = clean(draft.email,160,'Correo');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Revisa el correo.');
    body={...base,contact:clean(draft.contact,120,'Contacto'),email,phone:clean(draft.phone,30,'Teléfono'),active:draft.active};
  } else if (kind === 'sites') {
    body={...base,address:clean(draft.address,300,'Domicilio',true),department:clean(draft.department,120,'Área'),contact:clean(draft.contact,120,'Contacto'),active:draft.active};
  } else {
    if (!draft.siteId) throw new Error('Selecciona una sucursal.');
    if (kind === 'assets') body={...base,siteId:draft.siteId,brand:clean(draft.brand,100,'Marca'),model:clean(draft.model,100,'Modelo'),serial:clean(draft.serial,120,'No. de serie / inventario'),location:clean(draft.location,200,'Ubicación'),notes:clean(draft.notes,1000,'Notas'),active:draft.active};
    else {
      const start = parseDay(draft.start), due = parseDay(draft.due);
      if (start && due && start > due) throw new Error('La fecha objetivo no puede ser anterior al inicio.');
      if (!projectStatuses.includes(draft.status)) throw new Error('Selecciona un estado válido.');
      body={...base,siteId:draft.siteId,description:clean(draft.description,1000,'Alcance',true),leadUid:draft.leadUid || null,status:draft.status,startAt:start?Timestamp.fromDate(start):null,dueAt:due?Timestamp.fromDate(due):null};
    }
  }
  const ref = kind === 'clients' ? doc(col(member.tenantId,kind),draft.clientUid) : id ? doc(col(member.tenantId,kind),id) : doc(col(member.tenantId,kind));
  await runTransaction(db, async tx=>{
    const current=await tx.get(ref);
    if (id && (!current.exists() || (expectedVersion !== undefined && (current.data()?.updatedAt?.toDate().getTime() ?? null)!==expectedVersion))) throw Object.assign(new Error('El registro cambió.'),{code:'record-conflict'});
    if (!id && current.exists()) throw new Error('Ya existe la ficha del cliente. Ábrela para editarla.');
    tx.set(ref,{...body,createdAt:current.exists()?current.data().createdAt:serverTimestamp()});
  });
  return ref.id;
}
