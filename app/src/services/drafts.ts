import * as SecureStore from 'expo-secure-store';

const chunkSize = 400;
const maxAge = 7 * 24 * 60 * 60 * 1000;
type Manifest = { generation: string; count: number; expires: number };
const manifestKey = (scope: string) => 'alianza.draft.' + scope;
const chunkKey = (scope: string, manifest: Manifest, index: number) => manifestKey(scope) + '.' + manifest.generation + '.' + index;
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
async function manifest(scope: string): Promise<Manifest | null> {
  const raw = await SecureStore.getItemAsync(manifestKey(scope), options);
  return raw ? JSON.parse(raw) as Manifest : null;
}
async function removeChunks(scope: string, item: Manifest) {
  for (let i = 0; i < item.count; i++) await SecureStore.deleteItemAsync(chunkKey(scope, item, i), options);
}
export async function clearLocalDraft(scope: string) {
  const current = await manifest(scope);
  if (!current) return;
  await removeChunks(scope, current);
  await SecureStore.deleteItemAsync(manifestKey(scope), options);
}
export async function readLocalDraft<T>(scope: string): Promise<T | null> {
  const current = await manifest(scope);
  if (!current) return null;
  if (current.expires <= Date.now()) { await clearLocalDraft(scope); return null; }
  const parts = [];
  for (let i = 0; i < current.count; i++) {
    const part = await SecureStore.getItemAsync(chunkKey(scope, current, i), options);
    if (part === null) throw new Error('El borrador guardado está incompleto.');
    parts.push(part);
  }
  return JSON.parse(parts.join('')) as T;
}
export async function saveLocalDraft<T>(scope: string, data: T) {
  const chars = Array.from(JSON.stringify(data));
  if (chars.length > 64_000) throw new Error('El borrador supera el espacio local disponible.');
  const prior = await manifest(scope);
  const next = { generation: Date.now().toString(36), count: Math.ceil(chars.length / chunkSize), expires: Date.now() + maxAge };
  try {
    for (let i = 0; i < next.count; i++) {
      await SecureStore.setItemAsync(chunkKey(scope, next, i), chars.slice(i * chunkSize, (i + 1) * chunkSize).join(''), options);
    }
    await SecureStore.setItemAsync(manifestKey(scope), JSON.stringify(next), options);
  } catch (e) {
    await removeChunks(scope,next).catch(() => undefined);
    throw e;
  }
  if (prior) await removeChunks(scope,prior).catch(() => undefined);
}
