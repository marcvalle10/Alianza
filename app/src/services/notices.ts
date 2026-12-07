import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, type Timestamp } from 'firebase/firestore';
import { getFirebase, friendlyError } from './firebase';
import { useSession } from './session';

type Notice =
  ({ type: 'assignment' | 'schedule' | 'status' | 'client'; ticketId: string }
  | { type: 'quote'; quoteId: string; scopeType: 'ticket' | 'project'; scopeId: string })
  & { id: string; createdAt: Timestamp; readAt: Timestamp | null };
const notices = (tenant: string, uid: string) => collection(getFirebase().db, 'tenants', tenant, 'inboxes', uid, 'notices');

export function useNotices(enabled: boolean) {
  const { user, membership } = useSession();
  const uid = user?.uid, tenant = membership?.tenantId;
  const [items, setItems] = useState<Notice[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    setItems([]);
    setError('');
    if (!enabled || !uid || !tenant) return;
    return onSnapshot(query(notices(tenant, uid), orderBy('createdAt','desc'), limit(100)),
      snap => setItems(snap.docs.map(d => ({ ...d.data(), id: d.id } as Notice))),
      e => setError(friendlyError(e)),
    );
  }, [enabled, tenant, uid]);
  async function toggle(notice: Notice) {
    if (!uid || !tenant) return;
    try {
      await updateDoc(doc(notices(tenant, uid), notice.id), { readAt: notice.readAt ? null : serverTimestamp() });
    } catch(e) { setError(friendlyError(e)); }
  }
  return { items, error, toggle };
}
