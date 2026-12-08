import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Input, ui } from './ui';
import { CatalogSelect } from './CatalogLinks';
import { useSession } from '../services/session';
import { assignMissingClient, watchConformities, type Conformities } from '../services/tickets';
import { watchCompanyUsers, type CompanyUser } from '../services/users';
import { friendlyError } from '../services/firebase';
import { isTerminal, type Role, type Ticket } from '../domain/tickets';
import { useCommercial } from '../services/commercial';
import { useOperations } from './Operations';

export const missingClient = (ticket: Ticket) => ticket.workflowVersion === 2 && ticket.clientUid === null
  && !isTerminal(ticket) && ticket.status !== 'Pendiente de conformidad';

function openTicket(id: string) {
  router.push({ pathname: '/tickets/[id]', params: { id } });
}

function WorkCard({ ticket, label }: { ticket: Ticket; label: string }) {
  return <View style={{ gap: 5, paddingVertical: 7 }}>
    <Text style={ui.label}>{label}</Text>
    <Text>{ticket.request.company} · {ticket.request.equipment}</Text>
    <Text style={ui.subtitle}>{ticket.id}</Text>
    <Button title="Abrir expediente" secondary onPress={() => openTicket(ticket.id)} />
  </View>;
}

function ConformityTask({ ticket, role }: { ticket: Ticket; role: Role }) {
  const [entries, setEntries] = useState<Conformities>();
  useEffect(() => watchConformities(ticket.tenantId, ticket.id, setEntries, () => setEntries(undefined)), [ticket.tenantId, ticket.id]);
  if (!entries) return null;
  if (role === 'admin') return <WorkCard ticket={ticket} label={entries.client && entries.provider ? 'Finalizar servicio' : 'Esperando conformidades'} />;
  return entries[role === 'client' ? 'client' : 'provider'] ? null : <WorkCard ticket={ticket} label="Firmar conformidad" />;
}

export function WorkQueue({ tickets }: { tickets: Ticket[] }) {
  const { membership } = useSession();
  const role = membership?.role;
  const { data, error } = useCommercial(role === 'client');
  const [expanded, setExpanded] = useState(false);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = today.toDateString();
  const open = tickets.filter(t => !isTerminal(t));
  const orphans = role === 'admin' ? open.filter(missingClient) : [];
  const next = open.flatMap(t => {
    if (t.status === 'Pendiente de conformidad') return [{ ticket: t, label: '' }];
    const visit = t.visitAt?.toDate();
    if (role === 'admin' && !t.assignedTo) return [{ ticket: t, label: 'Asignar técnico' }];
    if (visit && ['Asignado','Programado'].includes(t.status) && visit < today) return [{ ticket: t, label: 'Visita vencida' }];
    if (visit?.toDateString() === date) return [{ ticket: t, label: 'Visita de hoy' }];
    if (role === 'technician' && ['Asignado','En proceso','Requiere seguimiento'].includes(t.status)) return [{ ticket: t, label: 'Atender servicio' }];
    return [];
  });
  const quotes = role === 'client' ? data.quotes.filter(q => q.status === 'sent') : [];
  return <View style={ui.card}>
    <Text style={ui.label}>Pendientes de tu cuenta</Text>
    {orphans.length > 0 && <Button title={`Asignar cliente · ${orphans.length}`} onPress={() => router.push('/reconcile')} />}
    {error && <Text style={ui.error}>{error}</Text>}
    {quotes.map(q => <View key={q.id} style={{ gap: 6 }}>
      <Text style={ui.label}>Revisar y autorizar cotización</Text><Text>{q.title}</Text>
      <Button title="Ver cotización pendiente" secondary onPress={() => router.push({
        pathname: '/commercial', params: { tab: 'quotes', scopeType: q.scopeType, scopeId: q.scopeId },
      })} />
    </View>)}
    {(expanded ? next : next.slice(0, 6)).map(({ ticket, label }) => label
      ? <WorkCard key={ticket.id} ticket={ticket} label={label} />
      : <ConformityTask key={ticket.id} ticket={ticket} role={role!} />)}
    {next.length > 6 && <Button title={expanded ? 'Ver menos' : 'Ver todos los pendientes de servicio'} secondary onPress={() => setExpanded(v => !v)} />}
    {!next.length && !orphans.length && !quotes.length && <Text style={ui.subtitle}>No hay acciones pendientes para esta cuenta.</Text>}
  </View>;
}

export function ClientReconciliation() {
  const { membership } = useSession();
  const { items, error: ticketError, loading } = useOperations();
  const [clients, setClients] = useState<CompanyUser[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Ticket>();
  const [clientUid, setClientUid] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (membership?.role !== 'admin') return;
    return watchCompanyUsers(membership.tenantId, users => setClients(users.filter(u => u.role === 'client' && u.active)), e => setError(friendlyError(e)));
  }, [membership?.tenantId, membership?.role]);
  if (membership?.role !== 'admin') return null;
  const rows = items.filter(missingClient).filter(t => `${t.id} ${t.request.company} ${t.request.equipment}`.toLowerCase().includes(search.trim().toLowerCase()));
  const options = clients.map(c => ({ value: c.uid, label: c.name }));
  async function save() {
    if (!membership || !selected || !confirm || !clients.some(c => c.uid === clientUid) || busy) return;
    setBusy(true);
    setError('');
    try {
      await assignMissingClient(membership, selected.id, clientUid, selected.updatedAt?.toDate().getTime() ?? null);
      setMessage('Cliente asignado. La cuenta ya puede consultar el expediente.');
      setSelected(undefined);
    } catch(e) {
      setError(friendlyError(e));
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }
  return <View style={{ gap: 12 }}>
    <Text style={ui.subtitle}>Vincula expedientes abiertos con una cuenta cliente activa de esta empresa.</Text>
    <Input label="Buscar por folio, empresa o equipo" value={search} onChange={setSearch} disabled={busy} />
    {(ticketError || error) && <Text style={ui.error}>{ticketError || error}</Text>}
    {message && <Text style={ui.notice}>{message}</Text>}
    {loading && <Text>Cargando expedientes…</Text>}
    {!loading && !rows.length && <Text>No hay expedientes abiertos sin cliente que coincidan.</Text>}
    {rows.map(t => <View key={t.id} style={ui.card}>
      <Text style={ui.label}>{t.request.company} · {t.request.equipment}</Text>
      <Text>{t.id} · {t.status}</Text>
      <Text style={ui.subtitle}>{t.request.contact} · {t.request.email}</Text>
      {selected?.id === t.id ? <>
        <CatalogSelect label="Cliente responsable" value={clientUid} options={options} disabled={busy} onChange={uid => { setClientUid(uid); setConfirm(false); }} />
        {confirm && <Text style={ui.notice}>La cuenta seleccionada podrá consultar este expediente y sus archivos. Confirma que corresponde al cliente.</Text>}
        <View style={ui.row}>
          <Button title={confirm ? 'Confirmar asignación' : 'Revisar asignación'} disabled={!clientUid || busy} onPress={() => confirm ? void save() : setConfirm(true)} />
          <Button title="Cancelar" secondary disabled={busy} onPress={() => setSelected(undefined)} />
        </View>
      </> : <View style={ui.row}>
        <Button title={`Seleccionar cliente · ${t.id}`} disabled={busy} onPress={() => { setSelected(t); setClientUid(''); setConfirm(false); setError(''); setMessage(''); }} />
        <Button title="Consultar expediente" secondary onPress={() => openTicket(t.id)} />
      </View>}
    </View>)}
  </View>;
}
