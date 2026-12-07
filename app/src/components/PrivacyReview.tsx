import { useEffect, useState } from 'react';
import { collection, collectionGroup, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, type Timestamp } from 'firebase/firestore';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, ui } from './ui';
import { useSession } from '../services/session';
import { getFirebase, friendlyError } from '../services/firebase';
import { privacyRequestTypes, type PrivacyRequest } from '../services/privacy';

type Review = { uid: string; id: string; type: PrivacyRequest; status?: 'submitted'|'reviewing'|'resolved'; createdAt: Timestamp; outcome?: string };
const statuses = { submitted: 'Recibida', reviewing: 'En revisión', resolved: 'Resuelta' };
type Outcome = 'completed' | 'erasure-verified' | 'declined';

export function usePrivacyAccess() {
  const { user } = useSession();
  const uid = user?.emailVerified ? user.uid : undefined;
  const [allowed, setAllowed] = useState<string>();
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(getFirebase().db,'privacyManagers',uid), s => setAllowed(s.exists() ? uid : undefined), () => setAllowed(undefined));
  }, [uid]);
  return Boolean(uid && uid === allowed);
}

function useRequests(review: boolean, enabled: boolean) {
  const { user } = useSession();
  const [items, setItems] = useState<Review[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    setItems([]); setError('');
    if (!user?.emailVerified || !enabled) return;
    const db = getFirebase().db;
    const source = review ? collectionGroup(db,'privacyRequests') : collection(db,'users',user.uid,'privacyRequests');
    return onSnapshot(query(source, orderBy('createdAt','desc'), limit(100)), snapshot => {
      setItems(snapshot.docs.map(d => ({ ...d.data(), id:d.id, uid:d.ref.parent.parent!.id } as Review)));
    }, e => setError(friendlyError(e)));
  }, [user?.uid, user?.emailVerified, review, enabled]);
  return { items, error };
}

function labelOf(row: Review) { return privacyRequestTypes.find(([key]) => key === row.type)?.[1] ?? row.type; }

export function PrivacyHistory() {
  const { items, error } = useRequests(false, true);
  const manager = usePrivacyAccess();
  return <View style={ui.card}>
    <Text style={ui.label}>Mis solicitudes de privacidad</Text>
    {error && <Text style={ui.error}>{error}</Text>}
    {!items.length && <Text style={ui.subtitle}>Sin solicitudes registradas.</Text>}
    {items.map(row => <Text key={row.id}>{labelOf(row)} · {statuses[row.status ?? 'submitted']} · {row.id}</Text>)}
    {manager && <Button title="Revisar solicitudes de privacidad" onPress={() => router.push('/privacy-review')} />}
  </View>;
}

export function PrivacyReview() {
  const manager = usePrivacyAccess();
  const { user } = useSession();
  const { items, error } = useRequests(true, manager);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [decision, setDecision] = useState<{ id: string; outcome: Outcome }>();
  async function save(row: Review, outcome?: Outcome) {
    if (!manager || !user || busy) return;
    setBusy(row.id); setProblem('');
    try {
      const ref = doc(getFirebase().db,'users',row.uid,'privacyRequests',row.id);
      await updateDoc(ref, outcome
        ? { status:'resolved', outcome, resolvedAt:serverTimestamp(), resolvedBy:user.uid }
        : { status:'reviewing', reviewedAt:serverTimestamp(), reviewedBy:user.uid });
      setDecision(undefined);
    } catch(e) { setProblem(friendlyError(e)); }
    finally { setBusy(''); }
  }
  if (!manager) return <Text style={ui.subtitle}>El acceso requiere la autorización de responsable de privacidad.</Text>;
  return <View style={{ gap: 12 }}>
    {(error || problem) && <Text style={ui.error}>{error || problem}</Text>}
    {!items.length && <Text>No hay solicitudes de privacidad registradas.</Text>}
    {items.map(row => <View style={ui.card} key={row.uid+'/'+row.id}>
      <Text style={ui.label}>{labelOf(row)} · {statuses[row.status ?? 'submitted']}</Text>
      <Text>Folio {row.id}</Text><Text style={ui.subtitle}>Cuenta {row.uid}</Text>
      {(!row.status || row.status === 'submitted') && <Button title="Iniciar revisión" disabled={!!busy} onPress={() => void save(row)} />}
      {row.status === 'reviewing' && (decision?.id === row.id ? <>
        <Text style={ui.notice}>{decision.outcome === 'erasure-verified'
          ? 'Confirma que verificaste la baja en Authentication, los datos en Firestore, los adjuntos en Storage y las excepciones de retención. Esta acción registra la revisión.'
          : 'Confirma que la decisión se comunicó al solicitante por el canal autorizado.'}</Text>
        <Button title="Confirmar resolución" disabled={!!busy} onPress={() => void save(row,decision.outcome)} />
        <Button title="Cancelar" secondary disabled={!!busy} onPress={() => setDecision(undefined)} />
      </> : <View style={ui.row}>
        <Button title={row.type === 'deletion' ? 'Registrar eliminación verificada' : 'Registrar atención'} disabled={!!busy}
          onPress={() => setDecision({ id:row.id, outcome:row.type === 'deletion' ? 'erasure-verified' : 'completed' })} />
        <Button title="Registrar rechazo" secondary disabled={!!busy} onPress={() => setDecision({ id:row.id, outcome:'declined' })} />
      </View>)}
    </View>)}
  </View>;
}
