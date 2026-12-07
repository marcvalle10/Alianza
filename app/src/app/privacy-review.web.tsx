import { PrivacyReview } from '../components/PrivacyReview';
import { Shell, Title } from '../web/shared.web';
export default function PrivacyRoute() {
  return <Shell><Title eyebrow="PRIVACIDAD" title="Solicitudes de privacidad" /><PrivacyReview /></Shell>;
}
