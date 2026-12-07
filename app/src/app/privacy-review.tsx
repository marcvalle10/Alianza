import { Button, Page } from '../components/ui';
import { PrivacyReview } from '../components/PrivacyReview';
import { router } from 'expo-router';
export default function PrivacyRoute() {
  return <Page title="Solicitudes de privacidad"><Button title="Volver al perfil" secondary onPress={() => router.replace('/profile')} /><PrivacyReview /></Page>;
}
