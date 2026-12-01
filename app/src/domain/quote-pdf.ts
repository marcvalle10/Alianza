import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from 'pdf-lib/dist/pdf-lib.min.js';
import { mxn, qtyText, quoteLabels, type Quote } from './commercial';
export async function createQuotePdf(quote:Quote){
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle('Cotización '+quote.id);doc.setAuthor('Alianza Informática');
  const ink=rgb(.09,.22,.30),muted=rgb(.31,.40,.48),blue=rgb(.12,.40,.54),light=rgb(.92,.95,.97),white=rgb(1,1,1);
  const clean=(v:string,f:PDFFont)=>Array.from(v||'').map(c=>{try{f.encodeText(c);return c;}catch{return '?';}}).join('');
  const draw=(p:PDFPage,v:string,x:number,y:number,size=10,f=font,color=ink)=>p.drawText(clean(v,f),{x,y,size,font:f,color});
  function fitRight(p:PDFPage,v:string,right:number,baseline:number,maxWidth:number,size=10,f=font,color=ink){
    const safe=clean(v,f);while(size>5.5&&f.widthOfTextAtSize(safe,size)>maxWidth)size-=.5;
    draw(p,safe,right-f.widthOfTextAtSize(safe,size),baseline,size,f,color);
  }
  const wrap=(v:string,width:number,size=10,f=font)=>{
    const lines:string[]=[];
    for(const para of (v||'').split(/\r?\n/)){let line='';for(const word of para.split(/\s+/)){
      const safe=clean(word,f),candidate=line?line+' '+safe:safe;
      if(f.widthOfTextAtSize(candidate,size)<=width){line=candidate;continue;}
      if(line)lines.push(line);line='';
      for(const c of safe){if(f.widthOfTextAtSize(line+c,size)>width){lines.push(line);line='';}line+=c;}
    }if(line)lines.push(line);}
    return lines;
  };
  let page!:PDFPage;let y=0;
  function addPage(first=false){
    page=doc.addPage([612,792]);page.drawRectangle({x:0,y:716,width:612,height:76,color:ink});
    draw(page,'ALIANZA INFORMÁTICA',42,757,17,bold,white);draw(page,'COTIZACIÓN COMERCIAL · MXN',42,735,10,bold,white);
    draw(page,'Folio: '+quote.id,42,697,9,bold);draw(page,quoteLabels[quote.status],370,697,10,bold,blue);
    y=677;
    if(first){for(const line of wrap(quote.title,528,14,bold)){draw(page,line,42,y,14,bold);y-=18;}
      for(const line of wrap('Cliente: '+quote.clientLabel,528)){draw(page,line,42,y);y-=14;}
      for(const line of wrap((quote.scopeType==='project'?'Proyecto: ':'Servicio: ')+quote.scopeName,528)){draw(page,line,42,y);y-=14;}
      draw(page,'Fecha: '+(quote.createdAt?.toDate().toLocaleDateString('es-MX')||'Pendiente'),42,y,9,font,muted);y-=23;
    }
  }
  function tableHead(){page.drawRectangle({x:42,y:y-20,width:528,height:22,color:blue});draw(page,'SKU / Descripción',49,y-13,10,bold,white);draw(page,'Cantidad',298,y-13,9,bold,white);draw(page,'P. unitario',382,y-13,9,bold,white);draw(page,'Importe',491,y-13,9,bold,white);y-=25;}
  addPage(true);tableHead();
  for(const [index,row] of quote.lines.entries()){
    const lines=wrap(row.sku+' · '+(row.brand?row.brand+' · ':'')+row.name+(row.description?'\n'+row.description:''),238,9),height=Math.max(36,lines.length*12+17);
    if(y-height<100){addPage();tableHead();}
    if(index%2===0)page.drawRectangle({x:42,y:y-height,width:528,height,color:light});
    lines.forEach((line,i)=>draw(page,line,49,y-13-i*12,9));fitRight(page,qtyText(row.quantityMilli)+' '+row.unit,371,y-13,74,9);
    fitRight(page,mxn(row.unitPriceCents),480,y-13,98,9);fitRight(page,mxn(row.amountCents),562,y-13,80,9,bold);y-=height;
  }
  if(y<185)addPage();
  y-=18;draw(page,'Subtotal',365,y,10,bold);fitRight(page,mxn(quote.subtotalCents),562,y,112,10,bold);y-=20;
  draw(page,'IVA ('+(quote.taxBps/100).toFixed(2)+'%)',365,y,10,bold);fitRight(page,mxn(quote.taxCents),562,y,112,10,bold);y-=20;
  page.drawRectangle({x:342,y:y-16,width:228,height:27,color:ink});draw(page,'TOTAL MXN',351,y-7,11,bold,white);fitRight(page,mxn(quote.totalCents),562,y-7,120,11,bold,white);y-=40;
  const notes=['Condiciones: '+(quote.notes||'Sin condiciones adicionales.'),'Documento comercial de propuesta; no es factura ni comprobante fiscal.'];
  if(quote.decisionAt)notes.push('Decisión: '+quoteLabels[quote.status]+' · '+(quote.decisionName||'Cliente')+' · '+quote.decisionAt.toDate().toLocaleString('es-MX'),quote.decisionNote||'');
  if(quote.cancelReason)notes.push('Motivo de cancelación: '+quote.cancelReason);
  for(const note of notes)for(const line of wrap(note,528,10)){if(y<70)addPage();draw(page,line,42,y,10);y-=15;}
  doc.getPages().forEach((p,i)=>{draw(p,'Alianza Servicios · '+(i+1)+' / '+doc.getPageCount(),42,35,9,font,muted);});
  return await doc.save();
}
