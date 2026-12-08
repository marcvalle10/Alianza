import { fetch } from 'expo/fetch';
import type { StorageReference } from 'firebase/storage';
import { getFirebase, storageOrigin } from './firebase';
import { encodeStorageUpload } from './storage-upload-body';

export async function uploadAttachment(path: StorageReference, bytes: Uint8Array<ArrayBuffer>, contentType: string) {
  const { auth } = getFirebase();
  const account = auth.currentUser;
  if (!account?.emailVerified) throw new Error('Inicia sesión con una cuenta verificada para subir el archivo.');
  const token = await account.getIdToken();
  const request = encodeStorageUpload(path.fullPath, bytes, contentType);
  const url = storageOrigin + '/v0/b/' + encodeURIComponent(path.bucket) + '/o?name=' + encodeURIComponent(path.fullPath);
  const signal = new AbortController();
  const timer = setTimeout(() => signal.abort(), 25_000);
  try {
    const response = await fetch(url,{
      method:'POST',
      redirect:'error',
      headers:{
        Authorization:'Firebase '+token,
        'X-Goog-Upload-Protocol':'multipart',
        'Content-Type':request.contentType,
      },
      body:request.body,
      signal:signal.signal,
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error('Tu cuenta no tiene permiso para subir el archivo en este expediente.');
    }
    if (!response.ok) throw new Error('Firebase no confirmó la subida. Puedes volver a intentarlo.');
  } catch(e) {
    if (signal.signal.aborted) throw new Error('La conexión tardó demasiado. Puedes reintentar la subida.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
