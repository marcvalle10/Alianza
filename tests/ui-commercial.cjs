const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createServer}=require('node:http');
const {randomUUID}=require('node:crypto');
const {chromium}=require('playwright');
const {PDFDocument}=require('../app/node_modules/pdf-lib');
const root=path.resolve('app/dist-v17'),origin='http://127.0.0.1:8095';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.ico':'image/x-icon'};
async function run(){
 const server=createServer(async(req,res)=>{
  try{const url=new URL(req.url,origin),file=path.resolve(root,'.'+(path.extname(url.pathname)?url.pathname:'/index.html'));if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(data);}
  catch{if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(8095,'127.0.0.1',r));await fs.mkdir('tmp',{recursive:true});
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  async function login(role,viewport={width:1440,height:980}){
   const context=await browser.newContext({viewport,acceptDownloads:true});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'||r.request().url().startsWith('data:')||r.request().url().startsWith('blob:')?r.continue():r.abort());
   const p=await context.newPage();p.setDefaultTimeout(45000);p.on('pageerror',e=>console.error('UI',e.message));p.on('dialog',d=>d.accept());
   await p.goto(origin);await p.getByLabel('Correo electrónico').fill(role+'@example.test');await p.getByLabel('Contraseña',{exact:false}).first().fill('Demo-Alianza-2026!');await p.getByRole('checkbox',{name:/Entiendo que el acceso/}).check();await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('heading',{name:/Hola,/}).waitFor();return p;
  }
  const main=p=>p.getByRole('main'),btn=(p,name)=>main(p).getByRole('button',{name,exact:typeof name==='string'});
  const msg=(p,text)=>main(p).getByText(text,{exact:true}).waitFor();
  const choose=async(p,label,option)=>{await main(p).getByRole('button',{name:new RegExp('^'+label+':')}).click();await btn(p,option).click();};
  const admin=await login('admin');await admin.locator('.sidebar').getByRole('button',{name:'Gestión comercial',exact:true}).click();
  async function product(sku,name,price,service=false){
   await btn(admin,'Nuevo producto').click();await main(admin).getByLabel('SKU').fill(sku);await main(admin).getByLabel('Nombre del producto').fill(name);await main(admin).getByLabel('Precio de venta unitario (MXN, sin IVA)').fill(price);
   if(service){await choose(admin,'Tipo','Servicio / mano de obra');await choose(admin,'Unidad','servicio');}
   await btn(admin,'Guardar producto').click();await msg(admin,'Producto guardado.');await btn(admin,'Editar · '+name).waitFor();
  }
  const suffix=randomUUID().slice(0,6).toUpperCase(), material='REF-UI-'+suffix, service='SERV-UI-'+suffix;
  const materialLabel=material+' · Refacción de prueba', serviceLabel=service+' · Instalación de prueba';
  const materialOption=new RegExp('^'+materialLabel);
  await product(material,'Refacción de prueba '+suffix,'200');await product(service,'Instalación de prueba '+suffix,'400',true);
  await btn(admin,'Inventario').click();await choose(admin,'Material',materialOption);await main(admin).getByLabel('Cantidad de entrada').fill('10');await main(admin).getByLabel('Costo unitario de compra (MXN, sin IVA)').fill('100');await btn(admin,'Registrar entrada').click();await msg(admin,'Entrada registrada y existencias actualizadas.');
  await main(admin).getByText('10 pieza',{exact:true}).waitFor();console.log('Productos y entrada de almacén por interfaz OK.');
  const quoteTitle='Propuesta comercial de prueba '+suffix;
  await btn(admin,'Cotizaciones').click();await btn(admin,'Nueva cotización').click();await choose(admin,'Seleccionar proyecto',/^Modernización de red · demostración/);
  await main(admin).getByLabel('Título de cotización').fill(quoteTitle);
  await choose(admin,'Producto de partida 1',materialLabel+' '+suffix);await main(admin).getByLabel('Cantidad partida 1').fill('2');
  await btn(admin,'Agregar partida').click();await choose(admin,'Producto de partida 2',serviceLabel+' '+suffix);await main(admin).getByLabel('Condiciones de cotización').fill('Material e instalación. Datos ficticios para validación.');
  await main(admin).getByText('$928.00',{exact:true}).waitFor();
  await btn(admin,'Guardar borrador').click();await msg(admin,'Borrador guardado con totales verificados.');await btn(admin,'Enviar al cliente').click();await msg(admin,'Cotización enviada. Ya no se puede modificar.');
  const client=await login('client',{width:390,height:844});
  const action=main(client).getByText(quoteTitle,{exact:true}).locator('..').getByRole('button',{name:'Ver cotización pendiente',exact:true});
  await action.click();await client.waitForURL(/\/commercial\?.*quoteId=/);
  await main(client).getByText(quoteTitle,{exact:true}).waitFor();
  await main(client).getByText('$928.00',{exact:true}).waitFor();
  const confirm=main(client).getByLabel('Confirmo que revisé la cotización');
  await confirm.click();await btn(client,'Aprobar cotización').click();await msg(client,'Cotización aprobada.');
  await main(admin).getByText('Aprobada',{exact:true}).waitFor();
  await admin.evaluate(()=>document.querySelector('.app-shell')?.scrollTo(0,0));await admin.screenshot({path:'tmp/v14-quote-approved.png',fullPage:false});
  const downloaded=admin.waitForEvent('download');await btn(admin,'Descargar cotización PDF').click();const download=await downloaded;await download.saveAs('tmp/v14-cotizacion-prueba.pdf');
  const pdf=await PDFDocument.load(await fs.readFile('tmp/v14-cotizacion-prueba.pdf'));assert.ok(pdf.getPageCount()>=1);
  console.log('Cotización calculada, enviada, aprobada por cliente y PDF descargado.');
  await btn(admin,'Inventario').click();
  await btn(admin,'Reservar material · '+quoteTitle).click();
  await msg(admin,'Material reservado.');
  await main(admin).getByText('Disponible 8 · Reservado 2 pieza',{exact:true}).waitFor();
  const tech=await login('technician');await tech.locator('.sidebar').getByRole('button',{name:'Materiales e inventario',exact:true}).click();
  await choose(tech,'Ticket de servicio',/catalog-demo-instalacion/);await choose(tech,'Material a consumir',materialOption);await main(tech).getByLabel('Cantidad utilizada').fill('2');
  await btn(tech,'Registrar consumo').click();await msg(tech,'Consumo registrado en almacén y expediente.');await main(tech).getByText('Consumo · 2 pieza',{exact:true}).waitFor();
  await btn(admin,'Presupuesto').click();await choose(admin,'Seleccionar proyecto',/^Modernización de red · demostración/);
  await choose(admin,'Ticket para gasto',/catalog-demo-instalacion/);await main(admin).getByLabel('Costo real (MXN, sin IVA)').fill('50');await main(admin).getByLabel('Descripción del gasto').fill('Mano de obra ficticia');await btn(admin,'Registrar gasto real').click();await msg(admin,'Gasto real registrado.');
  await main(admin).getByText('$250.00',{exact:true}).waitFor();await main(admin).getByText('Diferencia neta presupuesto − costo: $550.00',{exact:true}).waitFor();
  await admin.evaluate(()=>document.querySelector('.app-shell')?.scrollTo(0,0));await admin.screenshot({path:'tmp/v14-budget.png',fullPage:false});
  console.log('Materiales y gasto real: $250; diferencia neta frente a presupuesto $800 = $550.');
  await btn(admin,'Inventario').click();await main(admin).getByText('8 pieza',{exact:true}).waitFor();
  await main(admin).getByText('Disponible 8 · Reservado 0 pieza',{exact:true}).waitFor();
  await main(admin).getByText('Surtido completo',{exact:true}).waitFor();
  console.log('Existencias actualizadas a 8 piezas.');
 }finally{await browser.close();server.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
