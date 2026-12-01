import { useState } from 'react';
import { View, Text } from 'react-native';
import { Button, ui } from './ui';
import { createQuotePdf } from '../domain/quote-pdf';
import type { Quote } from '../domain/commercial';
import { shareFile } from '../services/file-output';
export default function QuotePdfButton({quote}:{quote:Quote}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function exportPdf(){setBusy(true);setError('');try{await shareFile(await createQuotePdf(quote),'Cotizacion-'+quote.id+'.pdf','application/pdf');}catch(e){setError(e instanceof Error?e.message:'No se pudo generar el PDF.');}finally{setBusy(false);}}
  return <View><Button title={busy?'Generando…':'Abrir o guardar cotización PDF'} disabled={busy} secondary onPress={()=>void exportPdf()}/>{error&&<Text style={ui.error}>{error}</Text>}</View>;
}
