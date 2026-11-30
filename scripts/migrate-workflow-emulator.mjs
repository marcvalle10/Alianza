import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

// This first version of the migration deliberately runs ONLY against loopback emulator.
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
  throw new Error('Ejecuta únicamente con FIRESTORE_EMULATOR_HOST=127.0.0.1:8080.');
}
const mode = process.argv[2];
if (!['--check','--apply'].includes(mode)) throw new Error('Usa --check o --apply.');
initializeApp({projectId:'demo-alianza'});
const db = getFirestore();
const all = await db.collectionGroup('tickets').get();
let pending = 0, unresolved = 0, migrated = 0;
for (const snapshot of all.docs) {
  if (snapshot.data().workflowVersion === 2) continue;
  pending++;
  const ticket = snapshot.data();
  const tenant = snapshot.ref.parent.parent;
  if (!tenant || ticket.tenantId !== tenant.id) throw new Error('Expediente con empresa inconsistente.');
  const canonical = await tenant.collection('members').doc(ticket.createdBy).get();
  const legacy = await db.doc('users/' + ticket.createdBy).get();
  const isClient = canonical.exists ? canonical.data()?.active === true && canonical.data()?.role === 'client'
    : legacy.data()?.tenantId === tenant.id && legacy.data()?.role === 'client';
  const clientUid = isClient ? ticket.createdBy : null;
  if (!clientUid) unresolved++;
  if (mode === '--apply') {
    await snapshot.ref.update({
      workflowVersion: 2, clientUid, visitAt: null, cancellationReason: '',
      status: ticket.status === 'Pendiente' && ticket.assignedTo ? 'Asignado' : ticket.status,
    }, {lastUpdateTime:snapshot.updateTime});
    migrated++;
  }
}
console.log(JSON.stringify({total:all.size,pending,unresolved,migrated}));
