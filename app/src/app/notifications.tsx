import { Redirect, router } from 'expo-router';
import { Button, Page } from '../components/ui';
import { OperationsPanel } from '../components/Operations';
import { useSession } from '../services/session';
export default function Notifications() {
  const { membership, user } = useSession();
  if (!membership || !user?.emailVerified) return <Redirect href="/" />;
  return <Page title="Avisos y seguimiento"><Button title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')} /><OperationsPanel key={membership.tenantId} screen="notifications" /></Page>;
}
