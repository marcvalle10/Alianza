import { uploadBytes, type StorageReference } from 'firebase/storage';

export async function uploadAttachment(path: StorageReference, bytes: Uint8Array<ArrayBuffer>, contentType: string) {
  await uploadBytes(path,bytes,{contentType,cacheControl:'private, no-store'});
}
