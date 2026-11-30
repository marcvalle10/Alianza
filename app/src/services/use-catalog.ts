import { useEffect, useState } from 'react';
import { emptyCatalog, type Catalog } from '../domain/catalog';
import { watchCatalog } from './catalog';
import { friendlyError } from './firebase';
import { useSession } from './session';
export function useCatalog(clientFilter?: string, enabled = true) {
  const { user, membership } = useSession();
  const scope = enabled && user && membership ? `${membership.tenantId}|${membership.role}|${user.uid}|${clientFilter || '*'}` : '';
  const [state,setState] = useState<{scope:string; catalog:Catalog; error:string}>({scope:'',catalog:emptyCatalog(),error:''});
  useEffect(()=>{
    if (!scope || !membership || !user) return;
    setState({scope,catalog:emptyCatalog(),error:''});
    return watchCatalog(membership,user.uid,catalog=>setState({scope,catalog,error:''}),e=>setState({scope,catalog:emptyCatalog(),error:friendlyError(e)}),clientFilter);
  },[scope]);
  return state.scope === scope ? state : {scope,catalog:emptyCatalog(),error:''};
}
