import { Redirect, router } from 'expo-router';
import { Button, Page } from '../components/ui';
import { CatalogPanel } from '../components/CatalogPanel';
import { useSession } from '../services/session';
export default function CatalogScreen(){
  const {membership,user}=useSession();
  if(!membership||!user?.emailVerified)return <Redirect href="/"/>;
  return <Page title="Directorio y proyectos"><Button title="Volver al inicio" secondary onPress={()=>router.replace('/dashboard')}/><CatalogPanel key={membership.tenantId+'|'+membership.role}/></Page>;
}
