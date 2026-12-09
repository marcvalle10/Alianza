import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, ui } from './ui';
import { activityLabels, roleNames, upcomingVisits, type Ticket, type TicketActivity } from '../domain/tickets';
import { watchActivity, watchTickets } from '../services/tickets';
import { useSession } from '../services/session';
import { friendlyError } from '../services/firebase';
import { useNotices } from '../services/notices';

export function useActivity(ticket: Ticket | null) {
  const [entries, setEntries] = useState<TicketActivity[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    setEntries([]); setError('');
    if (!ticket) return;
    return watchActivity(ticket.tenantId, ticket.id, setEntries, e => setError(friendlyError(e)));
  }, [ticket?.tenantId, ticket?.id]);
  return { entries, error };
}
export function ActivityHistory({ ticket, people = [] }: { ticket: Ticket; people?: { uid: string; name: string }[] }) {
  const { membership } = useSession();
  const name = (uid: string) => people.find(p => p.uid === uid)?.name || uid;
  const { entries, error } = useActivity(ticket);
  return <View style={{ gap: 10 }}>
    {error ? <Text style={ui.error}>{error}</Text> : !entries.length ? <Text style={ui.subtitle}>No hay actividad registrada en esta versión del expediente.</Text> : entries.map(entry => <View key={entry.id} style={{ borderLeftColor: '#2380a4', borderLeftWidth: 3, paddingLeft: 12, gap: 4 }}>
      <Text style={ui.label}>{activityLabels[entry.type]} · {entry.status}</Text>
      <Text style={ui.subtitle}>{entry.at?.toDate().toLocaleString('es-MX') || 'Confirmando fecha'} · {roleNames[entry.actorRole]}{membership?.role === 'admin' ? ' · ' + name(entry.actorUid) : ''}</Text>
      {membership?.role === 'admin' && entry.assignedTo && <Text style={ui.subtitle}>Técnico: {name(entry.assignedTo)}</Text>}
      {entry.visitAt && <Text style={ui.subtitle}>Visita: {entry.visitAt.toDate().toLocaleString('es-MX')}</Text>}
      {entry.links && <Text style={ui.subtitle}>{entry.links.siteId ? 'Sucursal vinculada' : 'Sin vínculo de sucursal'}{entry.links.assetId ? ' · Equipo vinculado' : ''}{entry.links.projectId ? ' · Proyecto vinculado' : ''}</Text>}
      {entry.cancellationReason && <Text>Motivo: {entry.cancellationReason}</Text>}
    </View>)}
  </View>;
}
export function useOperations() {
  const { user, membership } = useSession();
  const [items, setItems] = useState<Ticket[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setItems([]); setError(''); setLoading(true);
    if (!membership || !user) { setLoading(false); return; }
    return watchTickets(membership, user.uid, data => { setItems(data); setLoading(false); }, e => { setError(friendlyError(e)); setLoading(false); });
  }, [user?.uid, membership?.tenantId, membership?.role]);
  return { items, error, loading };
}
export function OperationsPanel({ screen }: { screen: 'agenda' | 'notifications' }) {
  const { items, error, loading } = useOperations();
  const [unreadOnly, setUnreadOnly] = useState(true);
  const { items: notices, error: noticeError, toggle } = useNotices(screen === 'notifications', unreadOnly);
  const now = Date.now();
  const visits = upcomingVisits(items);
  const reminders = items.filter(t => (['Requiere seguimiento','Pendiente de conformidad'].includes(t.status)
    || (t.visitAt && t.visitAt.toDate().getTime() <= now + 48 * 60 * 60 * 1000)) && !['Concluido','Cancelado'].includes(t.status));
  const visible = notices.filter(n => (!unreadOnly || !n.readAt) && (n.type === 'quote' || items.some(t => t.id === n.ticketId)));
  const open = (id: string) => router.push({pathname:'/tickets/[id]',params:{id}});
  return <View style={{ gap: 14 }}>
    {(error || noticeError) && <Text style={ui.error}>{error || noticeError}</Text>}
    {loading && <Text>Cargando…</Text>}
    {screen === 'agenda' ? <>
      {!loading && !visits.length && <Text style={ui.subtitle}>Sin visitas programadas.</Text>}
      {visits.map(t => <View style={ui.card} key={t.id}>
        <Text style={ui.label}>{t.visitAt!.toDate().getTime() < now ? 'Visita vencida' : 'Visita programada'}</Text>
        <Text>{t.request.company} · {t.request.equipment}</Text>
        <Text style={ui.subtitle}>{t.visitAt!.toDate().toLocaleString('es-MX')}</Text>
        <Button title="Abrir expediente" secondary onPress={() => open(t.id)} />
      </View>)}
    </> : <>
      {reminders.length > 0 && <View style={ui.card}>
        <Text style={ui.label}>Seguimientos y próximas visitas</Text>
        {reminders.map(t => <View key={t.id} style={{gap:6}}>
          <Text>{t.request.company} · {t.status}</Text>
          {t.visitAt && <Text style={ui.subtitle}>{t.visitAt.toDate().toLocaleString('es-MX')}</Text>}
          <Button title="Consultar seguimiento" secondary onPress={() => open(t.id)} />
        </View>)}
      </View>}
      <Button title={unreadOnly ? 'Ver todos los avisos' : 'Ver solo pendientes'} secondary onPress={() => setUnreadOnly(v => !v)} />
      {!loading && !visible.length && <Text>Sin avisos en esta vista.</Text>}
      {visible.map(n => <View key={n.id} style={ui.card}>
        <Text style={ui.label}>{n.type === 'quote' ? 'Cotización pendiente de revisión' : activityLabels[n.type]}</Text>
        <Text style={ui.subtitle}>{n.createdAt?.toDate().toLocaleString('es-MX')} · {n.readAt ? 'Leído' : 'Pendiente'}</Text>
        <View style={ui.row}>
          <Button title={n.type === 'quote' ? 'Abrir cotización' : 'Abrir expediente'} onPress={() => {
            if (n.type === 'quote') router.push({pathname:'/commercial',params:{tab:'quotes',scopeType:n.scopeType,scopeId:n.scopeId,quoteId:n.quoteId}});
            else open(n.ticketId);
          }} />
          <Button title={n.readAt ? 'Volver a marcar pendiente' : 'Marcar como leído'} secondary onPress={() => void toggle(n)} />
        </View>
      </View>)}
    </>}
  </View>;
}
