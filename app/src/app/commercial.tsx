import { Redirect, router } from 'expo-router';
import { Button, Page } from '../components/ui';
import { CommercialPanel } from '../components/CommercialPanel';
import { useSession } from '../services/session';
export default function CommercialScreen(){
  const {membership,user}=useSession();
  if(!membership||!user?.emailVerified)return <Redirect href="/"/>;
  return <Page title="Gestión comercial"><Button title="Volver al inicio" secondary onPress={()=>router.replace('/dashboard')}/><CommercialPanel key={membership.tenantId+'|'+membership.role}/></Page>;
}
