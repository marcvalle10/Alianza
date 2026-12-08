// Encode the Storage upload as bytes. React Native Blob cannot concatenate ArrayBuffer views.
export function encodeStorageUpload(path: string, bytes: Uint8Array<ArrayBuffer>, contentType: string) {
  const boundary = 'alianza' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  const encoder = new TextEncoder();
  const metadata = JSON.stringify({ name:path, contentType, cacheControl:'private, no-store' });
  const prefix = encoder.encode(
    '--' + boundary + '\r\nContent-Type: application/json; charset=utf-8\r\n\r\n' + metadata
    + '\r\n--' + boundary + '\r\nContent-Type: ' + contentType + '\r\n\r\n',
  );
  const suffix = encoder.encode('\r\n--' + boundary + '--');
  const body = new Uint8Array(prefix.length + bytes.length + suffix.length);
  body.set(prefix);
  body.set(bytes,prefix.length);
  body.set(suffix,prefix.length+bytes.length);
  return { body, contentType:'multipart/related; boundary='+boundary };
}
