import { useEffect, useRef, useState } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Switch, Text, View } from 'react-native';
import { Button, Collapsible, Input, Page, ui } from '../../components/ui';
import { blankRequest, priorities, requestFields, serviceTypes, validateRequest, type TicketRequest } from '../../domain/tickets';
import { NewTicketLinks } from '../../components/CatalogLinks';
import { type CatalogLinks, emptyLinks, fillEmptyFields } from '../../domain/catalog';
import { friendlyError } from '../../services/firebase';
import { useSession } from '../../services/session';
import { watchCompanyUsers, type CompanyUser } from '../../services/users';
import { createTicket, newTicketId } from '../../services/tickets';
import { clearLocalDraft, readLocalDraft, saveLocalDraft } from '../../services/drafts';
type Draft = { request: TicketRequest; links: CatalogLinks; clientUid: string; ticketId: string };
export default function NewTicket() {
  const { user, membership } = useSession();
  const params=useLocalSearchParams<{clientUid?:string;siteId?:string;projectId?:string;assetId?:string}>();
  const [links,setLinks]=useState<CatalogLinks>(()=>({siteId:params.siteId||null,assetId:params.assetId||null,projectId:params.projectId||null}));
  const [request, setRequest] = useState(() => blankRequest(membership?.role === 'admin' ? '' : user?.email ?? ''));
  const [opened,setOpened] = useState<string[]>(['Datos principales']);
  const toggle = (title: string) => setOpened(all=>all.includes(title)?all.filter(t=>t!==title):[...all,title]);
  const [people, setPeople] = useState<CompanyUser[]>([]);
  const [clientUid, setClientUid] = useState(params.clientUid || '');
  useEffect(() => {
    if (membership?.role === 'admin') return watchCompanyUsers(membership.tenantId, setPeople, e => setError(friendlyError(e)));
  }, [membership?.tenantId, membership?.role]);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draftMessage, setDraftMessage] = useState('');
  const sending = useRef(false);
  const id = useRef<string | null>(null);
  const draftScope = membership && user ? [membership.tenantId, user.uid, 'new-ticket'].join('.') : '';
  async function local(action: 'save' | 'restore' | 'clear') {
    if (!draftScope || busy || !membership) return;
    setBusy(true); setError(''); setDraftMessage('');
    try {
      if (action === 'save') {
        id.current ??= newTicketId(membership.tenantId);
        await saveLocalDraft<Draft>(draftScope, { request, links, clientUid, ticketId:id.current });
        setDraftMessage('Borrador guardado en este dispositivo.');
      } else if (action === 'restore') {
        const data = await readLocalDraft<Draft>(draftScope);
        if (!data) { setDraftMessage('Sin borrador disponible.'); return; }
        setRequest(data.request); setLinks(data.links); setClientUid(data.clientUid); id.current=data.ticketId; setAccepted(false);
        setDraftMessage('Borrador recuperado. Revisa los datos antes de enviarlo.');
      } else {
        await clearLocalDraft(draftScope);
        setDraftMessage('Borrador del dispositivo eliminado.');
      }
    } catch(e) { setError(friendlyError(e)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!membership || !user || !accepted || sending.current) return;
    const problem = validateRequest(request);
    if (problem) { setError(problem); return; }
    sending.current = true; setBusy(true); setError('');
    try {
      id.current ??= newTicketId(membership.tenantId);
      await createTicket(membership, user.uid, request, id.current, clientUid, links);
      await clearLocalDraft(draftScope).catch(() => undefined);
      router.replace({ pathname: '/tickets/[id]', params: { id: id.current } });
    } catch (e) { setError(friendlyError(e)); }
    finally { sending.current = false; setBusy(false); }
  }
  if (membership?.role === 'technician') return <Redirect href="/tickets" />;
  return <Page title="Nuevo reporte de servicio">
    <Text style={ui.notice}>Usa datos ficticios. Durante la atención podrán agregarse evidencias, cotización y conformidades al expediente.</Text>
    {membership?.role === 'admin' && <View style={ui.card}><Text style={ui.label}>Cliente responsable *</Text><Text style={ui.subtitle}>Selecciona la cuenta destinataria del reporte; el autor quedará registrado por separado.</Text><View style={ui.row}>{people.filter(p => p.role === 'client').map(p => <Button key={p.uid} title={p.name || p.uid} secondary={clientUid !== p.uid} onPress={() => {if(clientUid!==p.uid)setLinks(emptyLinks());setClientUid(p.uid);}} disabled={busy} />)}</View>{!people.some(p => p.role === 'client') && <Text style={ui.subtitle}>Activa una cuenta de cliente para esta empresa.</Text>}</View>}
    <NewTicketLinks owner={membership?.role==='admin'?clientUid:user?.uid||''} value={links} onChange={setLinks} disabled={busy} onApply={defaults=>setRequest(r=>fillEmptyFields(r,defaults))}/>
    {[['Datos principales',true],['Información complementaria',false]].map(([title, requiredFields]) => <Collapsible key={String(title)} title={String(title)} open={opened.includes(String(title))} onToggle={()=>toggle(String(title))}>{requestFields.filter(([, , required])=>required===requiredFields).map(([key, label, required]) => <Input key={key} label={`${label}${required ? ' *' : ' (opcional)'}`} value={request[key]} onChange={value => setRequest(r => ({ ...r, [key]: value }))} disabled={busy} multiline={key === 'description'} email={key === 'email'} />)}</Collapsible>)}
    <Text style={ui.label}>Prioridad</Text><View style={ui.row}>{priorities.map(value => <Button key={value} title={value} disabled={busy} secondary={request.priority !== value} onPress={() => setRequest(r => ({ ...r, priority: value }))} />)}</View>
    <Text style={ui.label}>Tipo de atención</Text><View style={ui.row}>{serviceTypes.map(value => <Button key={value} title={value} disabled={busy} secondary={!request.serviceType.split('|').includes(value)} onPress={() => setRequest(r => ({ ...r, serviceType: r.serviceType.split('|').includes(value) ? r.serviceType.split('|').filter(v => v !== value).join('|') : [...r.serviceType.split('|').filter(Boolean), value].join('|') }))} />)}</View>
    <View style={ui.card}><Text>Al enviar, los campos de este reporte se guardarán en Firebase y serán visibles para el personal autorizado de tu empresa. No incluyas contraseñas ni datos sensibles.</Text><View style={ui.row}><Switch accessibilityLabel="Confirmo el envío de los datos de prueba" value={accepted} onValueChange={setAccepted} disabled={busy} /><Text>Confirmo el envío de estos datos de prueba.</Text></View></View>
    {error ? <Text style={ui.error}>{error}</Text> : null}
    {draftScope && <View style={ui.card}>
      <Text style={ui.label}>Borrador de este dispositivo</Text>
      <Text style={ui.subtitle}>Guarda la captura para retomarla más tarde. El borrador se protege por cuenta y caduca en siete días.</Text>
      <View style={ui.row}>
        <Button title="Guardar borrador" secondary disabled={busy} onPress={() => void local('save')} />
        <Button title="Recuperar borrador" secondary disabled={busy} onPress={() => void local('restore')} />
        <Button title="Eliminar borrador local" secondary disabled={busy} onPress={() => void local('clear')} />
      </View>
      {draftMessage && <Text style={ui.notice}>{draftMessage}</Text>}
    </View>}
    <Button title={busy ? 'Enviando…' : 'Enviar reporte'} disabled={!accepted || busy || (membership?.role === 'admin' && !clientUid)} onPress={() => { void save(); }} />
    <Button title="Volver" secondary disabled={busy} onPress={() => router.replace('/tickets')} />
  </Page>;
}
