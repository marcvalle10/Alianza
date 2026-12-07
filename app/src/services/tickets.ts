import { collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, Timestamp, where, writeBatch } from 'firebase/firestore';
import { type Membership, type Ticket, type TicketRequest, type TicketStatus, type TicketActivity, type ActivityType, clientOwner, validateRequest, allowedTransitions } from '../domain/tickets';
import { type CatalogLinks, hasLinks } from '../domain/catalog';
import { getFirebase } from './firebase';

function tickets(tenantId: string) { return collection(getFirebase().db, 'tenants', tenantId, 'tickets'); }
export function watchTickets(member: Membership, uid: string, next: (tickets: Ticket[]) => void, error: (error: unknown) => void) {
  const base = tickets(member.tenantId);
  const source = member.role === 'admin' ? query(base) : query(base, where(member.role === 'client' ? 'clientUid' : 'assignedTo', '==', uid));
  return onSnapshot(source, snapshot => next(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Ticket)).sort((a, b) => (b.createdAt?.toDate().getTime() ?? 0) - (a.createdAt?.toDate().getTime() ?? 0))), error);
}
export function watchTicket(tenantId: string, id: string, next: (ticket: Ticket | null) => void, error: (error: unknown) => void) {
  return onSnapshot(doc(tickets(tenantId), id), snapshot => next(snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as Ticket : null), error);
}
export function watchActivity(tenantId: string, id: string, next: (entries: TicketActivity[]) => void, error: (error: unknown) => void) {
  return onSnapshot(query(collection(doc(tickets(tenantId), id), 'activity'), orderBy('at', 'desc')), snapshot =>
    next(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as TicketActivity))), error);
}
export async function createTicket(member: Membership, uid: string, request: TicketRequest, id: string, selectedClient?: string, links?: CatalogLinks) {
  const cleaned = Object.fromEntries(Object.entries(request).map(([key, value]) => [key, value.trim()])) as TicketRequest;
  const problem = validateRequest(cleaned);
  if (problem) throw new Error(problem);
  const clientUid = member.role === 'client' ? uid : selectedClient;
  if (!clientUid) throw new Error('Selecciona el cliente responsable.');
  const ref = doc(tickets(member.tenantId), id);
  const event = doc(collection(ref, 'activity'));
  const batch = writeBatch(getFirebase().db);
  const data = { tenantId: member.tenantId, createdBy: uid, clientUid, assignedTo: null, status: 'Pendiente',
    workflowVersion: 2, request: cleaned, diagnosis: '', workDetail: '', result: '', finalTests: '', testReason: '',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), visitAt: null, cancellationReason: '',
    lastActivityId: event.id, lastActivityType: 'created', updatedBy: uid, ...(hasLinks(links) ? {links} : {}) };
  batch.set(ref, data);
  batch.set(event, { type: 'created', actorUid: uid, actorRole: member.role, at: serverTimestamp(),
    status: data.status, assignedTo: null, clientUid, visitAt: null, cancellationReason: '', ...(hasLinks(links) ? {links} : {}) });
  await batch.commit();
}
export function newTicketId(tenantId: string) { return doc(tickets(tenantId)).id; }

export async function assignMissingClient(member: Membership, id: string, clientUid: string, expectedVersion: number | null) {
  const { db, auth } = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid || member.role !== 'admin') throw new Error('Solo administración puede asignar al cliente.');
  const ref = doc(tickets(member.tenantId), id);
  const event = doc(collection(ref, 'activity'));
  await runTransaction(db, async tx => {
    const current = await tx.get(ref);
    const ticket = current.data() as Ticket | undefined;
    if (!ticket || (ticket.updatedAt?.toDate().getTime() ?? null) !== expectedVersion || ticket.clientUid !== null) {
      throw Object.assign(new Error('El expediente cambió.'), { code: 'record-conflict' });
    }
    tx.update(ref, {
      clientUid, updatedAt: serverTimestamp(), updatedBy: uid, lastActivityType: 'client', lastActivityId: event.id,
    });
    tx.set(event, {
      type: 'client', actorUid: uid, actorRole: 'admin', at: serverTimestamp(), status: ticket.status,
      clientUid, assignedTo: ticket.assignedTo, visitAt: ticket.visitAt ?? null, cancellationReason: ticket.cancellationReason ?? '',
    });
  });
}
export type WorkUpdate = Pick<Ticket, 'diagnosis' | 'workDetail' | 'result' | 'finalTests' | 'testReason'> & {
  status: TicketStatus; assignedTo?: string | null; clientUid?: string | null; visitAt?: Date | null; cancellationReason?: string; details?: Record<string, string>
};
export async function updateWork(member: Membership, id: string, update: WorkUpdate, expectedVersion?: number | null) {
  const { db, auth } = getFirebase(), uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Inicia sesión.');
  const ref = doc(tickets(member.tenantId), id);
  const event = doc(collection(ref, 'activity'));
  return runTransaction(db, async transaction => {
    const current = await transaction.get(ref);
    const provider = await transaction.get(doc(ref, 'conformities', 'provider'));
    const client = await transaction.get(doc(ref, 'conformities', 'client'));
    if (!current.exists() || (expectedVersion !== undefined && (current.data().updatedAt?.toDate().getTime() ?? null) !== expectedVersion)) throw Object.assign(new Error('El expediente cambió.'), { code: 'record-conflict' });
    const previous = { ...current.data(), id: current.id } as Ticket;
    if (previous.workflowVersion !== 2) throw new Error('Este expediente requiere la migración de la versión 1.1.');
    const assignedTo = update.assignedTo === undefined ? previous.assignedTo : update.assignedTo;
    const clientUid = update.clientUid === undefined ? clientOwner(previous) : update.clientUid;
    const visitAt = update.visitAt === undefined ? previous.visitAt ?? null : update.visitAt ? Timestamp.fromDate(update.visitAt) : null;
    let status = update.status;
    if (previous.status === 'Pendiente' && status === 'Pendiente' && assignedTo) status = 'Asignado';
    if (previous.status === 'Asignado' && status === 'Asignado' && !assignedTo) status = 'Pendiente';
    if (!allowedTransitions(previous, member.role, provider.exists() || client.exists(), provider.exists() && client.exists()).includes(status)) throw new Error('Ese cambio de estado no está permitido.');
    const closing = status === 'Concluido';
    const cancellationReason = status === 'Cancelado' ? (update.cancellationReason || '').trim() : '';
    const type: ActivityType = assignedTo !== previous.assignedTo ? 'assignment' : clientUid !== clientOwner(previous) ? 'client'
      : (visitAt?.toDate().getTime() ?? null) !== (previous.visitAt?.toDate().getTime() ?? null) ? 'schedule'
      : status !== previous.status ? 'status' : 'edit';
    const activity = { type, at: serverTimestamp(), actorUid: uid, actorRole: member.role, status, assignedTo, clientUid, visitAt, cancellationReason };
    // Once signatures exist, finalizing may modify only the lifecycle and audit pointer.
    const { details: updatedDetails, visitAt: _visit, clientUid: _client, assignedTo: _assigned, cancellationReason: _reason, ...work } = update;
    void _visit; void _client; void _assigned; void _reason;
    const priorDetails = previous.details ?? {};
    const detailsChanged = updatedDetails && (Object.keys(updatedDetails).length !== Object.keys(priorDetails).length
      || Object.entries(updatedDetails).some(([key,value]) => priorDetails[key] !== value));
    const change = closing ? { status, completedAt: serverTimestamp() } : { ...work, ...(detailsChanged ? { details: updatedDetails } : {}), status, assignedTo, clientUid, visitAt, cancellationReason, completedAt: null };
    transaction.update(ref, { ...change, lastActivityId: event.id, lastActivityType: type, updatedBy: uid, updatedAt: serverTimestamp() });
    transaction.set(event, activity);
    return status;
  });
}

export type Party = 'provider' | 'client';
export type Conformity = { name: string; acceptedAt: Ticket['createdAt']; termsVersion: 'service-v1' };
export type Conformities = Partial<Record<Party, Conformity>>;
export function watchConformities(tenant: string, id: string, next: (entries: Conformities) => void, error: (e: unknown) => void) {
  return onSnapshot(collection(doc(tickets(tenant), id), 'conformities'), snap => next(Object.fromEntries(snap.docs.map(row => [row.id, row.data() as Conformity]))), error);
}
export async function acceptConformity(tenant: string, id: string, party: Party, uid: string, name: string, expectedVersion: number) {
  const db = getFirebase().db;
  const ticket = doc(tickets(tenant), id);
  await runTransaction(db, async transaction => {
    const current = await transaction.get(ticket);
    if (!current.exists() || current.data().updatedAt?.toDate().getTime() !== expectedVersion) throw Object.assign(new Error('El expediente cambió.'), { code: 'record-conflict' });
    transaction.set(doc(ticket, 'conformities', party), { uid, name: name.trim(), termsVersion: 'service-v1', acceptedAt: serverTimestamp() });
  });
}

export async function updateTicketLinks(member: Membership, ticketId: string, links: CatalogLinks, expectedVersion: number | null) {
  const {db,auth} = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid || member.role !== 'admin') throw new Error('Solo administración puede vincular expedientes existentes.');
  const ref = doc(tickets(member.tenantId),ticketId), event = doc(collection(ref,'activity'));
  await runTransaction(db,async tx=>{
    const snap = await tx.get(ref);
    if (!snap.exists() || (snap.data().updatedAt?.toDate().getTime() ?? null)!==expectedVersion) throw Object.assign(new Error('El expediente cambió.'),{code:'record-conflict'});
    const old = snap.data() as Ticket;
    if (old.workflowVersion !== 2 || !old.clientUid || ['Concluido','Cancelado','Pendiente de conformidad'].includes(old.status)) throw new Error('El expediente no permite cambios de vinculación.');
    tx.update(ref,{links,updatedAt:serverTimestamp(),updatedBy:uid,lastActivityId:event.id,lastActivityType:'catalog'});
    tx.set(event,{type:'catalog',actorUid:uid,actorRole:'admin',at:serverTimestamp(),status:old.status,assignedTo:old.assignedTo,clientUid:old.clientUid,visitAt:old.visitAt ?? null,cancellationReason:old.cancellationReason || '',links});
  });
}
