import { Redirect, router } from 'expo-router';
import { Page, Button } from '../components/ui';
import { ClientReconciliation } from '../components/WorkQueue';
import { useSession } from '../services/session';
export default function Reconcile() {
  const { user, membership } = useSession();
  if (!user?.emailVerified || membership?.role !== 'admin') return <Redirect href="/dashboard" />;
  return <Page title="Expedientes sin cliente">
    <Button title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')} />
    <ClientReconciliation key={membership.tenantId} />
  </Page>;
}
