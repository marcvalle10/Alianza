import { initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';

// Fictitious catalog only; never connect this script to cloud Firestore.
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
  throw new Error('Configura FIRESTORE_EMULATOR_HOST en 127.0.0.1:puerto. Este catálogo solo es de demostración.');
}
initializeApp({ projectId: 'demo-alianza' });
const db=getFirestore(), tenantId='empresa-demo', clientUid='demo-client', leadUid='demo-tech', actor='demo-admin';
const tenant=db.doc('tenants/'+tenantId);
for(const uid of [clientUid,leadUid,actor]){
  if(!(await tenant.collection('members').doc(uid).get()).data()?.active) throw new Error('Ejecuta primero scripts/seed-emulators.mjs.');
}
const stamp=()=>FieldValue.serverTimestamp();
const base=name=>({tenantId,clientUid,name,createdAt:stamp(),updatedAt:stamp(),updatedBy:actor});
async function create(kind,id,data) {
  const ref=tenant.collection(kind).doc(id);
  if (!(await ref.get()).exists) await ref.create(data);
}
await create('clients',clientUid,{...base('Cliente de laboratorio ficticio'),contact:'Contacto de prueba',email:'client@example.test',phone:'',active:true});
await create('sites','demo-centro',{...base('Sucursal Centro · demostración'),address:'Domicilio ficticio Centro',department:'Tecnologías de información',contact:'Contacto de prueba',active:true});
await create('sites','demo-norte',{...base('Sucursal Norte · demostración'),address:'Domicilio ficticio Norte',department:'Operaciones',contact:'Contacto de prueba',active:true});
const equipment=[
 ['demo-switch','demo-centro','Conmutador de red','Marca de prueba','Modelo Lab','LAB-001','Área de sistemas'],
 ['demo-cctv','demo-centro','Sistema de videovigilancia','Marca de prueba','Modelo Cam','LAB-002','Área de acceso'],
 ['demo-ap','demo-norte','Punto de acceso inalámbrico','Marca de prueba','Modelo AP','LAB-003','Laboratorio']
];
for(const [id,siteId,name,brand,model,serial,location] of equipment) await create('assets',id,{...base(name),siteId,brand,model,serial,location,notes:'Equipo ficticio para pruebas de historial de servicios.',active:true});
const now=Date.now(), when=days=>Timestamp.fromMillis(now+days*86400000);
await create('projects','demo-modernizacion',{...base('Modernización de red · demostración'),siteId:'demo-centro',description:'Instalación, puesta en marcha y validación de infraestructura ficticia.',leadUid,status:'En curso',startAt:when(-2),dueAt:when(14)});
await create('projects','demo-ampliacion',{...base('Ampliación de conectividad · demostración'),siteId:'demo-norte',description:'Levantamiento y ampliación del laboratorio de conectividad.',leadUid,status:'Planeado',startAt:when(2),dueAt:when(25)});
for(const [id,status,priority,assetId,projectId,description,days] of [
 ['levantamiento','Concluido','Normal','demo-switch','demo-modernizacion','Levantamiento de infraestructura de prueba.',null],
 ['instalacion','En proceso','Alta','demo-switch','demo-modernizacion','Instalación del equipo de demostración.',null],
 ['pruebas','Pendiente','Urgente','demo-cctv','demo-modernizacion','Revisión funcional del sistema ficticio.',null],
 ['visita','Programado','Alta','demo-ap','demo-ampliacion','Visita programada al laboratorio de prueba.',1],
 ['seguimiento','Requiere seguimiento','Normal','demo-cctv','demo-modernizacion','Validación posterior a la instalación ficticia.',2],
 ['material','En espera de material','Normal','demo-ap','demo-ampliacion','Material de práctica pendiente.',null]
]){
 const ref=tenant.collection('tickets').doc('catalog-demo-'+id);
 if((await ref.get()).exists)continue;
 const row=equipment.find(a=>a[0]===assetId),siteId=row[1], assignedTo=status==='Pendiente'?null:leadUid, visitAt=days?when(days):null;
 const links={siteId,assetId,projectId};
 const request={company:'Cliente de laboratorio ficticio',rfc:'',order:'',contact:'Contacto de prueba',phone:'',email:'client@example.test',address:siteId==='demo-centro'?'Domicilio ficticio Centro':'Domicilio ficticio Norte',department:'Laboratorio',location:'',equipment:row[2],brand:row[3],model:row[4],serial:row[5],quantity:'1',equipmentLocation:row[6],description,priority,serviceType:'Soporte'};
 const closed=status==='Concluido',type=visitAt?'schedule':assignedTo?'assignment':'created';
 const batch=db.batch();
 batch.create(ref,{tenantId,clientUid,createdBy:actor,assignedTo,status,request,links,workflowVersion:2,
   diagnosis:closed?'Inspección de prueba.':'',workDetail:closed?'Trabajo ficticio terminado.':'',result:closed?'Funcionando correctamente':'',finalTests:closed?'Correctas':'',testReason:'',
   createdAt:stamp(),updatedAt:stamp(),updatedBy:actor,visitAt,completedAt:closed?stamp():null,cancellationReason:'',lastActivityId:'demo-fixture',lastActivityType:type});
 batch.create(ref.collection('activity').doc('demo-fixture'),{type,actorUid:actor,actorRole:'admin',at:stamp(),status,assignedTo,clientUid,visitAt,cancellationReason:'',links});
 if(closed)for(const [party,uid,name] of [['client',clientUid,'Cliente ficticio'],['provider',leadUid,'Técnico ficticio']]) batch.create(ref.collection('conformities').doc(party),{uid,name,acceptedAt:stamp(),termsVersion:'service-v1'});
 await batch.commit();
}
console.log('Catálogo local listo: 1 cliente, 2 sucursales, 3 equipos, 2 proyectos y 6 expedientes ficticios de catálogo (sin sobrescribir existentes).');
