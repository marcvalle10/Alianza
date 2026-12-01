import { useState } from 'react';
import { View, Text } from 'react-native';
import { Button, ui } from './ui';
import { createQuotePdf } from '../domain/quote-pdf';
import type { Quote } from '../domain/commercial';
export default function QuotePdfButton({quote}:{quote:Quote}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function exportPdf(){setBusy(true);setError('');try{const bytes=await createQuotePdf(quote);const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.download='Cotizacion-'+quote.id+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e instanceof Error?e.message:'No se pudo generar el PDF.');}finally{setBusy(false);}}
  return <View><Button title={busy?'Generando…':'Descargar cotización PDF'} disabled={busy} secondary onPress={()=>void exportPdf()}/>{error&&<Text style={ui.error}>{error}</Text>}</View>;
}
