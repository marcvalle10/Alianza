import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, ui } from './ui';
import { activityLabels, roleNames, upcomingVisits, type Ticket, type TicketActivity } from '../domain/tickets';
import { watchActivity, watchTickets } from '../services/tickets';
import { useSession } from '../services/session';
import { friendlyError } from '../services/firebase';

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
  const [dismissed, setDismissed] = useState<string[]>([]);
  const now = Date.now();
  const visits = upcomingVisits(items);
  const list = screen === 'agenda' ? visits : items.filter(t => t.lastActivityId && t.lastActivityType && t.lastActivityType !== 'edit')
    .sort((a,b) => (b.updatedAt?.toDate().getTime() ?? 0) - (a.updatedAt?.toDate().getTime() ?? 0));
  const reminders = items.filter(t => (['Requiere seguimiento','Pendiente de conformidad'].includes(t.status) || (t.visitAt && t.visitAt.toDate().getTime() <= now + 48 * 60 * 60 * 1000)) && !['Concluido','Cancelado'].includes(t.status));
  const filtered = list.filter(t => !dismissed.includes(t.lastActivityId ?? t.id));
  return <View style={{ gap: 14 }}>
    <Text style={ui.subtitle}>{screen === 'agenda' ? 'Visitas programadas de tus servicios autorizados, ordenadas por fecha y hora local.' : 'Avisos dentro de la aplicación: asignaciones, estado y visitas. No se envían avisos al dispositivo cuando la app está cerrada.'}</Text>
    {screen === 'notifications' && <Text style={ui.notice}>Los avisos muestran el último cambio relevante de cada expediente. Puedes ocultarlos durante esta visita.</Text>}
    {screen === 'notifications' && reminders.length > 0 && <View style={ui.card}><Text style={ui.label}>Seguimientos y próximas visitas</Text>{reminders.map(t => <View key={t.id} style={{gap:6}}><Text>{t.request.company} · {t.status}</Text>{t.visitAt && <Text style={ui.subtitle}>{t.visitAt.toDate().toLocaleString('es-MX')}</Text>}<Button title="Consultar seguimiento" secondary onPress={() => router.push({pathname:'/tickets/[id]',params:{id:t.id}})} /></View>)}</View>}
    {error && <Text style={ui.error}>{error}</Text>}
    {loading && <Text>Cargando…</Text>}
    {!loading && !filtered.length && <View style={ui.card}><Text style={ui.label}>{screen === 'agenda' ? 'Sin visitas programadas' : 'Sin avisos pendientes'}</Text></View>}
    {filtered.map(t => <View style={ui.card} key={t.id}>
      <Text style={ui.label}>{screen === 'agenda' ? (t.visitAt!.toDate().getTime() < now ? 'Visita vencida' : 'Visita programada') : activityLabels[t.lastActivityType!]}</Text>
      <Text style={{ fontSize: 18, color: '#17394f', fontWeight: '700' }}>{t.request.company}</Text>
      <Text>{t.request.equipment} · {t.status}</Text>
      <Text style={ui.subtitle}>{screen === 'agenda' ? t.visitAt!.toDate().toLocaleString('es-MX') : t.updatedAt?.toDate().toLocaleString('es-MX')}</Text>
      <View style={ui.row}><Button title="Abrir expediente" onPress={() => router.push({ pathname: '/tickets/[id]', params: { id: t.id } })} />
        {screen === 'notifications' && <Button title="Ocultar" secondary onPress={() => setDismissed(d => [...d, t.lastActivityId ?? t.id])} />}</View>
    </View>)}
  </View>;
}
