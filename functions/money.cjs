const MAX_MILLI = 10_000_000;
const MAX_CENTS = 10_000_000;
const MAX_LINES = 50;
function safeInt(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError(label + ' fuera de rango.');
  return value;
}
function lineTotal(quantityMilli, unitCents) {
  safeInt(quantityMilli,1,MAX_MILLI,'Cantidad');
  safeInt(unitCents,0,MAX_CENTS,'Precio');
  return Math.round(quantityMilli*unitCents/1000);
}
function totals(rows,taxBps) {
  if (!Array.isArray(rows) || rows.length<1 || rows.length>MAX_LINES) throw new RangeError('Agrega de 1 a '+MAX_LINES+' partidas.');
  safeInt(taxBps,0,10000,'IVA');
  const lines=rows.map(row=>({...row,amountCents:lineTotal(row.quantityMilli,row.unitPriceCents)}));
  const subtotalCents=lines.reduce((sum,row)=>sum+row.amountCents,0);
  const taxCents=Math.round(subtotalCents*taxBps/10000);
  if (!Number.isSafeInteger(subtotalCents*taxBps)) throw new RangeError('El importe de la propuesta es demasiado alto.');
  return {lines,subtotalCents,taxCents,totalCents:subtotalCents+taxCents,taxBps};
}
function averageCost(stockMilli, current, addedMilli, cost) {
  safeInt(stockMilli,0,MAX_MILLI,'Existencias');
  safeInt(current,0,MAX_CENTS,'Costo');
  safeInt(addedMilli,1,MAX_MILLI,'Entrada');
  safeInt(cost,0,MAX_CENTS,'Costo de entrada');
  safeInt(stockMilli+addedMilli,1,MAX_MILLI,'Existencias resultantes');
  return Math.round((stockMilli*current+addedMilli*cost)/(stockMilli+addedMilli));
}
module.exports={MAX_MILLI,MAX_CENTS,MAX_LINES,safeInt,lineTotal,totals,averageCost};
