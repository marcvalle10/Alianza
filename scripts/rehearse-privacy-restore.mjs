import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join, resolve } from 'node:path';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { getFirestore as adminFirestore, FieldValue } from 'firebase-admin/firestore';
import { getStorage as adminStorage } from 'firebase-admin/storage';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocFromServer, getFirestore, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { connectStorageEmulator, getBytes, getStorage, ref } from 'firebase/storage';

// This rehearsal only works with its synthetic project and dedicated loopback ports.
const projectId = 'demo-alianza-privacy';
const storageBucket = projectId + '.appspot.com';
const host = '127.0.0.1';
const ports = { auth: 9076, firestore: 8076, storage: 9176, hub: 4476, logging: 4576 };
const uid = 'fixture-baja';
const operatorUid = 'fixture-operador';
const controlUid = 'fixture-otra-cuenta';
const tenant = 'privacidad';
const otherTenant = 'privacidad-sucursal';
const userPath = 'users/' + uid;
const folio = userPath + '/privacyRequests/fixture-solicitud';
const service = 'tenants/' + tenant + '/tickets/fixture-compartido';
const controlService = 'tenants/' + tenant + '/tickets/fixture-ajeno';
const photos = [service + '/before', service + '/evidence/before/fixture-uno', service + '/evidence/after/fixture-dos'];
const controlPhoto = controlService + '/before';
const password = 'Solo-Ficticio-2026!';
const proof = { account:true, firestore:true, attachments:true, backups:true };
const bytes = Buffer.from([255, 216, 255, 217]);
const phase = process.argv[2];
const cli = resolve('node_modules/firebase-tools/lib/bin/firebase.js');
const childEnv = { ...process.env, CI: 'true' };
const authNotFound = { code: 'auth/user-not-found' };

async function firebase(args) {
  const status = await new Promise((resolveExit, reject) => {
    const process = spawn(processExec, [cli, ...args], { env:childEnv, stdio:'inherit' });
    process.once('error',reject);
    process.once('close',resolveExit);
  });
  assert.equal(status,0,'Firebase CLI debe terminar correctamente.');
}

const processExec = process.execPath;
const fixtureDir = process.env.ALIANZA_PRIVACY_FIXTURE;
const emulatorConfig = directory => ['--project', projectId, '--config', join(directory,'firebase.json')];
const stages = directory => ['emulators:exec','--only','auth,firestore,storage',...emulatorConfig(directory)];

if (!phase) {
  const folder = resolve('tmp');
  await mkdir(folder,{recursive:true});
  const directory = await mkdtemp(join(folder,'privacy-rehearsal-'));
  childEnv.ALIANZA_PRIVACY_FIXTURE = directory;
  const pathKey = Object.keys(childEnv).find(key=>key.toLowerCase() === 'path') ?? 'PATH';
  childEnv[pathKey] = dirname(processExec) + delimiter + (childEnv[pathKey] ?? '');
  const configuration = {
    firestore: { rules:'firestore.rules', indexes:'firestore.indexes.json' },
    storage: { rules:'storage.rules' },
    emulators: {
      ...Object.fromEntries(Object.entries(ports).map(([name,port])=>[name,{host,port}])),
      firestore: {host,port:ports.firestore,websocketPort:9166},
      ui:{enabled:false},singleProjectMode:true,
    },
  };
  await Promise.all(['firestore.rules','firestore.indexes.json','storage.rules']
    .map(file=>copyFile(file,join(directory,file))));
  await writeFile(join(directory,'firebase.json'),JSON.stringify(configuration));
  await firebase([...stages(directory),'node scripts/rehearse-privacy-restore.mjs original']);
  await firebase([...stages(directory),'--import',join(directory,'before'),'node scripts/rehearse-privacy-restore.mjs restored']);
  console.log('Baja y restauración verificadas en Authentication, Firestore y Storage.');
} else {
  assert.ok(['original','restored'].includes(phase));
  assert.ok(fixtureDir?.startsWith(resolve('tmp','privacy-rehearsal-')),'Ejecuta el simulacro desde la raíz del repositorio.');
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  for (const [name,port] of Object.entries({
    FIREBASE_AUTH_EMULATOR_HOST:ports.auth,FIRESTORE_EMULATOR_HOST:ports.firestore,FIREBASE_STORAGE_EMULATOR_HOST:ports.storage,
  })) assert.equal(process.env[name],host+':'+port);
  const admin = initializeAdmin({projectId,storageBucket});
  const auth = adminAuth(admin), db = adminFirestore(admin), bucket = adminStorage(admin).bucket();
  const apps = [];
  const email = id=>id+'@example.test';
  const tenantMember = (company,id)=>'tenants/'+company+'/members/'+id;
  const mirror = company=>userPath+'/memberships/'+company;
  const inbox = company=>'tenants/'+company+'/inboxes/'+uid;

  async function login(id) {
    const app = initializeApp({projectId,storageBucket,apiKey:'emulator'},id+'-'+apps.length);
    apps.push(app);
    const clientAuth = getAuth(app);
    connectAuthEmulator(clientAuth,'http://'+host+':'+ports.auth,{disableWarnings:true});
    const clientDb = getFirestore(app);
    connectFirestoreEmulator(clientDb,host,ports.firestore);
    const clientStorage = getStorage(app);
    connectStorageEmulator(clientStorage,host,ports.storage);
    await signInWithEmailAndPassword(clientAuth,email(id),password);
    return {db:clientDb,storage:clientStorage,auth:clientAuth};
  }

  async function seed() {
    for(const id of [uid,operatorUid,controlUid]){
      await auth.createUser({uid:id,email:email(id),emailVerified:true,password});
    }
    const batch = db.batch();
    for(const [company,id] of [[tenant,uid],[otherTenant,uid],[tenant,operatorUid],[tenant,controlUid]]) {
      const role = id === operatorUid ? 'admin' : 'client';
      const member = {tenantId:company,role,active:true,name:id};
      batch.set(db.doc('tenants/'+company),{name:'Empresa ficticia'});
      batch.set(db.doc(tenantMember(company,id)),member);
      batch.set(db.doc('users/'+id+'/memberships/'+company),member);
    }
    batch.set(db.doc(userPath),{tenantId:tenant,role:'client',name:'Persona de prueba'});
    batch.set(db.doc('privacyManagers/'+operatorUid),{active:true});
    batch.set(db.doc('tenants/'+tenant+'/clients/'+uid),{clientUid:uid,name:'Persona de prueba',email:email(uid)});
    batch.set(db.doc(inbox(tenant)+'/notices/fixture'),{type:'schedule',readAt:null});
    batch.set(db.doc(service),{
      tenantId:tenant,clientUid:uid,createdBy:uid,status:'Concluido',workflowVersion:2,
      request:{contact:'Persona de prueba',email:email(uid),phone:'5550000000',equipment:'Equipo a conservar'},
    });
    batch.set(db.doc(controlService),{tenantId:tenant,createdBy:controlUid,clientUid:controlUid,status:'Concluido'});
    await batch.commit();
    await Promise.all([...photos,controlPhoto].map(path=>bucket.file(path).save(bytes,{resumable:false,contentType:'image/jpeg'})));
  }

  async function checkBlocked(client) {
    await assert.rejects(getDocFromServer(doc(client.db,service)),{code:'permission-denied'});
    await assert.rejects(getBytes(ref(client.storage,photos[0])),{code:'storage/unauthorized'});
    await assert.rejects(setDoc(doc(client.db,userPath+'/privacyRequests/fixture-intento'),{
      type:'access',createdAt:serverTimestamp(),
    }),{code:'permission-denied'});
  }

  async function applyOffboarding(ledger,client) {
    assert.deepEqual(ledger,{uid,folio,photos,service,companies:[tenant,otherTenant]});
    const user = await auth.getUser(uid).catch(error=>{
      if(error.code !== authNotFound.code) throw error;
      return null;
    });

    // Storage uses the canonical tenant membership and Firestore also supports legacy accounts.
    const block = db.batch();
    block.set(db.doc('blockedAccounts/'+uid),{blockedAt:FieldValue.serverTimestamp()},{merge:true});
    for(const company of ledger.companies){
      for(const path of [tenantMember(company,uid),mirror(company)]) {
        block.set(db.doc(path),{tenantId:company,active:false},{merge:true});
      }
    }
    await block.commit();
    if(user){
      await auth.updateUser(uid,{disabled:true});
      await auth.revokeRefreshTokens(uid);
      await checkBlocked(client);
      await assert.rejects(signInWithEmailAndPassword(client.auth,email(uid),password),{code:'auth/user-disabled'});
      await auth.deleteUser(uid);
    }

    const scrub = db.batch();
    scrub.delete(db.doc(userPath));
    scrub.delete(db.doc('alianzaAdmins/'+uid));
    scrub.delete(db.doc('privacyManagers/'+uid));
    scrub.delete(db.doc('tenants/'+tenant+'/clients/'+uid));
    for(const company of ledger.companies){
      scrub.delete(db.doc(tenantMember(company,uid)));
      scrub.delete(db.doc(mirror(company)));
    }
    scrub.update(db.doc(ledger.service),{
      createdBy:null,clientUid:null,'request.contact':'','request.email':'','request.phone':'',
    });
    await scrub.commit();
    await Promise.all([
      ...ledger.companies.map(company=>db.recursiveDelete(db.doc(inbox(company)))),
      ...ledger.photos.map(path=>bucket.file(path).delete({ignoreNotFound:true})),
    ]);
  }

  async function verifyErasure(operator,client) {
    await assert.rejects(auth.getUser(uid),authNotFound);
    const removed = [userPath,tenantMember(tenant,uid),tenantMember(otherTenant,uid),mirror(tenant),mirror(otherTenant),
      'tenants/'+tenant+'/clients/'+uid,inbox(tenant)+'/notices/fixture'];
    for (const record of await db.getAll(...removed.map(path=>db.doc(path)))) assert.equal(record.exists,false,record.ref.path);
    const {clientUid,createdBy,request}=(await db.doc(service).get()).data();
    assert.equal(clientUid,null);
    assert.equal(createdBy,null);
    assert.deepEqual(request,{contact:'',email:'',phone:'',equipment:'Equipo a conservar'});
    await checkBlocked(client);
    for (const path of photos) assert.equal((await bucket.file(path).exists())[0],false,path);
    const control = await login(controlUid);
    assert.equal((await getDocFromServer(doc(control.db,controlService))).exists(),true);
    assert.deepEqual(Buffer.from(await getBytes(ref(control.storage,controlPhoto))),bytes);

    const resolution=doc(operator.db,folio);
    const decision=(await getDocFromServer(resolution)).data();
    if(decision.status === 'reviewing') {
      await updateDoc(resolution,{status:'resolved',resolvedAt:serverTimestamp(),resolvedBy:operatorUid,
        outcome:'erasure-verified',erasureChecks:proof});
    }
    assert.deepEqual((await getDocFromServer(resolution)).data().erasureChecks,proof);
  }

  try {
    if(phase === 'original') await seed();
    const client = await login(uid), operator = await login(operatorUid);
    if(phase === 'original'){
      await setDoc(doc(client.db,folio),{type:'deletion',createdAt:serverTimestamp()});
      await updateDoc(doc(operator.db,folio),{status:'reviewing',reviewedAt:serverTimestamp(),reviewedBy:operatorUid});
    }
    assert.equal((await getDocFromServer(doc(client.db,service))).exists(),true);
    assert.equal((await getDocFromServer(doc(client.db,folio))).data().status,'reviewing');
    assert.equal((await db.doc(mirror(otherTenant)).get()).exists,true);
    assert.deepEqual(Buffer.from(await getBytes(ref(client.storage,photos[0]))),bytes);
    const ledgerFile=join(fixtureDir,'erasures.json');
    if(phase === 'original'){
      await firebase(['emulators:export',join(fixtureDir,'before'),...emulatorConfig(fixtureDir)]);
      await writeFile(ledgerFile,JSON.stringify({uid,folio,photos,service,companies:[tenant,otherTenant]}),{flag:'wx'});
    }
    const ledger=JSON.parse(await readFile(ledgerFile,'utf8'));
    await applyOffboarding(ledger,client);
    await verifyErasure(operator,client);
    if(phase === 'restored'){
      await applyOffboarding(ledger,client);
      await verifyErasure(operator,client);
      console.log('Copia previa importada, baja reaplicada dos veces y cuenta ajena intacta.');
    } else console.log('Baja original comprobada con sesión previa, archivos, perfil, membresías y folio.');
  } finally {
    await Promise.all(apps.map(deleteApp));
    await db.terminate();
    await deleteAdmin(admin);
  }
}
