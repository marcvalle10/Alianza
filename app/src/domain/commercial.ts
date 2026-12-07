import type { DateValue } from './catalog';
export const units=['pieza','metro','hora','servicio','lote','kg','litro'] as const;
export type Product={id:string;sku:string;name:string;brand?:string;description:string;kind:'material'|'service';unit:string;priceCents:number;stockMilli:number;reservedMilli?:number;active:boolean;revision:number};
export type ProductCost={id:string;unitCostCents:number};
export type QuoteLine={productId:string;sku:string;name:string;brand?:string;description?:string;unit:string;kind:'material'|'service';quantityMilli:number;unitPriceCents:number;amountCents:number};
export type QuoteStatus='draft'|'sent'|'approved'|'rejected'|'canceled';
export const quoteLabels:Record<QuoteStatus,string>={draft:'Borrador',sent:'Enviada · por autorizar',approved:'Aprobada',rejected:'Rechazada',canceled:'Cancelada'};
export type ScopeType='ticket'|'project';
export type Quote={id:string;title:string;notes:string;scopeType:ScopeType;scopeId:string;scopeName:string;clientUid:string;clientLabel:string;lines:QuoteLine[];
  subtotalCents:number;taxBps:number;taxCents:number;totalCents:number;currency:'MXN';status:QuoteStatus;revision:number;createdAt?:DateValue|null;sentAt?:DateValue|null;decisionAt?:DateValue|null;decisionName?:string;decisionNote?:string;cancelReason?:string};
export type Movement={id:string;productId:string;sku:string;productName:string;unit:string;quantityMilli:number;unitCostCents:number;amountCents:number;kind:'receipt'|'consume'|'return';ticketId:string|null;projectId:string|null;note:string;createdAt?:DateValue|null;originId?:string|null};
export type MaterialUsage=Pick<Movement,'id'|'productId'|'sku'|'productName'|'unit'|'quantityMilli'|'createdAt'|'originId'> & {kind:'consume'|'return'};
export type Expense={id:string;ticketId:string;projectId:string|null;category:'labor'|'travel'|'other';amountCents:number;kind:'expense'|'reversal';note:string;originId?:string|null;createdAt?:DateValue|null};
export const expenseLabels={labor:'Mano de obra',travel:'Traslado',other:'Otros gastos'} as const;
export type StockSupply={id:string;title:string;scopeType:ScopeType;scopeId:string;status:'pending'|'reserved'|'released';lines:{productId:string;name:string;unit:string;quantityMilli:number;usedMilli:number}[]};
export type CommercialData={products:Product[];costs:ProductCost[];quotes:Quote[];movements:Movement[];expenses:Expense[];supplies:StockSupply[]};
export const emptyCommercial=():CommercialData=>({products:[],costs:[],quotes:[],movements:[],expenses:[],supplies:[]});
export const mxn=(cents:number)=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(cents/100);
export const qtyText=(milli:number)=>(milli/1000).toLocaleString('es-MX',{maximumFractionDigits:3});
export const decimal=(value:string,decimals:number,label:string,max:number,min=0)=>{
  const raw=value.trim();
  if(!new RegExp('^\\d+(\\.\\d{1,'+decimals+'})?$').test(raw))throw new Error(label+': escribe un número válido con máximo '+decimals+' decimales.');
  const [whole,fraction='']=raw.split('.');
  const result=Number(whole)*10**decimals+Number(fraction.padEnd(decimals,'0'));
  if(!Number.isSafeInteger(result)||result>max||result<min)throw new Error(label+': valor fuera de rango.');
  return result;
};
export const cents=(value:string,label='Precio',min=0)=>decimal(value,2,label,10_000_000,min);
export const milli=(value:string)=>decimal(value,3,'Cantidad',10_000_000,1);
export const bps=(value:string)=>decimal(value,2,'IVA',10_000);
export type DraftLine={key:string;productId:string;quantity:string;price:string};
export function quotePreview(rows:DraftLine[],rate:string){
  if(!rows.length||rows.length>50)throw new Error('Agrega de 1 a 50 partidas.');
  const taxBps=bps(rate);
  const amounts=rows.map(r=>{
    if(!r.productId)throw new Error('Selecciona un producto en cada partida.');
    return Math.round(milli(r.quantity)*cents(r.price)/1000);
  });
  const subtotalCents=amounts.reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(subtotalCents*taxBps))throw new Error('El importe de la propuesta es demasiado alto.');
  const taxCents=Math.round(subtotalCents*taxBps/10000);
  return {amounts,subtotalCents,taxCents,totalCents:subtotalCents+taxCents,taxBps};
}
export function budgetFor(data:CommercialData,scopeType:ScopeType,scopeId:string){
  const approved=data.quotes.find(q=>q.scopeType===scopeType&&q.scopeId===scopeId&&q.status==='approved');
  const movements=data.movements.filter(m=>m.kind!=='receipt'&&(scopeType==='ticket'?m.ticketId:m.projectId)===scopeId);
  const expenses=data.expenses.filter(e=>(scopeType==='ticket'?e.ticketId:e.projectId)===scopeId);
  const materialsCents=movements.reduce((sum,m)=>sum+m.amountCents,0),expenseCents=expenses.reduce((sum,e)=>sum+e.amountCents,0);
  const actualCents=materialsCents+expenseCents;
  return {approved,materialsCents,expenseCents,actualCents,balanceCents:approved?approved.subtotalCents-actualCents:null,movements,expenses};
}
