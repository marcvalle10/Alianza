const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { createHash } = require('node:crypto');
const { MAX_MILLI, MAX_CENTS, MAX_LINES, safeInt, totals, lineTotal, averageCost } = require('./money.cjs');

initializeApp();
const db = getFirestore();
const serverTime = () => FieldValue.serverTimestamp();
const noticeRef = (tenant, uid, key) => tenant.collection('inboxes').doc(uid).collection('notices').doc(key);

exports.publishTicketNotice = onDocumentCreated({
  document: 'tenants/{tenantId}/tickets/{ticketId}/activity/{eventId}',
  region: 'us-central1',
  maxInstances: 5,
  retry: true,
}, async event => {
  const entry = event.data?.data();
  if (!entry || !['assignment', 'schedule', 'status', 'client'].includes(entry.type)) return;
  const { tenantId, ticketId, eventId } = event.params;
  const tenant = db.collection('tenants').doc(tenantId);
  await db.runTransaction(async tx => {
    const ticket = (await tx.get(tenant.collection('tickets').doc(ticketId))).data();
    if (!ticket) return;
    const recipients = new Set([entry.clientUid, entry.assignedTo, ticket.createdBy]);
    const pending = [];
    for (const uid of recipients) {
      if (!uid || uid === entry.actorUid) continue;
      const member = await membership(tx, tenant, uid);
      const allowed = member?.role === 'admin' || (member?.role === 'client' && ticket.clientUid === uid)
        || (member?.role === 'technician' && ticket.assignedTo === uid);
      if (!allowed) continue;
      const ref = noticeRef(tenant, uid, 'ticket_' + ticketId + '_' + eventId);
      if (!(await tx.get(ref)).exists) pending.push(ref);
    }
    for (const ref of pending) tx.create(ref, {
      type: entry.type, ticketId, createdAt: entry.at, readAt: null,
    });
  });
});
const fail=(code,message)=>{throw new HttpsError(code,message);};
function object(value,label='Datos'){
  if (!value || typeof value!=='object'||Array.isArray(value)) fail('invalid-argument',label+' inválidos.');
  return value;
}
function id(value,label='Identificador'){
  if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) fail('invalid-argument',label+' inválido.');
  return value;
}
function text(value,max,label,required=false){
  if(typeof value!=='string')fail('invalid-argument',label+' inválido.');
  const s=value.trim();
  if(s.length>max||(required&&!s))fail('invalid-argument',label+': '+(required?'obligatorio y ':'')+'máximo '+max+' caracteres.');
  return s;
}
function int(value,min,max,label){try{return safeInt(value,min,max,label);}catch(e){fail('invalid-argument',e.message);}}
function requireRole(role,allowed){if(!allowed.includes(role))fail('permission-denied','Tu rol no permite esta operación.');}
function snapshot(s, label){if(!s.exists)fail('not-found',label+' no disponible.');return s.data();}
function collection(tenant,kind){return tenant.collection(kind);}
async function membership(tx,tenant,uid){
  if((await tx.get(db.collection('blockedAccounts').doc(uid))).exists)return null;
  const canonical=await tx.get(tenant.collection('members').doc(uid));
  if(canonical.exists){
    const data=canonical.data();
    return data.active===true&&data.tenantId===tenant.id?data:null;
  }
  const legacy=await tx.get(db.collection('users').doc(uid));
  return legacy.exists&&legacy.data().tenantId===tenant.id?legacy.data():null;
}
function revision(data,expected){if(data.revision!==int(expected,1,1_000_000,'Versión'))fail('aborted','El registro cambió. Vuelve a consultarlo.');}
function openTicket(ticket){return !['Concluido','Cancelado','Pendiente de conformidad'].includes(ticket.status);}
async function ticketFor(tx,tenant,ticketId,actor,role,open=true){
  const ref=tenant.collection('tickets').doc(id(ticketId,'Ticket'));
  const ticket=snapshot(await tx.get(ref),'Ticket');
  if(ticket.tenantId!==tenant.id||!ticket.clientUid)fail('failed-precondition','El ticket debe tener un cliente responsable.');
  if(role==='technician'&&ticket.assignedTo!==actor)fail('permission-denied','Solo el técnico asignado puede registrar el material.');
  if(open&&!openTicket(ticket))fail('failed-precondition','El expediente no está abierto para movimientos comerciales.');
  return {ticket,ref,projectId:ticket.links?.projectId||null};
}
async function scopeFor(tx,tenant,scopeType,scopeId){
  id(scopeId,'Referencia');
  if(scopeType==='ticket'){
    const {ticket}=await ticketFor(tx,tenant,scopeId,'','admin');
    return {clientUid:ticket.clientUid,scopeName:ticket.request?.equipment||scopeId};
  }
  if(scopeType==='project'){
    const project=snapshot(await tx.get(tenant.collection('projects').doc(scopeId)),'Proyecto');
    if(project.tenantId!==tenant.id||!project.clientUid||['Finalizado','Cancelado'].includes(project.status))fail('failed-precondition','El proyecto no está abierto.');
    return {clientUid:project.clientUid,scopeName:project.name};
  }
  fail('invalid-argument','Selecciona un proyecto o un ticket.');
}
async function clientFor(tx,tenant,uid){
  const member=await membership(tx,tenant,id(uid,'Cliente'));
  if(member?.role!=='client')fail('failed-precondition','El cliente no tiene acceso activo.');
  const profile=await tx.get(tenant.collection('clients').doc(uid));
  return profile.exists?profile.data().name:member.name||'Cliente';
}
function asProduct(s,material=false){
  const p=snapshot(s,'Producto');
  if(!p.active||(material&&p.kind!=='material'))fail('failed-precondition','El producto no está disponible para esta operación.');
  return p;
}
function validateUnits(p,qty){
  int(qty,1,MAX_MILLI,'Cantidad');
  if(['pieza','servicio'].includes(p.unit)&&qty%1000!==0)fail('invalid-argument','Esta unidad debe registrarse en cantidades enteras.');
}
function lockTicket(tx,tenant,ticketId,actor){tx.set(tenant.collection('commercialTicketLocks').doc(ticketId),{updatedAt:serverTime(),updatedBy:actor},{merge:true});}
function movementRow(p,productId,qty,cost,kind,actor,ticketId,projectId,note,amount){
  return {productId,sku:p.sku,productName:p.name,unit:p.unit,quantityMilli:qty,unitCostCents:cost,amountCents:amount,kind,actorUid:actor,ticketId:ticketId||null,projectId:projectId||null,note,createdAt:serverTime()};
}
function appendUsage(tx,ticketRef,opId,m,originId=null){
  tx.create(ticketRef.collection('materials').doc(opId),{productId:m.productId,sku:m.sku,productName:m.productName,unit:m.unit,quantityMilli:m.quantityMilli,kind:m.kind,createdAt:serverTime(),originId});
}
function supplyLines(quote) {
  const lines = new Map();
  for (const item of quote.lines) {
    if (item.kind !== 'material') continue;
    const previous = lines.get(item.productId);
    const quantityMilli = int((previous?.quantityMilli ?? 0) + item.quantityMilli,1,MAX_MILLI,'Cantidad de surtido');
    lines.set(item.productId, { productId:item.productId, name:item.name, unit:item.unit, quantityMilli, usedMilli:0 });
  }
  return [...lines.values()];
}
const supplyRef = (tenant, quoteId) => tenant.collection('stockSupplies').doc(quoteId);
function createSupply(tx, tenant, quoteId, quote, actor) {
  const lines = supplyLines(quote);
  if (!lines.length) return false;
  tx.create(supplyRef(tenant,quoteId), {
    quoteId, title:quote.title, scopeType:quote.scopeType, scopeId:quote.scopeId, lines,
    status:'pending', createdAt:serverTime(), updatedAt:serverTime(), updatedBy:actor,
  });
  return true;
}
async function manageSupply(tx, tenant, actor, action, payload) {
  const quoteId = id(payload.quoteId,'Cotización');
  const quote = snapshot(await tx.get(tenant.collection('quotes').doc(quoteId)),'Cotización');
  if (quote.status !== 'approved') fail('failed-precondition','La cotización debe estar aprobada.');
  const ref = supplyRef(tenant,quoteId), current = await tx.get(ref);
  if (action === 'prepareSupply') {
    if (current.exists) fail('already-exists','Ya hay una tarea de surtido.');
    await scopeFor(tx,tenant,quote.scopeType,quote.scopeId);
    if (!createSupply(tx,tenant,quoteId,quote,actor)) fail('failed-precondition','La cotización no incluye materiales.');
    return { id:quoteId };
  }
  const supply = snapshot(current,'Surtido');
  const reserving = action === 'reserveSupply';
  if (reserving && supply.status !== 'pending' || !reserving && supply.status !== 'reserved') {
    fail('failed-precondition','El surtido cambió de estado.');
  }
  if (reserving) await scopeFor(tx,tenant,quote.scopeType,quote.scopeId);
  const positions = [];
  for (const line of supply.lines) {
    const productRef = tenant.collection('products').doc(line.productId);
    const product = snapshot(await tx.get(productRef),'Material');
    const reserved = product.reservedMilli ?? 0;
    const difference = line.quantityMilli - line.usedMilli;
    const next = reserved + (reserving ? difference : -difference);
    if (next < 0 || next > product.stockMilli || (reserving && !product.active)) {
      fail('failed-precondition','Existencia disponible insuficiente para '+line.name+'.');
    }
    positions.push({productRef, next, revision:product.revision+1});
  }
  for (const {productRef,next,revision:rev} of positions) {
    tx.update(productRef,{reservedMilli:next,revision:rev,updatedAt:serverTime(),updatedBy:actor});
  }
  tx.update(ref,{status:reserving?'reserved':'released',updatedAt:serverTime(),updatedBy:actor});
  return { id:quoteId };
}
async function findReservation(tx, tenant, context, productId) {
  for (const scope of ['ticket_'+context.ref.id, ...(context.projectId ? ['project_'+context.projectId] : [])]) {
    const lock = await tx.get(tenant.collection('approvedQuoteScopes').doc(scope));
    if (!lock.exists) continue;
    const ref = supplyRef(tenant,lock.data().quoteId);
    const data = (await tx.get(ref)).data();
    const line = data?.lines.find(row => row.productId === productId);
    if (data?.status === 'reserved' && line && line.quantityMilli > line.usedMilli) return { ref, data, line };
  }
  return null;
}
async function execute(tx,tenant,actor,role,actorName,opId,action,p){
  if (['prepareSupply','reserveSupply','releaseSupply'].includes(action)) {
    requireRole(role,['admin']);
    return manageSupply(tx,tenant,actor,action,p);
  }
  if(action==='saveProduct'){
    requireRole(role,['admin']);
    const sku=text(p.sku,50,'SKU',true).toUpperCase();
    if(!/^[A-Z0-9_-]+$/.test(sku))fail('invalid-argument','El SKU solo admite letras, números, guion y guion bajo.');
    const name=text(p.name,120,'Nombre',true),brand=text(p.brand||'',100,'Marca'),description=text(p.description||'',500,'Descripción');
    const kind=p.kind,unit=text(p.unit,20,'Unidad',true);
    if(!['material','service'].includes(kind)||!['pieza','metro','hora','servicio','lote','kg','litro'].includes(unit))fail('invalid-argument','Selecciona tipo y unidad válidos.');
    if(typeof p.active!=='boolean')fail('invalid-argument','Estado inválido.');
    const priceCents=int(p.priceCents,0,MAX_CENTS,'Precio unitario');
    const productId=p.productId?id(p.productId,'Producto'):opId;
    const ref=tenant.collection('products').doc(productId),current=await tx.get(ref);
    if(p.productId){
      const old=snapshot(current,'Producto');revision(old,p.expectedRevision);
      if(old.sku!==sku||old.kind!==kind||old.unit!==unit)fail('failed-precondition','SKU, tipo y unidad no se modifican; conserva el historial.');
      if(!p.active&&old.stockMilli!==0)fail('failed-precondition','Primero registra el consumo o regulariza las existencias.');
      tx.update(ref,{name,brand,description,priceCents,active:p.active,revision:old.revision+1,updatedAt:serverTime(),updatedBy:actor});
    } else {
      if(current.exists)fail('already-exists','El producto ya existe.');
      const skuRef=tenant.collection('productSkus').doc(sku);
      if((await tx.get(skuRef)).exists)fail('already-exists','Ya existe ese SKU.');
      if(!p.active)fail('invalid-argument','El alta debe estar activa.');
      tx.create(skuRef,{productId});
      tx.create(ref,{sku,name,brand,description,kind,unit,priceCents,active:true,stockMilli:0,revision:1,createdAt:serverTime(),createdBy:actor,updatedAt:serverTime(),updatedBy:actor});
      tx.create(tenant.collection('productCosts').doc(productId),{unitCostCents:0,updatedAt:serverTime()});
    }
    return {id:productId};
  }
  if(action==='receiveStock'||action==='consumeStock'||action==='returnStock'){
    requireRole(role,action==='consumeStock'?['admin','technician']:['admin']);
    const receiving=action==='receiveStock',returning=action==='returnStock';
    let origin=null,originId=null,reversalRef=null;
    if(returning){
      originId=id(p.movementId,'Movimiento original');origin=snapshot(await tx.get(tenant.collection('stockMovements').doc(originId)),'Movimiento');
      if(origin.kind!=='consume')fail('failed-precondition','Solo se puede devolver un consumo completo.');
      reversalRef=tenant.collection('commercialReversals').doc('stock_'+originId);
      if((await tx.get(reversalRef)).exists)fail('failed-precondition','Este consumo ya fue devuelto.');
    }
    const productId=returning?origin.productId:id(p.productId,'Producto');
    const productRef=tenant.collection('products').doc(productId);
    const itemSnap=await tx.get(productRef);
    const item=asProduct(itemSnap,true);
    const costRef=tenant.collection('productCosts').doc(productId),costDoc=snapshot(await tx.get(costRef),'Costo de producto');
    const quantityMilli=returning?origin.quantityMilli:p.quantityMilli;
    validateUnits(item,quantityMilli);
    const context=receiving?null:await ticketFor(tx,tenant,returning?origin.ticketId:p.ticketId,actor,role);
    const stock=int(item.stockMilli,0,MAX_MILLI,'Existencias');
    const reserved=int(item.reservedMilli??0,0,stock,'Existencias reservadas');
    let supply = null, allocated = 0;
    if (returning && origin.supplyId) {
      const ref = supplyRef(tenant,origin.supplyId);
      const data = (await tx.get(ref)).data();
      const line = data?.lines.find(row => row.productId === productId);
      if (data?.status === 'reserved' && line) {
        supply = {ref,data,line};
        allocated = -int(origin.reservedQuantityMilli,0,line.usedMilli,'Cantidad a devolver a reserva');
      }
    } else if (!receiving && !returning) {
      supply = await findReservation(tx,tenant,context,productId);
      if (supply) allocated = Math.min(quantityMilli,supply.line.quantityMilli-supply.line.usedMilli);
      if (stock-reserved+allocated<quantityMilli) fail('failed-precondition','Existencias disponibles insuficientes.');
    }
    const note=text(p.note||'',300,'Observación',returning);
    let unitCostCents,amountCents,nextStock,newCost=costDoc.unitCostCents,kind;
    if(receiving){kind='receipt';unitCostCents=int(p.unitCostCents,0,MAX_CENTS,'Costo unitario');nextStock=stock+quantityMilli;newCost=averageCost(stock,costDoc.unitCostCents,quantityMilli,unitCostCents);amountCents=lineTotal(quantityMilli,unitCostCents);}
    else if(returning){kind='return';unitCostCents=origin.unitCostCents;nextStock=stock+quantityMilli;newCost=averageCost(stock,costDoc.unitCostCents,quantityMilli,unitCostCents);amountCents=-origin.amountCents;}
    else{kind='consume';unitCostCents=int(costDoc.unitCostCents,0,MAX_CENTS,'Costo promedio');if(stock<quantityMilli)fail('failed-precondition','Existencias insuficientes.');nextStock=stock-quantityMilli;amountCents=lineTotal(quantityMilli,unitCostCents);}
    int(nextStock,0,MAX_MILLI,'Existencias resultantes');
    const row=movementRow(item,productId,quantityMilli,unitCostCents,kind,actor,context?.ref.id,returning?origin.projectId:context?.projectId,note,amountCents);
    if(returning)row.originId=originId;
    if (supply && allocated) {
      const lines=supply.data.lines.map(line=>line.productId===productId?{...line,usedMilli:line.usedMilli+allocated}:line);
      tx.update(supply.ref,{lines,updatedAt:serverTime(),updatedBy:actor});
      row.supplyId=supply.ref.id;
      row.reservedQuantityMilli=Math.abs(allocated);
    }
    tx.update(productRef,{stockMilli:nextStock,reservedMilli:reserved-allocated,revision:item.revision+1,updatedAt:serverTime(),updatedBy:actor});
    if(receiving||returning)tx.update(costRef,{unitCostCents:newCost,updatedAt:serverTime()});
    tx.create(tenant.collection('stockMovements').doc(opId),row);
    if(context){appendUsage(tx,context.ref,opId,row,originId);lockTicket(tx,tenant,context.ref.id,actor);}
    if(reversalRef)tx.create(reversalRef,{reversalId:opId,createdAt:serverTime()});
    return {id:opId,stockMilli:nextStock};
  }
  if(action==='saveQuote'){
    requireRole(role,['admin']);
    const quoteId=p.quoteId?id(p.quoteId,'Cotización'):opId,ref=tenant.collection('quotes').doc(quoteId),oldSnap=await tx.get(ref);
    const old=oldSnap.exists?oldSnap.data():null;
    if(p.quoteId){if(!old||old.status!=='draft')fail('failed-precondition','Solo una cotización en borrador puede editarse.');revision(old,p.expectedRevision);}
    else if(old)fail('already-exists','La cotización ya existe.');
    const scopeType=p.scopeType,scopeId=id(p.scopeId,'Referencia');
    if(old&&(old.scopeType!==scopeType||old.scopeId!==scopeId))fail('failed-precondition','La referencia de un borrador no se puede cambiar.');
    const scope=await scopeFor(tx,tenant,scopeType,scopeId),clientLabel=await clientFor(tx,tenant,scope.clientUid);
    const title=text(p.title,120,'Título',true),notes=text(p.notes||'',1200,'Condiciones');
    if(!Array.isArray(p.lines)||p.lines.length<1||p.lines.length>MAX_LINES)fail('invalid-argument','Agrega entre 1 y 50 partidas.');
    const rows=[];
    for(const entry of p.lines){
      object(entry,'Partida');
      const productId=id(entry.productId,'Producto de partida'),product=asProduct(await tx.get(tenant.collection('products').doc(productId)));
      const quantityMilli=entry.quantityMilli;validateUnits(product,quantityMilli);
      const unitPriceCents=int(entry.unitPriceCents==null?product.priceCents:entry.unitPriceCents,0,MAX_CENTS,'Precio unitario');
      rows.push({productId,sku:product.sku,name:product.name,brand:product.brand||'',description:product.description||'',unit:product.unit,kind:product.kind,quantityMilli,unitPriceCents});
    }
    const calculated=totals(rows,int(p.taxBps,0,10000,'IVA'));
    const data={title,notes,scopeType,scopeId,scopeName:scope.scopeName,clientUid:scope.clientUid,clientLabel,
      ...calculated,currency:'MXN',status:'draft',visibleToClient:false,revision:old?old.revision+1:1,updatedAt:serverTime(),updatedBy:actor};
    if(old)tx.update(ref,data);else tx.create(ref,{...data,createdAt:serverTime(),createdBy:actor});
    if(scopeType==='ticket')lockTicket(tx,tenant,scopeId,actor);
    return {id:quoteId,totalCents:data.totalCents};
  }
  if(['sendQuote','cancelQuote','decideQuote'].includes(action)){
    requireRole(role,action==='decideQuote'?['client']:['admin']);
    const quoteId=id(p.quoteId,'Cotización'),ref=tenant.collection('quotes').doc(quoteId);
    const q=snapshot(await tx.get(ref),'Cotización');revision(q,p.expectedRevision);
    let change;
    if(action==='sendQuote'){
      if(q.status!=='draft')fail('failed-precondition','La propuesta ya no está en borrador.');
      const scope=await scopeFor(tx,tenant,q.scopeType,q.scopeId);
      if(scope.clientUid!==q.clientUid)fail('failed-precondition','Revisa el cliente responsable.');
      await clientFor(tx,tenant,q.clientUid);
      change={status:'sent',visibleToClient:true,sentAt:serverTime()};
      tx.create(noticeRef(tenant,q.clientUid,'quote_'+quoteId),{
        type:'quote', quoteId, scopeType:q.scopeType, scopeId:q.scopeId, createdAt:serverTime(), readAt:null,
      });
    } else if(action==='cancelQuote'){
      if(!['draft','sent'].includes(q.status))fail('failed-precondition','No se puede cancelar una propuesta decidida.');
      change={status:'canceled',canceledAt:serverTime(),cancelReason:text(p.reason,300,'Motivo',true)};
    } else {
      if(q.clientUid!==actor||!q.visibleToClient)fail('permission-denied','Esta propuesta no corresponde a tu cuenta.');
      if(q.status!=='sent')fail('failed-precondition','La cotización ya fue decidida.');
      if(!['approved','rejected'].includes(p.decision)||p.confirm!==true||p.expectedTotalCents!==q.totalCents)fail('invalid-argument','Revisa y confirma el importe vigente.');
      const note=text(p.note||'',300,'Observación',p.decision==='rejected');
      if(p.decision==='approved'){
        const scope=await scopeFor(tx,tenant,q.scopeType,q.scopeId);
        if(scope.clientUid!==actor)fail('permission-denied','La referencia pertenece a otro cliente.');
        const lock=tenant.collection('approvedQuoteScopes').doc(q.scopeType+'_'+q.scopeId);
        if((await tx.get(lock)).exists)fail('failed-precondition','Ya hay una cotización aprobada para esta referencia.');
        tx.create(lock,{quoteId,clientUid:actor,approvedAt:serverTime()});
        createSupply(tx,tenant,quoteId,q,actor);
      }
      change={status:p.decision,decisionAt:serverTime(),decisionUid:actor,decisionName:actorName,decisionNote:note};
    }
    tx.update(ref,{...change,revision:q.revision+1,updatedAt:serverTime(),updatedBy:actor});
    return {id:quoteId,status:change.status};
  }
  if(action==='recordExpense'||action==='reverseExpense'){
    requireRole(role,['admin']);
    const reverse=action==='reverseExpense';let origin=null,originId=null,reversal=null;
    if(reverse){
      originId=id(p.expenseId,'Gasto');origin=snapshot(await tx.get(tenant.collection('expenses').doc(originId)),'Gasto');
      if(origin.kind!=='expense')fail('failed-precondition','Selecciona un gasto original.');
      reversal=tenant.collection('commercialReversals').doc('expense_'+originId);
      if((await tx.get(reversal)).exists)fail('failed-precondition','El gasto ya fue revertido.');
    }
    const context=await ticketFor(tx,tenant,reverse?origin.ticketId:p.ticketId,actor,role);
    const category=reverse?origin.category:p.category;
    if(!['labor','travel','other'].includes(category))fail('invalid-argument','Selecciona una categoría.');
    const amountCents=reverse?-origin.amountCents:int(p.amountCents,1,MAX_CENTS,'Importe');
    const note=text(p.note,300,'Descripción / motivo',true);
    tx.create(tenant.collection('expenses').doc(opId),{ticketId:context.ref.id,projectId:reverse?origin.projectId:context.projectId,category,amountCents,note,kind:reverse?'reversal':'expense',originId,actorUid:actor,createdAt:serverTime()});
    if(reversal)tx.create(reversal,{reversalId:opId,createdAt:serverTime()});
    lockTicket(tx,tenant,context.ref.id,actor);
    return {id:opId};
  }
  fail('invalid-argument','Operación comercial desconocida.');
}

exports.commercialCommand=onCall({region:'us-central1',maxInstances:5,timeoutSeconds:40},async request=>{
  if(!request.auth||request.auth.token.email_verified!==true)fail('unauthenticated','Verifica tu cuenta antes de operar.');
  const data=object(request.data),tenantId=id(data.tenantId,'Empresa'),opId=id(data.operationId,'Operación');
  const action=text(data.action,40,'Operación',true),payload=object(data.payload);
  const actor=request.auth.uid,tenant=db.collection('tenants').doc(tenantId);
  const fingerprint=createHash('sha256').update(JSON.stringify({action,payload})).digest('hex');
  try{
    return await db.runTransaction(async tx=>{
      if(!(await tx.get(tenant)).exists)fail('permission-denied','Empresa no disponible.');
      const member=await membership(tx,tenant,actor);
      if(!member||!['admin','technician','client'].includes(member.role))fail('permission-denied','No tienes acceso activo a la empresa.');
      const opRef=tenant.collection('commercialOperations').doc(opId),existing=await tx.get(opRef);
      if(existing.exists){
        const record=existing.data();
        if(record.actorUid!==actor||record.fingerprint!==fingerprint)fail('aborted','La operación ya fue utilizada con otros datos.');
        return record.result;
      }
      const result=await execute(tx,tenant,actor,member.role,String(member.name||'Participante'),opId,action,payload);
      tx.create(opRef,{actorUid:actor,action,fingerprint,result,createdAt:serverTime()});
      return result;
    });
  }catch(e){
    if(e instanceof HttpsError)throw e;
    if(e instanceof RangeError)throw new HttpsError('invalid-argument',e.message);
    console.error('Commercial transaction failed:',String(e?.code||'unknown'));
    throw new HttpsError('internal','No se pudo completar la operación. Intenta nuevamente.');
  }
});
