import { after, before, beforeEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';

let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-alianza-v15', firestore: { rules: await readFile('firestore.rules', 'utf8') } }); });
after(async () => { await env?.cleanup(); });
const auth = (uid, verified = true) => env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: verified }).firestore();
const ref = (db, id = 'one', tenant = 'acme') => doc(db, 'tenants', tenant, 'tickets', id);
function ticket() {
  return { tenantId: 'acme', createdBy: 'client', assignedTo: null, status: 'Pendiente',
    request: { company: 'Empresa de prueba', rfc: '', order: '', contact: 'Contacto ficticio', phone: '', email: 'client@example.test', address: '', department: '', location: '', equipment: 'Equipo de prueba', brand: '', model: '', serial: '', quantity: '', equipmentLocation: '', description: 'Prueba de atención', priority: 'Normal', serviceType: 'Soporte' },
    diagnosis: '', workDetail: '', result: '', finalTests: '', testReason: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
}
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const [uid, tenantId, role] of [['client','acme','client'], ['client2','acme','client'], ['tech','acme','technician'], ['tech2','acme','technician'], ['admin','acme','admin'], ['outsider','other','admin'], ['outsideTech','other','technician']]) {
      await setDoc(doc(db, 'users', uid), { tenantId, role, name: uid });
    }
    await setDoc(ref(db), { ...ticket(), clientUid: 'client' });
    await setDoc(ref(db, 'assigned'), { ...ticket(), clientUid: 'client', assignedTo: 'tech' });
  });
});
test('verified client creates and reads own request', async () => {
  await assertSucceeds(createV2(auth('client'), 'new', 'client'));
  await assertSucceeds(getDoc(ref(auth('client'))));
});
test('anonymous, unverified and unprovisioned users cannot read or create', async () => {
  for (const db of [env.unauthenticatedContext().firestore(), auth('client', false), auth('waiting')]) {
    await assertFails(getDoc(ref(db)));
    await assertFails(createV2(db, 'bad', 'client'));
  }
});
test('client only queries own tickets and cannot read another client', async () => {
  const db = auth('client');
  await assertSucceeds(getDocs(query(collection(db, 'tenants/acme/tickets'), where('clientUid', '==', 'client'))));
  await assertFails(getDocs(collection(db, 'tenants/acme/tickets')));
  await assertFails(getDoc(ref(auth('client2'))));
});
test('roles and tenant membership cannot be assigned by the app', async () => {
  await assertSucceeds(getDoc(doc(auth('client'), 'users/client')));
  await assertFails(getDoc(doc(auth('client'), 'users/admin')));
  for (const uid of ['client','admin']) {
    await assertFails(updateDoc(doc(auth(uid), 'users', uid), { role: 'admin', tenantId: 'other' }));
    await assertFails(setDoc(doc(auth(uid), 'users/new-user'), { role: 'admin', tenantId: 'acme' }));
  }
});
test('cannot forge creator, tenant, timestamps or extra sensitive fields', async () => {
  for (const change of [{ createdBy: 'admin' }, { tenantId: 'other' }, { createdAt: new Date(0) }, { assignedTo: 'tech' }, { status: 'Concluido' }, { password: 'not-allowed' }]) {
    await assertFails(createV2(auth('client'), 'bad', 'client', change));
  }
});
test('server rejects malformed, oversized and missing request fields', async () => {
  for (const change of [{ company: '' }, { description: 'x'.repeat(4001) }, { priority: 'invalid' }, { email: 'invalid' }, { rfc: 25 }, { hidden: 'no' }]) {
    await assertFails(createV2(auth('client'), 'bad', 'client', { request: { ...ticket().request, ...change } }));
  }
  const missing = ticket(); delete missing.request.contact;
  await assertFails(createV2(auth('client'), 'bad', 'client', {request: missing.request}));
});
test('tenant administrators cannot read or modify other companies', async () => {
  await assertFails(getDoc(ref(auth('outsider'))));
  await assertFails(updateDoc(ref(auth('outsider')), { status: 'En proceso', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(ref(auth('client'), 'bad', 'other'), { ...ticket(), tenantId: 'other' }));
});
test('only assigned technician can read and update work', async () => {
  await assertSucceeds(getDoc(ref(auth('tech'), 'assigned')));
  await assertSucceeds(getDocs(query(collection(auth('tech'), 'tenants/acme/tickets'), where('assignedTo', '==', 'tech'))));
  await assertFails(getDoc(ref(auth('tech'))));
  await assertFails(getDoc(ref(auth('tech2'), 'assigned')));
  await assertSucceeds(updateDoc(ref(auth('tech'), 'assigned'), { status: 'En proceso', diagnosis: 'Diagnóstico ficticio', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref(auth('tech2'), 'assigned'), { status: 'En proceso', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(ref(auth('tech'), 'new'), { ...ticket(), createdBy: 'tech' }));
});
test('clients cannot update and no app role can delete reports', async () => {
  await assertFails(updateDoc(ref(auth('client')), { status: 'En proceso', updatedAt: serverTimestamp() }));
  for (const uid of ['client','tech','admin']) await assertFails(deleteDoc(ref(auth(uid), 'assigned')));
});
test('admin assigns only technicians within the company; technicians cannot reassign', async () => {
  await assertSucceeds(updateDoc(ref(auth('admin')), { assignedTo: 'tech', updatedAt: serverTimestamp() }));
  for (const assignedTo of ['outsideTech','client','missing']) await assertFails(updateDoc(ref(auth('admin')), { assignedTo, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref(auth('tech')), { assignedTo: 'tech2', updatedAt: serverTimestamp() }));
});
function memberRefs(db, tenant, uid) {
  return [doc(db, 'tenants', tenant, 'members', uid), doc(db, 'users', uid, 'memberships', tenant)];
}
function changeAccess(db, actor, tenant, uid, role, active = true) {
  const batch = writeBatch(db);
  for (const path of memberRefs(db, tenant, uid)) {
    batch.set(path, { tenantId: tenant, name: uid, role, active, updatedBy: actor, updatedAt: serverTimestamp() });
  }
  return batch.commit();
}
test('only Alianza managers can add companies and atomically assign or suspend company access', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'alianzaAdmins/access-manager'), {}));
  const manager = auth('access-manager'), admin = auth('admin'), technician = auth('tech');
  const company = { name: 'Empresa de prueba', createdAt: serverTimestamp() };
  await assertFails(setDoc(doc(admin, 'alianzaAdmins/admin'), {}));
  await assertFails(setDoc(doc(admin, 'tenants/another'), company));
  await assertSucceeds(setDoc(doc(manager, 'tenants/acme'), company));
  await assertSucceeds(setDoc(doc(manager, 'tenants/other'), company));
  await assertFails(getDocs(collection(admin, 'tenants')));
  await assertFails(getDoc(ref(manager)));
  await assertFails(changeAccess(admin, 'admin', 'acme', 'tech', 'admin'));
  await assertFails(changeAccess(technician, 'tech', 'other', 'tech', 'technician'));
  await assertFails(changeAccess(auth('access-manager', false), 'access-manager', 'other', 'tech', 'technician'));
  await assertFails(changeAccess(manager, 'access-manager', 'missing', 'tech', 'technician'));
  await assertFails(setDoc(memberRefs(manager, 'acme', 'tech')[0], {
    tenantId: 'acme', name: 'tech', role: 'technician', active: true, updatedBy: 'access-manager', updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(changeAccess(manager, 'access-manager', 'acme', 'tech', 'technician'));
  await assertSucceeds(changeAccess(manager, 'access-manager', 'other', 'tech', 'technician'));
  await assertSucceeds(changeAccess(manager, 'access-manager', 'other', 'admin', 'admin'));
  await assertSucceeds(getDocs(collection(technician, 'users/tech/memberships')));
  await assertFails(getDocs(collection(technician, 'users/admin/memberships')));
  await assertSucceeds(getDocs(collection(admin, 'tenants/other/members')));
  await env.withSecurityRulesDisabled(ctx => setDoc(ref(ctx.firestore(), 'new', 'other'), { ...ticket(), tenantId: 'other' }));
  await assertFails(getDoc(ref(technician, 'new', 'other')));
  await assertSucceeds(updateDoc(ref(admin, 'new', 'other'), { assignedTo: 'tech', updatedAt: serverTimestamp() }));
  await assertSucceeds(getDoc(ref(technician, 'new', 'other')));
  await assertFails(updateDoc(ref(technician, 'new', 'other'), { assignedTo: null, updatedAt: serverTimestamp() }));
  await assertSucceeds(changeAccess(manager, 'access-manager', 'acme', 'tech', 'technician', false));
  await assertFails(getDoc(ref(technician, 'assigned')));
  await assertSucceeds(getDoc(ref(technician, 'new', 'other')));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'blockedAccounts/tech'), {blockedAt:serverTimestamp()}));
  await assertFails(getDocs(collection(technician, 'users/tech/memberships')));
  await assertFails(changeAccess(manager, 'access-manager', 'acme', 'tech', 'technician'));
});
test('even administrators cannot rewrite original report or creator', async () => {
  for (const change of [{ createdBy: 'admin' }, { tenantId: 'other' }, { request: { ...ticket().request, company: 'Changed' } }, { createdAt: serverTimestamp() }, { extra: true }]) {
    await assertFails(updateDoc(ref(auth('admin')), { ...change, updatedAt: serverTimestamp() }));
  }
});
test('completion requires result and tests, including a reason when not tested', async () => {
  const db = auth('tech');
  await assertFails(updateDoc(ref(db, 'assigned'), { status: 'Concluido', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref(db, 'assigned'), { status: 'Concluido', result: 'Reparado', finalTests: 'No realizadas (indicar motivo)', updatedAt: serverTimestamp(), completedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(ref(db, 'assigned'), { status: 'Concluido', result: 'Reparado', finalTests: 'No realizadas (indicar motivo)', testReason: 'Pendiente de suministro eléctrico', updatedAt: serverTimestamp(), completedAt: serverTimestamp() }));
});
test('invalid status and client timestamps cannot bypass work validation', async () => {
  await assertFails(updateDoc(ref(auth('admin')), { status: 'Borrado', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref(auth('admin')), { diagnosis: 'test', updatedAt: new Date(0) }));
});
test('multiple service types preserve the original form choices', async () => {
  const data = ticket(); data.request.serviceType = 'Correctivo|Soporte|Diagnóstico';
  await assertSucceeds(createV2(auth('client'), 'multiple', 'client', {request: data.request}));
  data.request.serviceType = 'Correctivo|Unknown';
  await assertFails(createV2(auth('client'), 'invalid', 'client', {request: data.request}));
});
test('assigned staff can save complete record fields but clients cannot', async () => {
  const changes = { details: { activities: 'Inspección / diagnóstico|Limpieza', observations: 'Prueba', subtotal: '100', signer0_name: 'Técnico ficticio' }, updatedAt: serverTimestamp() };
  await assertSucceeds(updateDoc(ref(auth('tech'), 'assigned'), changes));
  await assertFails(updateDoc(ref(auth('client'), 'assigned'), changes));
  await assertFails(updateDoc(ref(auth('tech2'), 'assigned'), changes));
});
test('record extensions reject unknown fields, wrong types and excessive text', async () => {
  for (const details of [{ role: 'admin' }, { observations: 23 }, { followUp: 'x'.repeat(4001) }]) {
    await assertFails(updateDoc(ref(auth('admin')), { details, updatedAt: serverTimestamp() }));
  }
});
test('all supported detail fields can be saved in one update', async () => {
  const schema = JSON.parse(await readFile('database/schema.json', 'utf8'));
  const fields = Object.keys(schema.collections['tenants/{tenantId}/tickets/{ticketId}'].details);
  const details = Object.fromEntries(fields.map(key => [key, key === 'taxRate' ? '16' : 'Prueba']));
  await assertSucceeds(updateDoc(ref(auth('tech'), 'assigned'), { details, updatedAt: serverTimestamp() }));
});
test('admin can list tenant users but cannot enumerate other companies', async () => {
  await assertSucceeds(getDocs(query(collection(auth('admin'), 'users'), where('tenantId', '==', 'acme'))));
  await assertFails(getDocs(collection(auth('admin'), 'users')));
  await assertFails(getDocs(query(collection(auth('client'), 'users'), where('tenantId', '==', 'acme'))));
  await assertFails(getDoc(doc(auth('admin'), 'users/outsider')));
});

test('closure and authenticated conformity preserve the completed ticket', async () => {
  const staff = auth('tech'), client = auth('client'), admin = auth('admin');
  const confirmation = (db, party) => doc(ref(db, 'assigned'), 'conformities', party);
  const form = uid => ({ uid, name: 'Participante ficticio', acceptedAt: serverTimestamp(), termsVersion: 'service-v1' });
  await assertFails(setDoc(confirmation(client, 'client'), form('client')));
  const closure = { status: 'Concluido', result: 'Funcionando correctamente', finalTests: 'Correctas', updatedAt: serverTimestamp() };
  await assertFails(updateDoc(ref(staff, 'assigned'), { ...closure, completedAt: new Date(0) }));
  await assertSucceeds(updateDoc(ref(staff, 'assigned'), { ...closure, completedAt: serverTimestamp() }));
  await assertFails(setDoc(confirmation(admin, 'client'), form('admin')));
  await assertFails(setDoc(confirmation(client, 'provider'), form('client')));
  await assertSucceeds(setDoc(confirmation(staff, 'provider'), form('tech')));
  await assertSucceeds(setDoc(confirmation(client, 'client'), form('client')));
  await assertSucceeds(getDoc(confirmation(client, 'provider')));
  await assertFails(setDoc(confirmation(client, 'client'), form('client')));
  await assertFails(updateDoc(ref(admin, 'assigned'), { diagnosis: 'Cambió', updatedAt: serverTimestamp() }));
});

test('privacy requests are private, immutable and tied to the authenticated UID', async () => {
  const path = 'users/client/privacyRequests/request-one';
  await assertSucceeds(setDoc(doc(auth('client'), path), { type: 'deletion', createdAt: serverTimestamp() }));
  await assertSucceeds(getDoc(doc(auth('client'), path)));
  await assertFails(getDoc(doc(auth('admin'), path)));
  await assertFails(setDoc(doc(auth('client'), 'users/tech/privacyRequests/request-one'), { type: 'deletion', createdAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(auth('client'), path), { type: 'access' }));
});

function createV2(db, id, actor, override = {}, role = 'client', clientUid = actor) {
  const t = { ...ticket(), workflowVersion: 2, createdBy: actor, clientUid, visitAt: null, cancellationReason: '',
    lastActivityId: 'created', lastActivityType: 'created', updatedBy: actor, ...override };
  const batch = writeBatch(db);
  batch.set(ref(db, id), t);
  batch.set(doc(ref(db, id), 'activity', 'created'), {
    type: 'created', actorUid: actor, actorRole: role, at: serverTimestamp(), status: t.status,
    assignedTo: t.assignedTo, clientUid: t.clientUid, visitAt: t.visitAt, cancellationReason: t.cancellationReason, ...(t.links ? {links:t.links} : {})
  });
  return batch.commit();
}
function changeV2(db, id, actor, role, previous, change, eventId) {
  const t = {...previous,...change};
  const type = previous.assignedTo !== t.assignedTo ? 'assignment' : previous.clientUid !== t.clientUid ? 'client'
    : String(previous.visitAt) !== String(t.visitAt) ? 'schedule' : previous.status !== t.status ? 'status' : 'edit';
  const batch = writeBatch(db);
  batch.update(ref(db,id), {...change, updatedAt: serverTimestamp(), lastActivityId: eventId, lastActivityType: type, updatedBy: actor});
  batch.set(doc(ref(db,id),'activity',eventId), {type, actorUid: actor, actorRole: role, at: serverTimestamp(), status: t.status,
    assignedTo: t.assignedTo, clientUid: t.clientUid, visitAt: t.visitAt, cancellationReason: t.cancellationReason});
  return batch.commit();
}
test('v2 admin registers a request for another verified company client; client can list, read and see history', async () => {
  const admin = auth('admin'), client2 = auth('client2');
  await assertSucceeds(createV2(admin,'v2','admin',{},'admin','client2'));
  await assertSucceeds(getDoc(ref(client2,'v2')));
  await assertSucceeds(getDocs(query(collection(client2,'tenants/acme/tickets'),where('clientUid','==','client2'))));
  await assertSucceeds(getDocs(collection(ref(client2,'v2'),'activity')));
  await assertFails(getDoc(ref(auth('client'),'v2')));
  await assertFails(getDocs(collection(ref(auth('client'),'v2'),'activity')));
  await assertFails(createV2(admin,'invalid','admin',{},'admin','outsider'));
});
test('v2 service advances through assignment, agenda, work, conformity and final closure with immutable history', async () => {
  const admin = auth('admin'), tech = auth('tech'), client = auth('client2'), id = 'flow';
  await assertSucceeds(createV2(admin,id,'admin',{},'admin','client2'));
  const read = async () => (await getDoc(ref(admin,id))).data();
  let prev = await read();
  await assertSucceeds(changeV2(admin,id,'admin','admin',prev,{assignedTo:'tech',status:'Asignado',completedAt:null},'assign'));
  prev = await read();
  const schema = JSON.parse(await readFile('database/schema.json', 'utf8'));
  const details = Object.fromEntries(Object.keys(schema.collections['tenants/{tenantId}/tickets/{ticketId}'].details).map(key => [key,'Prueba']));
  await assertSucceeds(changeV2(admin,id,'admin','admin',prev,{details},'full-details'));
  prev = await read();
  const {Timestamp}=await import('firebase/firestore');
  const visitAt = Timestamp.fromDate(new Date('2027-01-10T17:00:00Z'));
  await assertSucceeds(changeV2(admin,id,'admin','admin',prev,{status:'Programado',visitAt},'schedule'));
  prev = await read();
  await assertSucceeds(changeV2(tech,id,'tech','technician',prev,{status:'En proceso'},'start'));
  prev = await read();
  await assertSucceeds(changeV2(tech,id,'tech','technician',prev,{status:'Pendiente de conformidad',result:'Funcionando correctamente',finalTests:'Correctas'},'review'));
  prev = await read();
  await assertFails(changeV2(admin,id,'admin','admin',prev,{status:'Concluido',completedAt:serverTimestamp()},'early-close'));
  const sign = (db, party, uid) => setDoc(doc(ref(db,id),'conformities',party),{uid,name:'Persona ficticia',termsVersion:'service-v1',acceptedAt:serverTimestamp()});
  await assertSucceeds(sign(tech,'provider','tech'));
  await assertSucceeds(sign(client,'client','client2'));
  await assertSucceeds(changeV2(admin,id,'admin','admin',prev,{status:'Concluido',completedAt:serverTimestamp()},'close'));
  await assertSucceeds(getDoc(ref(client,id)));
  await assertSucceeds(getDocs(collection(ref(client,id),'activity')));
  await assertFails(updateDoc(doc(ref(admin,id),'activity','assign'),{status:'Concluido'}));
});
test('v2 administrative cancellation requires reason and linked audit event', async () => {
  const admin = auth('admin'), id = 'cancel';
  await assertSucceeds(createV2(admin,id,'admin',{},'admin','client'));
  const prev = (await getDoc(ref(admin,id))).data();
  await assertFails(changeV2(admin,id,'admin','admin',prev,{status:'Cancelado',completedAt:null},'missing-reason'));
  await assertSucceeds(changeV2(admin,id,'admin','admin',prev,{status:'Cancelado',cancellationReason:'Solicitud duplicada',completedAt:null},'cancelled'));
});

const catRef=(db,kind,id,tenant='acme')=>doc(db,'tenants',tenant,kind,id);
const catBase=(uid,name)=>({tenantId:'acme',clientUid:uid,name,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),updatedBy:'admin'});
const profile=(uid,name)=>({...catBase(uid,name),contact:'Contacto de prueba',email:'',phone:'',active:true});
const site=(uid,name)=>({...catBase(uid,name),address:'Domicilio de prueba',department:'Área de prueba',contact:'',active:true});
const asset=(uid,siteId,name)=>({...catBase(uid,name),siteId,brand:'Marca',model:'Modelo',serial:'Serie',location:'Laboratorio',notes:'',active:true});
const project=(uid,siteId,leadUid,name)=>({...catBase(uid,name),siteId,description:'Proyecto de prueba',leadUid,status:'Planeado',startAt:null,dueAt:null});
const linksA={siteId:'site-a',assetId:'asset-a',projectId:'project-a'};
async function fixtureCatalog() {
  const admin=auth('admin');
  for(const [kind,id,data] of [
    ['clients','client',profile('client','Cliente A')],['clients','client2',profile('client2','Cliente B')],
    ['sites','site-a',site('client','Sucursal A')],['sites','site-b',site('client2','Sucursal B')],
    ['assets','asset-a',asset('client','site-a','Equipo A')],['assets','asset-b',asset('client2','site-b','Equipo B')],
    ['projects','project-a',project('client','site-a','tech','Proyecto A')],['projects','project-b',project('client2','site-b','tech2','Proyecto B')]
  ]) await assertSucceeds(setDoc(catRef(admin,kind,id),data));
}
test('v1.2 administrators manage client profiles with active company membership and retain archival history',async()=>{
  const admin=auth('admin'), client=auth('client');
  await assertSucceeds(setDoc(catRef(admin,'clients','client'),profile('client','Cliente de prueba')));
  await assertSucceeds(getDoc(catRef(client,'clients','client')));
  await assertSucceeds(getDocs(query(collection(client,'tenants/acme/clients'),where('clientUid','==','client'))));
  await assertFails(getDocs(collection(client,'tenants/acme/clients')));
  await assertFails(getDoc(catRef(auth('client2'),'clients','client')));
  await assertFails(getDoc(catRef(auth('outsider'),'clients','client')));
  await assertFails(setDoc(catRef(admin,'clients','outsideTech'),profile('outsideTech','Otra empresa')));
  await assertFails(updateDoc(catRef(client,'clients','client'),{name:'Actualizado',updatedAt:serverTimestamp(),updatedBy:'client'}));
  await assertSucceeds(updateDoc(catRef(admin,'clients','client'),{active:false,updatedAt:serverTimestamp(),updatedBy:'admin'}));
  await assertSucceeds(getDoc(catRef(client,'clients','client')));
  await assertFails(deleteDoc(catRef(admin,'clients','client')));
});
test('v1.2 sites, assets and projects are scoped to their own client, site, tenant and assigned project lead',async()=>{
  await fixtureCatalog();
  const admin=auth('admin'), client=auth('client'), tech=auth('tech');
  for (const [kind,id] of [['sites','site-a'],['assets','asset-a'],['projects','project-a']]) {
    await assertSucceeds(getDoc(catRef(client,kind,id)));
    await assertSucceeds(getDocs(query(collection(client,'tenants/acme/'+kind),where('clientUid','==','client'))));
    await assertFails(getDoc(catRef(auth('client2'),kind,id)));
    await assertFails(getDoc(catRef(auth('outsider'),kind,id)));
    await assertFails(getDocs(collection(client,'tenants/acme/'+kind)));
  }
  await assertSucceeds(getDocs(query(collection(tech,'tenants/acme/projects'),where('leadUid','==','tech'))));
  await assertFails(getDoc(catRef(tech,'projects','project-b')));
  await assertFails(getDoc(catRef(tech,'assets','asset-a')));
  await assertFails(getDoc(catRef(tech,'sites','site-a')));
  await assertFails(getDoc(catRef(tech,'clients','client')));
  await assertFails(setDoc(catRef(admin,'assets','bad'),asset('client','site-b','Inconsistente')));
  await assertFails(setDoc(catRef(admin,'projects','bad'),project('client','site-a','outsideTech','Sin acceso')));
  await assertFails(updateDoc(catRef(admin,'assets','asset-a'),{siteId:'site-b',updatedBy:'admin',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(catRef(admin,'sites','site-a'),{clientUid:'client2',updatedBy:'admin',updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(catRef(admin,'projects','project-a'),{status:'En curso',updatedBy:'admin',updatedAt:serverTimestamp()}));
});
test('v1.2 new tickets may use valid catalog links; mismatched or inactive catalog links are rejected',async()=>{
  await fixtureCatalog();
  const admin=auth('admin'),client=auth('client');
  await assertSucceeds(createV2(client,'linked','client',{links:linksA}));
  await assertSucceeds(createV2(admin,'admin-linked','admin',{links:linksA},'admin','client'));
  await assertFails(createV2(client,'bad','client',{links:{...linksA,assetId:'asset-b'}}));
  await assertFails(createV2(client,'bad-project','client',{links:{...linksA,projectId:'project-b'}}));
  await assertFails(createV2(client,'bad-site','client',{links:{...linksA,siteId:'site-b'}}));
  await assertSucceeds(updateDoc(catRef(admin,'projects','project-a'),{status:'Finalizado',updatedAt:serverTimestamp(),updatedBy:'admin'}));
  await assertFails(createV2(client,'closed-project','client',{links:linksA}));
  await assertSucceeds(getDoc(ref(client,'linked')));
});
function catalogLinkBatch(db,id,actor,role,old,links,eventId) {
  const batch=writeBatch(db);
  batch.update(ref(db,id),{links,lastActivityId:eventId,lastActivityType:'catalog',updatedBy:actor,updatedAt:serverTimestamp()});
  batch.set(doc(ref(db,id),'activity',eventId),{type:'catalog',actorUid:actor,actorRole:role,at:serverTimestamp(),status:old.status,assignedTo:old.assignedTo,clientUid:old.clientUid,visitAt:old.visitAt,cancellationReason:old.cancellationReason,links});
  return batch.commit();
}
test('v1.2 existing open ticket can be linked by administration with an immutable audit entry',async()=>{
  await fixtureCatalog();
  const admin=auth('admin'),client=auth('client');
  await assertSucceeds(createV2(client,'historical','client'));
  const old=(await getDoc(ref(admin,'historical'))).data();
  await assertSucceeds(catalogLinkBatch(admin,'historical','admin','admin',old,linksA,'catalog-a'));
  const updated=(await getDoc(ref(client,'historical'))).data();
  if(updated.links.projectId!=='project-a'||updated.request.description!==old.request.description)throw Error('Vinculación no conservó el expediente.');
  await assertSucceeds(getDoc(doc(ref(client,'historical'),'activity','catalog-a')));
  await assertFails(updateDoc(ref(admin,'historical'),{links:{siteId:null,assetId:null,projectId:null},updatedAt:serverTimestamp()}));
  await assertFails(catalogLinkBatch(client,'historical','client','client',updated,{siteId:null,assetId:null,projectId:null},'client-change'));
  await assertSucceeds(catalogLinkBatch(admin,'historical','admin','admin',updated,{siteId:null,assetId:null,projectId:null},'unlink'));
  const now=(await getDoc(ref(admin,'historical'))).data();
  await assertSucceeds(changeV2(admin,'historical','admin','admin',now,{status:'Cancelado',cancellationReason:'Solicitud duplicada',completedAt:null},'cancel'));
  const closed=(await getDoc(ref(admin,'historical'))).data();
  await assertFails(catalogLinkBatch(admin,'historical','admin','admin',closed,linksA,'closed'));
});

test('commercial lock preserves references of already-accounted tickets without blocking normal service work',async()=>{
  await fixtureCatalog();
  const admin=auth('admin'),client=auth('client');
  await assertSucceeds(createV2(client,'accounted','client',{links:linksA}));
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'tenants/acme/commercialTicketLocks/accounted'),{updatedAt:serverTimestamp(),updatedBy:'admin'}));
  const old=(await getDoc(ref(admin,'accounted'))).data();
  await assertFails(catalogLinkBatch(admin,'accounted','admin','admin',old,{siteId:null,assetId:null,projectId:null},'remove-link'));
  await assertSucceeds(changeV2(admin,'accounted','admin','admin',old,{assignedTo:'tech',status:'Asignado',completedAt:null},'normal-work'));
});
test('administration reconciles an open orphan atomically and only that client gains access', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(ref(db,'orphan'),{...ticket(),createdBy:'admin',status:'En proceso',clientUid:null,
      workflowVersion:2,visitAt:null,cancellationReason:''});
    await setDoc(doc(db,'users/otherClient'),{tenantId:'other',role:'client'});
    await setDoc(doc(db,'users/suspended'),{tenantId:'acme',role:'client'});
    await setDoc(doc(db,'tenants/acme/members/suspended'),{tenantId:'acme',role:'client',active:false});
  });
  const reconcile = (actor, owner, extra={}) => {
    const db = auth(actor), t = ref(db,'orphan'), event = doc(collection(t,'activity'));
    const batch = writeBatch(db);
    batch.update(t,{clientUid:owner,updatedAt:serverTimestamp(),updatedBy:actor,lastActivityType:'client',lastActivityId:event.id,...extra});
    batch.set(event,{type:'client',actorUid:actor,actorRole:'admin',at:serverTimestamp(),status:'En proceso',assignedTo:null,clientUid:owner,visitAt:null,cancellationReason:''});
    return batch.commit();
  };
  await assertFails(getDoc(ref(auth('client'),'orphan')));
  await assertFails(reconcile('tech','client'));
  await assertFails(reconcile('admin','otherClient'));
  await assertFails(reconcile('admin','suspended'));
  await assertFails(reconcile('admin','client',{diagnosis:'Cambio ajeno'}));
  await assertFails(updateDoc(ref(auth('admin'),'orphan'),{clientUid:'client',updatedAt:serverTimestamp()}));
  await assertSucceeds(reconcile('admin','client'));
  await assertSucceeds(getDoc(ref(auth('client'),'orphan')));
  await assertFails(getDoc(ref(auth('client2'),'orphan')));
  await assertSucceeds(getDocs(collection(ref(auth('client'),'orphan'),'activity')));
  await assertFails(reconcile('admin','client2'));
});

test('notice receipts are personal and durable, and authors cannot forge notices', async () => {
  const notice = (db) => doc(db,'tenants/acme/inboxes/client/notices/assignment');
  await env.withSecurityRulesDisabled(ctx=>setDoc(notice(ctx.firestore()),{type:'assignment',ticketId:'assigned',createdAt:serverTimestamp(),readAt:null}));
  await assertFails(getDoc(notice(auth('admin'))));
  await assertFails(getDoc(notice(auth('client2'))));
  await assertFails(updateDoc(notice(auth('client')),{type:'status'}));
  await assertSucceeds(updateDoc(notice(auth('client')),{readAt:serverTimestamp()}));
  await assertSucceeds(getDoc(notice(auth('client'))));
  await assertSucceeds(updateDoc(notice(auth('client')),{readAt:null}));
  await assertFails(setDoc(doc(auth('client'),'tenants/acme/inboxes/client/notices/forged'),{type:'status'}));
});

test('the pending feed includes older notices even when one hundred newer notices were read', async () => {
  const feed = db=>collection(db,'tenants/acme/inboxes/client/notices');
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore(), batch=writeBatch(db);
    const opened=Timestamp.fromMillis(10_000);
    const data={type:'assignment',ticketId:'assigned'};
    batch.set(doc(feed(db),'pending'),{...data,createdAt:Timestamp.fromMillis(1),readAt:null});
    for(let i=0;i<100;i++) batch.set(doc(feed(db),'read-'+i),{...data,createdAt:Timestamp.fromMillis(i+2),readAt:opened});
    await batch.commit();
  });
  const unread = db=>query(feed(db),where('readAt','==',null),orderBy('createdAt','desc'),limit(100));
  const snapshot=await assertSucceeds(getDocs(unread(auth('client'))));
  if(snapshot.size!==1 || snapshot.docs[0].id!=='pending') throw Error('Se perdió el aviso pendiente.');
  await assertFails(getDocs(unread(auth('admin'))));
});

test('privacy requests can be reviewed only by a designated operator', async () => {
  const request = db=>doc(db,'users/client/privacyRequests/example');
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'privacyManagers/tech'),{enabled:true}));
  await assertSucceeds(setDoc(request(auth('client')),{type:'deletion',createdAt:serverTimestamp()}));
  await assertFails(getDoc(request(auth('admin'))));
  await assertFails(getDocs(collectionGroup(auth('admin'),'privacyRequests')));
  await assertSucceeds(getDocs(collectionGroup(auth('tech'),'privacyRequests')));
  await assertFails(updateDoc(request(auth('tech')),{status:'resolved',outcome:'erasure-verified',resolvedBy:'tech',resolvedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(request(auth('tech')),{status:'reviewing',reviewedBy:'tech',reviewedAt:serverTimestamp()}));
  await assertFails(updateDoc(request(auth('tech')),{status:'resolved',outcome:'completed',resolvedBy:'tech',resolvedAt:serverTimestamp()}));
  const resolution = {status:'resolved',outcome:'erasure-verified',resolvedBy:'tech',resolvedAt:serverTimestamp()};
  await assertFails(updateDoc(request(auth('tech')),resolution));
  await assertFails(updateDoc(request(auth('tech')),{...resolution,erasureChecks:{account:true,firestore:true,attachments:true,backups:false}}));
  await assertSucceeds(updateDoc(request(auth('tech')),{...resolution,erasureChecks:{account:true,firestore:true,attachments:true,backups:true}}));
  await assertSucceeds(getDoc(request(auth('client'))));
  await assertFails(deleteDoc(request(auth('tech'))));
});
