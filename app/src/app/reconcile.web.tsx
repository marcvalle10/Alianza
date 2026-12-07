import { Redirect } from 'expo-router';
import { Shell, Title } from '../web/shared.web';
import { ClientReconciliation } from '../components/WorkQueue';
import { useSession } from '../services/session';
export default function Reconcile() {
  const { user, membership, loading } = useSession();
  if (loading) return <p role="status">Comprobando acceso…</p>;
  if (!user?.emailVerified || membership?.role !== 'admin') return <Redirect href="/dashboard" />;
  return <Shell><Title eyebrow="SERVICIOS" title="Expedientes sin cliente" /><ClientReconciliation key={membership.tenantId} /></Shell>;
}
