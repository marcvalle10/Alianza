import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, type Timestamp } from 'firebase/firestore';
import { getFirebase, friendlyError } from './firebase';
import { useSession } from './session';

type Notice =
  ({ type: 'assignment' | 'schedule' | 'status' | 'client'; ticketId: string }
  | { type: 'quote'; quoteId: string; scopeType: 'ticket' | 'project'; scopeId: string })
  & { id: string; createdAt: Timestamp; readAt: Timestamp | null };
const notices = (tenant: string, uid: string) => collection(getFirebase().db, 'tenants', tenant, 'inboxes', uid, 'notices');

export function useNotices(enabled: boolean, unreadOnly: boolean) {
  const { user, membership } = useSession();
  const uid = user?.uid, tenant = membership?.tenantId;
  const [items, setItems] = useState<Notice[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    setItems([]);
    setError('');
    if (!enabled || !uid || !tenant) return;
    const source = notices(tenant, uid);
    const recent = orderBy('createdAt','desc');
    const feed = unreadOnly ? query(source, where('readAt','==',null), recent, limit(100)) : query(source, recent, limit(100));
    return onSnapshot(feed,
      snap => setItems(snap.docs.map(d => ({ ...d.data(), id: d.id } as Notice))),
      e => setError(friendlyError(e)),
    );
  }, [enabled, tenant, uid, unreadOnly]);
  async function toggle(notice: Notice) {
    if (!uid || !tenant) return;
    try {
      await updateDoc(doc(notices(tenant, uid), notice.id), { readAt: notice.readAt ? null : serverTimestamp() });
    } catch(e) { setError(friendlyError(e)); }
  }
  return { items, error, toggle };
}
