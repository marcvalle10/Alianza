import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Text, View } from 'react-native';
import { Button, Collapsible, Input, Page, ui } from '../../components/ui';
import { NativeConformities, NativeFiles, NativePdf, useNativeConformities } from '../../components/RecordActions';
import { calculateCosts, normalizeCosts } from '../../domain/costs';
import { recordValues, fieldBinding } from '../../domain/record';
import { type Ticket, type TicketStatus, allowedTransitions, clientOwner, isTerminal, localVisitText, parseVisit } from '../../domain/tickets';
import { TicketCommercialCard } from '../../components/CommercialPanel';
import { TicketCatalogPanel } from '../../components/CatalogLinks';
import { ActivityHistory } from '../../components/Operations';
import { friendlyError } from '../../services/firebase';
import { useSession } from '../../services/session';
import { updateWork, watchTicket, type WorkUpdate } from '../../services/tickets';
import { watchCompanyUsers, type CompanyUser } from '../../services/users';
import { clearLocalDraft, readLocalDraft, saveLocalDraft } from '../../services/drafts';
import { sections, type Field } from '../../ticket-schema';

export default function TicketDetail() {
  const { membership } = useSession();
  return <TicketDetailContent key={membership?.tenantId} />;
}

function TicketDetailContent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { membership, user } = useSession();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [assigned, setAssigned] = useState('');
  const [clientUid, setClientUid] = useState('');
  const [visit, setVisit] = useState('');
  const [reason, setReason] = useState('');
  const [opened, setOpened] = useState<string[]>([]);
  const toggle = (title: string) => setOpened(all => all.includes(title) ? all.filter(t => t !== title) : [...all, title]);
  const [users, setUsers] = useState<CompanyUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const draftScope = id && membership && user ? [membership.tenantId,user.uid,'work',id].join('.') : '';
  type LocalWork = { values: Record<string,string>; assigned: string; clientUid: string; visit: string; reason: string; version: number | null };
  async function localDraft(action: 'save' | 'restore' | 'clear') {
    if (!draftScope || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      if (action === 'save') {
        await saveLocalDraft<LocalWork>(draftScope,{values,assigned,clientUid,visit,reason,version:version.current});
        setMessage('Borrador guardado en este dispositivo.');
      } else if (action === 'restore') {
        const saved = await readLocalDraft<LocalWork>(draftScope);
        if (!saved) { setMessage('Sin borrador disponible.'); return; }
        if (saved.version !== (ticket?.updatedAt?.toDate().getTime() ?? null)) {
          setError('El expediente cambió desde que guardaste el borrador. Vuelve a revisar la versión en Firebase.'); return;
        }
        setValues(saved.values); setAssigned(saved.assigned); setClientUid(saved.clientUid); setVisit(saved.visit); setReason(saved.reason);
        draft.current = true; setDirty(true);
        setMessage('Borrador recuperado. Revisa los cambios antes de enviarlos.');
      } else {
        await clearLocalDraft(draftScope);
        setMessage('Borrador del dispositivo eliminado.');
      }
    } catch(e) { setError(friendlyError(e)); }
    finally { setBusy(false); }
  }
  const draft = useRef(false);
  const saving = useRef(false);
  const version = useRef<number | null>(null);
  const { entries, error: conformityError } = useNativeConformities(ticket);
  const signed = Boolean(entries.client || entries.provider);
  const bothSigned = Boolean(entries.client && entries.provider);
  const canEdit = Boolean(ticket && ticket.workflowVersion === 2 && !isTerminal(ticket) && !signed && (ticket.status !== 'Pendiente de conformidad' || membership?.role === 'admin') && (membership?.role === 'admin' || membership?.role === 'technician'));
  const canFinalize = Boolean(ticket?.workflowVersion === 2 && ticket.status === 'Pendiente de conformidad' && bothSigned && membership?.role === 'admin');
  const transitions = ticket && membership ? allowedTransitions(ticket, membership.role, signed, bothSigned) : [];
  const details = Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('details.')).map(([key, value]) => [key.slice(8), value]));
  let totals: Record<string, string> = {};
  try { totals = calculateCosts(details); } catch { /* Shown when saving. */ }

  function load(current: Ticket) {
    setValues(recordValues(current)); setAssigned(current.assignedTo ?? ''); setClientUid(clientOwner(current) ?? ''); setVisit(localVisitText(current.visitAt)); setReason(current.cancellationReason ?? '');
    version.current = current.updatedAt?.toDate().getTime() ?? null;
    draft.current = false; setDirty(false);
  }

  useEffect(() => {
    if (!membership || !id || id.includes('/')) { setLoading(false); return; }
    draft.current = false; setTicket(null); setLoading(true); setError('');
    return watchTicket(membership.tenantId, id, current => {
      setTicket(current); setLoading(false);
      if (!current) return;
      if (saving.current) version.current = current.updatedAt?.toDate().getTime() ?? null;
      else if (!draft.current) load(current);
    }, e => { setTicket(null); setError(friendlyError(e)); setLoading(false); });
  }, [id, membership?.tenantId]);
  useEffect(() => {
    if (membership?.role === 'admin') return watchCompanyUsers(membership.tenantId, setUsers, e => setError(friendlyError(e)));
  }, [membership?.role, membership?.tenantId]);

  function change(path: string, value: string) {
    setValues(current => ({ ...current, [path]: value })); draft.current = true; setDirty(true); setMessage('');
  }
  function field(item: Field) {
    const path = fieldBinding[item.label];
    if (!path) return null;
    const calculated = /Amount$|\.(subtotal|tax|total)$/.test(path);
    const value = calculated && canEdit && details.costApplicability === 'Aplican' ? (totals[path.slice(8)] ?? '') :
      values[path] || (path === 'details.taxRate' && details.costApplicability === 'Aplican' ? '16' : '');
    const readonly = busy || !canEdit || calculated || path.startsWith('request.') || path === 'status' || ticket?.status === 'Pendiente de conformidad';
    if (readonly) return <View key={item.label}><Text style={ui.label}>{item.label}</Text><Text style={ui.subtitle}>{value.replaceAll('|', ', ') || 'Sin capturar'}</Text></View>;
    if (!item.options) return <Input key={item.label} label={item.label} value={value} onChange={next => change(path, next)} multiline={/Descripción|Detalle|Observaciones|Diagnóstico técnico/.test(item.label)} />;
    return <View key={item.label}><Text style={ui.label}>{item.label}</Text><View style={ui.row}>{item.options.map(option => {
      const chosen = value.split('|').includes(option);
      return <Button key={option} title={chosen ? '✓ ' + option : option} secondary={!chosen} onPress={() => change(path,
        item.multiple ? (chosen ? value.split('|').filter(x => x !== option) : [...value.split('|').filter(Boolean), option]).join('|') : option)} />;
    })}</View></View>;
  }
  async function save(finalize = false) {
    if (!ticket || !membership || (!canEdit && !canFinalize) || saving.current) return;
    const status = finalize ? 'Concluido' : (values.status || ticket.status) as TicketStatus;
    const work: WorkUpdate = { status, diagnosis: values.diagnosis || '', workDetail: values.workDetail || '',
      result: values.result || '', finalTests: values.finalTests || '', testReason: values.testReason || '',
      ...(membership.role === 'admin' && !finalize ? { assignedTo: assigned || null, clientUid: clientUid || null, cancellationReason: reason } : {}) };
    if (status === 'Pendiente de conformidad' && (!work.result.trim() || !work.finalTests || (work.finalTests === 'No realizadas (indicar motivo)' && !work.testReason.trim()))) {
      setError('Para solicitar conformidad incluye resultado, pruebas y el motivo cuando no se realizaron.'); return;
    }
    try { if (membership.role === 'admin' && !finalize) work.visitAt = parseVisit(visit); if (status === 'Cancelado' && !reason.trim()) throw new Error('Indica el motivo de cancelación.'); work.details = Object.fromEntries(Object.entries(normalizeCosts(details)).filter(([, value]) => value.trim())); }
    catch (e) { setError((e as Error).message); return; }
    saving.current = true; setBusy(true); setError('');
    try {
      const savedStatus = await updateWork(membership, ticket.id, work, version.current); setValues(current => ({ ...current, status: savedStatus }));
      draft.current = false; setDirty(false); setMessage('Cambios guardados en Firebase.');
      if (draftScope) await clearLocalDraft(draftScope).catch(() => undefined);
    } catch (e) { setError(friendlyError(e)); }
    finally { saving.current = false; setBusy(false); }
  }
  const askSave = () => values.status === 'Pendiente de conformidad' && ticket?.status !== 'Pendiente de conformidad'
    ? Alert.alert('Solicitar conformidad', 'Revisa el expediente antes de enviarlo a conformidad.', [{ text: 'Cancelar' }, { text: 'Enviar', onPress: () => void save() }])
    : void save();
  return <Page title="Expediente de servicio" footer={canFinalize ? <Button title="Cerrar expediente (dos conformidades)" disabled={busy} onPress={() => Alert.alert('Cerrar expediente', 'Ambas partes confirmaron el servicio.', [{text:'Cancelar'}, {text:'Cerrar', onPress: () => void save(true)}])} /> : canEdit ? <Button title={busy ? 'Guardando…' : dirty ? 'Guardar cambios' : 'Expediente guardado'} disabled={busy || !dirty} onPress={askSave} /> : undefined}>
    <Button title="Volver a servicios" secondary onPress={() => router.replace('/tickets')} />
    {loading ? <Text>Cargando…</Text> : !ticket ? <Text>{error || 'Servicio no disponible.'}</Text> : <>
      <View style={ui.card}><Text selectable style={ui.label}>{ticket.id}</Text><Text>{ticket.status} · {ticket.request.priority}</Text>
        <Text style={ui.subtitle}>Fecha solicitud: {ticket.createdAt?.toDate().toLocaleDateString('es-MX') || 'Pendiente'}</Text><Text style={ui.subtitle}>Fecha terminación: {ticket.completedAt?.toDate().toLocaleDateString('es-MX') || 'Pendiente'}</Text>
        {ticket.workflowVersion !== 2 && <Text style={ui.notice}>Expediente anterior: requiere migración para el nuevo flujo.</Text>}
        {membership?.role === 'admin' && <Text style={ui.subtitle}>Registrado por: {users.find(u=>u.uid===ticket.createdBy)?.name || ticket.createdBy}</Text>}
        {ticket.status === 'Pendiente de conformidad' && <Button title="Revisar conformidades" secondary onPress={() => {const title=sections.at(-1)!.title;setOpened(all=>all.includes(title)?all:[...all,title]);}} />}
        <Text style={ui.subtitle}>Visita: {ticket.visitAt?.toDate().toLocaleString('es-MX') || 'Sin programar'}</Text>
        {canEdit && <><Text style={ui.label}>Etapa del servicio</Text><View style={ui.row}>{transitions.filter(s => s !== 'Concluido').map(s => <Button key={s} title={s} secondary={(values.status || ticket.status) !== s} disabled={busy} onPress={() => change('status', s)} />)}</View></>}
        {membership?.role === 'admin' && canEdit && <><Text style={ui.label}>Técnico asignado</Text><View style={ui.row}>{[{ uid: '', name: 'Sin asignar' }, ...users.filter(user => user.role === 'technician')].map(user => <Button key={user.uid} title={user.name || user.uid} disabled={busy} secondary={assigned !== user.uid} onPress={() => { setAssigned(user.uid); draft.current = true; setDirty(true); }} />)}</View>
        <Text style={ui.label}>Cliente responsable</Text>{clientOwner(ticket) ? <Text>{users.find(u => u.uid === clientOwner(ticket))?.name || clientOwner(ticket)}</Text> : <View style={ui.row}>{users.filter(u => u.role === 'client').map(u => <Button key={u.uid} title={u.name || u.uid} secondary={clientUid !== u.uid} onPress={() => {setClientUid(u.uid); draft.current = true; setDirty(true);}} />)}</View>}
        <Input label="Visita (AAAA-MM-DD HH:mm, hora local)" value={visit.replace('T',' ')} onChange={v => {setVisit(v); draft.current = true; setDirty(true);}} disabled={busy} />
        {values.status === 'Cancelado' && <Input label="Motivo de cancelación" value={reason} onChange={v => {setReason(v); draft.current = true; setDirty(true);}} disabled={busy} />}
        </>}
        {ticket.cancellationReason && <Text style={ui.subtitle}>Cancelación: {ticket.cancellationReason}</Text>}
      </View>
      <TicketCatalogPanel key={ticket.id} ticket={ticket} editable={Boolean(canEdit&&!busy&&!dirty)}/>
      <TicketCommercialCard key={'commercial-'+ticket.id} ticket={ticket}/>
      {sections.slice(1).map((section, index) => <Collapsible key={section.title} title={section.title} open={opened.includes(section.title)} onToggle={() => toggle(section.title)}>
        {index === 5 && <NativeFiles key={ticket.id} ticket={ticket} edit={canEdit && !busy} />}
        {index === 8 && <NativeConformities key={ticket.id} ticket={ticket} entries={entries} />}
        {(index === 7 && details.costApplicability !== 'Aplican' ? section.fields.slice(0, 1) : section.fields).map(field)}
      </Collapsible>)}
      <Collapsible title="Bitácora del servicio" open={opened.includes('Bitácora')} onToggle={() => toggle('Bitácora')}><ActivityHistory ticket={ticket} people={users} /></Collapsible>
      {(error || conformityError) ? <Text accessibilityRole="alert" style={ui.error}>{error || conformityError}</Text> : null}
      {message ? <Text style={ui.notice}>{message}</Text> : null}
      {dirty && <Button title="Cargar versión guardada" secondary disabled={busy} onPress={() => load(ticket)} />}
      {draftScope && canEdit && <View style={ui.row}>
        <Button title="Guardar borrador de trabajo" secondary disabled={busy || !dirty} onPress={() => void localDraft('save')} />
        <Button title="Recuperar borrador de trabajo" secondary disabled={busy} onPress={() => void localDraft('restore')} />
        <Button title="Eliminar borrador local" secondary disabled={busy} onPress={() => void localDraft('clear')} />
      </View>}
      <NativePdf ticket={ticket} entries={entries} disabled={dirty || busy || Boolean(conformityError)} />
    </>}
  </Page>;
}
