import { useEffect, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Page, ui } from '../components/ui';
import { dashboardStatuses, statusGroup, isTerminal, upcomingVisits, type Ticket } from '../domain/tickets';
import { friendlyError } from '../services/firebase';
import { useSession } from '../services/session';
import { watchTickets } from '../services/tickets';
import { WorkQueue } from '../components/WorkQueue';

export default function Dashboard() {
  const { membership } = useSession();
  return <DashboardContent key={membership?.tenantId} />;
}

function DashboardContent() {
  const { user, membership, memberships, selectCompany, canManageAccess, companyNames } = useSession();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (user && membership) return watchTickets(membership, user.uid, setTickets, e => setError(friendlyError(e)));
  }, [user?.uid, membership?.tenantId, membership?.role]);
  if (!user || !membership) return <Redirect href={canManageAccess ? '/users' : '/'} />;
  return <Page title={membership.name ? `Hola, ${membership.name}` : 'Gestión de servicios'}>
    <Text style={ui.subtitle}>Empresa activa · {companyNames[membership.tenantId] || membership.tenantId}</Text>
    {memberships.length > 1 && <View style={ui.card}>
      <Text style={ui.label}>Cambiar empresa</Text>
      <View style={ui.row}>{memberships.map(scope => <Button key={scope.tenantId} title={companyNames[scope.tenantId] || scope.tenantId}
        secondary={scope.tenantId !== membership.tenantId} onPress={() => selectCompany(scope.tenantId)} />)}</View>
    </View>}
    {tickets && <WorkQueue tickets={tickets} />}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {dashboardStatuses.map(status => <View style={[ui.card, { flexGrow: 1, flexBasis: '44%', padding: 14, backgroundColor: status === 'Pendiente' ? '#edf5fa' : '#fff' }]} key={status}><Text style={ui.label}>{status}</Text><Text style={[ui.title, {fontSize: 32}]}>{tickets?.filter(ticket => statusGroup(ticket.status) === status).length ?? '—'}</Text><Button title="Ver servicios" secondary onPress={() => router.push({ pathname: '/tickets', params: { status: status + ' (grupo)' } })} /></View>)}
    </View>
    <View style={[ui.card, {backgroundColor:'#17394f', borderColor:'#17394f'}]}><Text style={{color:'#fff',fontWeight:'700',fontSize:19}}>Tu jornada de servicios</Text><Text style={{color:'#dae8f1'}}>{tickets ? upcomingVisits(tickets).length : '—'} visitas programadas · {tickets?.filter(t => t.status === 'Pendiente de conformidad').length ?? '—'} por confirmar</Text><Button title="Consultar agenda" secondary onPress={() => router.push('/agenda')} /><Button title="Avisos y seguimiento" secondary onPress={() => router.push('/notifications')} /></View>
    <View style={ui.card}><Text style={ui.label}>Atención prioritaria</Text>{tickets?.filter(t => !isTerminal(t) && ['Urgente','Alta'].includes(t.request.priority)).slice(0,4).map(t => <View key={t.id}><Text style={ui.label}>{t.request.company} · {t.request.priority}</Text><Text style={ui.subtitle}>{t.request.equipment} · {t.status}</Text><Button title="Abrir expediente" secondary onPress={() => router.push({pathname:'/tickets/[id]',params:{id:t.id}})} /></View>)}{tickets && !tickets.some(t => !isTerminal(t) && ['Urgente','Alta'].includes(t.request.priority)) && <Text style={ui.subtitle}>No tienes servicios de alta prioridad abiertos.</Text>}</View>
    {error ? <Text style={ui.error}>{error}</Text> : null}
    <Button title={membership.role==='technician'?'Mis proyectos':'Clientes, sucursales, equipos y proyectos'} onPress={()=>router.push('/catalog')} />
    <Button title={membership.role==='client'?'Mis cotizaciones':membership.role==='technician'?'Materiales e inventario':'Gestión comercial'} onPress={()=>router.push('/commercial')} />
    <Button title="Ver todos los servicios" onPress={() => router.push('/tickets')} />
    {membership.role !== 'technician' && <Button title="Nuevo reporte" onPress={() => router.push('/tickets/new')} />}
    {(canManageAccess || membership.role === 'admin') && <Button title="Usuarios y permisos" secondary onPress={() => router.push('/users')} />}
    <Button title="Perfil y seguridad" secondary onPress={() => router.push('/profile')} />
  </Page>;
}
