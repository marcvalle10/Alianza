const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createServer} = require('node:http');
const {chromium} = require('playwright');
const {PDFDocument} = require('../app/node_modules/pdf-lib');
const origin='http://127.0.0.1:8093';
const root=path.resolve('app/dist-v14');
// Requires a fresh local demo-alianza emulator with seed-emulators.mjs. External requests are aborted.
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.ico':'image/x-icon'};
(async () => {
 const server=createServer(async(req,res)=>{
   try {const url=new URL(req.url,origin); const file=path.resolve(root,'.'+(path.extname(url.pathname)?url.pathname:'/index.html'));
   if(!file.startsWith(root+path.sep)) {res.writeHead(404).end();return;}
   res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(await fs.readFile(file));}
   catch {if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(8093,'127.0.0.1',r));
 await fs.mkdir('tmp',{recursive:true});
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try {
 const login=async(role,viewport={width:1440,height:980})=>{
   const context=await browser.newContext({viewport,acceptDownloads:true});
   await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'||r.request().url().startsWith('blob:')||r.request().url().startsWith('data:')?r.continue():r.abort());
   const p=await context.newPage();p.setDefaultTimeout(20000);p.on('dialog',d=>d.accept());p.on('pageerror',e=>console.error('UI',e.message));
   await p.goto(origin);await p.getByLabel('Correo electrónico').fill(role+'@example.test');await p.getByLabel('Contraseña',{exact:false}).first().fill('Demo-Alianza-2026!');await p.getByRole('checkbox',{name:/Entiendo que el acceso/}).check();await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('heading',{name:/^Hola,/}).waitFor();return p;
 };
 const admin=await login('admin'); await admin.screenshot({path:'tmp/v11-dashboard-admin.png',fullPage:true});
 await admin.getByRole('button',{name:'Crear reporte',exact:true}).click();
 await admin.getByLabel('Cuenta del cliente responsable').selectOption('demo-client');
 await admin.getByLabel('Empresa / cliente').fill('Empresa ficticia v1.1');
 await admin.getByLabel('Contacto responsable').fill('Contacto ficticio');
 await admin.getByLabel('Correo electrónico').fill('client@example.test');
 await admin.getByLabel('Equipo / sistema').fill('Equipo de laboratorio');
 await admin.getByLabel('Descripción de la falla, necesidad o alcance solicitado').fill('Reporte administrativo de prueba');
 await admin.getByRole('checkbox',{name:/Revisé la información/}).check();
 await admin.getByRole('button',{name:'Enviar reporte',exact:true}).click();
 await admin.waitForURL(/\/tickets\/[a-zA-Z0-9]{20}$/);
 const id=new URL(admin.url()).pathname.split('/').at(-1);
 await admin.getByLabel('Técnico asignado').selectOption('demo-tech');
 await admin.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await admin.getByText('Cambios guardados en Firebase.').waitFor(); await admin.waitForFunction(()=>document.querySelector('.record-tags .status')?.textContent==='Asignado');
 await admin.getByText('Cambios guardados en Firebase.').waitFor();
 console.log('Creación y asignación OK');
 await admin.getByLabel('Etapa del servicio').selectOption('Programado');
 const visit = new Date(Date.now()+24*3600*1000);
 const pad = n=>String(n).padStart(2,'0');
 const date = [visit.getFullYear(),pad(visit.getMonth()+1),pad(visit.getDate())].join('-')+'T10:00';
 await admin.getByLabel('Visita programada (hora local)').fill(date);
 await admin.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await admin.waitForFunction(()=>document.querySelector('.record-tags .status')?.textContent==='Programado');
 await admin.getByText('Cambios guardados en Firebase.').waitFor();
 const client=await login('client',{width:390,height:844});
 await client.locator('.bottom-nav').getByRole('button',{name:'Avisos',exact:true}).click();
 await client.getByText('Visita actualizada',{exact:true}).waitFor();
 await client.screenshot({path:'tmp/v11-avisos-mobile.png',fullPage:true});
 await client.getByRole('button',{name:'Abrir expediente',exact:true}).first().click();
 await client.waitForFunction(()=>document.querySelector('.record-tags .status')?.textContent==='Programado');
 console.log('Cliente destinatario recibe aviso y consulta expediente OK');
 const tech=await login('technician');
 await tech.getByRole('button',{name:'Agenda',exact:true}).first().click();
 await tech.getByText('Visita programada',{exact:true}).first().waitFor();
 await tech.screenshot({path:'tmp/v11-agenda.png',fullPage:true});
 await tech.getByRole('button',{name:'Abrir expediente',exact:true}).click();
 await tech.getByLabel('Etapa del servicio').selectOption('En proceso');
 await tech.getByLabel('Diagnóstico técnico / causa probable').fill('Diagnóstico ficticio');
 await tech.getByLabel('Detalle del trabajo realizado').fill('Trabajo de laboratorio');
 await tech.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await tech.waitForFunction(()=>document.querySelector('.record-tags .status')?.textContent==='En proceso');
 await tech.getByText('Cambios guardados en Firebase.').waitFor();
 await tech.getByText('Funcionando correctamente',{exact:true}).click();
 await tech.getByText('Correctas',{exact:true}).click();
 await tech.getByLabel('Etapa del servicio').selectOption('Pendiente de conformidad');
 await tech.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await tech.waitForFunction(()=>document.querySelector('.record-tags .status')?.textContent==='Pendiente de conformidad');
 await tech.getByLabel('Tu nombre para la conformidad').fill('Técnico ficticio');
 await tech.getByRole('checkbox',{name:/Confirmo la recepción/}).check();
 await tech.getByRole('button',{name:'Registrar conformidad'}).click();
 await tech.getByText('Conformidad registrada en Firebase.').waitFor();
 await client.getByLabel('Tu nombre para la conformidad').fill('Cliente ficticio');
 await client.getByRole('checkbox',{name:/Confirmo la recepción/}).check();
 await client.getByRole('button',{name:'Registrar conformidad'}).click();
 await client.getByText('Conformidad registrada en Firebase.').waitFor();
 await admin.getByRole('button',{name:'Cerrar expediente',exact:true}).click();
 await admin.waitForFunction(()=>document.querySelector('.record-tags .status')?.textContent==='Concluido');
 await admin.getByRole('heading',{name:'Bitácora del servicio'}).waitFor(); await admin.getByText('Cambio de estado · Concluido',{exact:true}).waitFor(); await admin.getByRole('button',{name:'Generar vista previa'}).click();
 const download=admin.waitForEvent('download');
 await admin.getByRole('link',{name:'Descargar PDF'}).click();
 const saved=await download; const pdf=await PDFDocument.load(await fs.readFile(await saved.path()));
 assert.equal(pdf.getPageCount(),4);
 await admin.screenshot({path:'tmp/v11-expediente-cerrado.png',fullPage:false});
 console.log('Conformidades, cierre administrativo, historial y PDF de cuatro páginas OK');
 } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
