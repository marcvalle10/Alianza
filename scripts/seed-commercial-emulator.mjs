import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithEmailAndPassword} from 'firebase/auth';
import {getFunctions,connectFunctionsEmulator,httpsCallable} from 'firebase/functions';

// The sample operations run through the same backend as real UI actions and are idempotent.
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8084'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9095')throw Error('Solo emuladores v1.4.');
const projectId='demo-alianza-v14';
const apps=[];
async function session(role){
 const app=initializeApp({apiKey:'demo-api-key',projectId,appId:'seed-'+role},'seed-'+role);apps.push(app);
 const auth=getAuth(app);connectAuthEmulator(auth,'http://127.0.0.1:9095',{disableWarnings:true});await signInWithEmailAndPassword(auth,role+'@example.test','Demo-Alianza-2026!');
 const f=getFunctions(app,'us-central1');connectFunctionsEmulator(f,'127.0.0.1',5005);
 const command=httpsCallable(f,'commercialCommand',{timeout:40000});
 return async(action,payload,operationId)=>(await command({tenantId:'empresa-demo',operationId:'seed-v14-'+operationId,action,payload})).data;
}
try{
 const admin=await session('admin'),client=await session('client'),tech=await session('technician');
 const products=[
  ['cable','CAB-UTP','Cable de red de prueba','material','metro',2500],
  ['conector','CON-RJ45','Conector de red','material','pieza',1800],
  ['soporte','EQU-SW','Conmutador de laboratorio','material','pieza',230000],
  ['instalacion','SER-INST','Instalación y configuración','service','servicio',350000]
 ];
 const ids={};
 for(const [key,sku,name,kind,unit,priceCents]of products)ids[key]=(await admin('saveProduct',{sku,name,description:'Artículo ficticio de demostración.',kind,unit,priceCents,active:true},'product-'+key)).id;
 await admin('receiveStock',{productId:ids.cable,quantityMilli:150000,unitCostCents:1400,note:'Entrada de almacén ficticia.'},'receipt-cable');
 await admin('receiveStock',{productId:ids.conector,quantityMilli:100000,unitCostCents:850,note:'Entrada de almacén ficticia.'},'receipt-conector');
 await admin('receiveStock',{productId:ids.soporte,quantityMilli:8000,unitCostCents:155000,note:'Entrada de almacén ficticia.'},'receipt-soporte');
 const q1=await admin('saveQuote',{scopeType:'project',scopeId:'demo-modernizacion',title:'Propuesta de modernización de red',notes:'Alcance ficticio: suministro e instalación. Importes en MXN.',taxBps:1600,lines:[
   {productId:ids.cable,quantityMilli:45000},{productId:ids.conector,quantityMilli:12000},{productId:ids.soporte,quantityMilli:1000},{productId:ids.instalacion,quantityMilli:1000}
 ]},'quote-modernizacion');
 await admin('sendQuote',{quoteId:q1.id,expectedRevision:1},'send-modernizacion');
 await client('decideQuote',{quoteId:q1.id,expectedRevision:2,expectedTotalCents:q1.totalCents,decision:'approved',confirm:true,note:'Autorización ficticia de demostración.'},'approve-modernizacion');
 const q2=await admin('saveQuote',{scopeType:'project',scopeId:'demo-ampliacion',title:'Propuesta de ampliación',notes:'Ejemplo pendiente de autorización.',taxBps:1600,lines:[{productId:ids.cable,quantityMilli:30000},{productId:ids.instalacion,quantityMilli:1000}]},'quote-ampliacion');
 await admin('sendQuote',{quoteId:q2.id,expectedRevision:1},'send-ampliacion');
 await tech('consumeStock',{ticketId:'catalog-demo-instalacion',productId:ids.cable,quantityMilli:20000,note:'Material ficticio utilizado.'},'consume-cable');
 await tech('consumeStock',{ticketId:'catalog-demo-instalacion',productId:ids.conector,quantityMilli:6000,note:'Material ficticio utilizado.'},'consume-conector');
 await tech('consumeStock',{ticketId:'catalog-demo-instalacion',productId:ids.soporte,quantityMilli:1000,note:'Material ficticio utilizado.'},'consume-equipo');
 await admin('recordExpense',{ticketId:'catalog-demo-instalacion',category:'labor',amountCents:65000,note:'Mano de obra ficticia.'},'expense-labor');
 await admin('recordExpense',{ticketId:'catalog-demo-instalacion',category:'travel',amountCents:7500,note:'Traslado ficticio.'},'expense-travel');
 console.log('Comercio v1.4 listo: 4 productos, 3 entradas, 2 cotizaciones (aprobada y pendiente), 3 consumos y 2 gastos de ejemplo.');
}finally{await Promise.all(apps.map(a=>deleteApp(a)));}
