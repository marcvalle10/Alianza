import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, initializeAuth, inMemoryPersistence, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache, type Firestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

// The emulator is the default. Hosted builds must explicitly select their Firebase project.
export const environment = process.env.EXPO_PUBLIC_ALIANZA_ENV || 'emulator';
const emulator = environment === 'emulator' || process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true';
const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST || '127.0.0.1';
const storagePort = 9196;
export const storageOrigin = emulator ? `http://${emulatorHost}:${storagePort}` : 'https://firebasestorage.googleapis.com';
const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};
const pilotProjectId = 'alianza-a1bc3';
const allowedCloudProject = environment === 'pilot'
  ? config.projectId === pilotProjectId
  : environment === 'staging' && config.projectId !== pilotProjectId;
const validCloud = allowedCloudProject && Object.values(config).every(Boolean)
  && !config.projectId?.startsWith('demo-alianza')
  && config.projectId === process.env.EXPO_PUBLIC_EXPECTED_FIREBASE_PROJECT_ID
  && config.authDomain === `${config.projectId}.firebaseapp.com`
  && (!process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || [`${config.projectId}.firebasestorage.app`, `${config.projectId}.appspot.com`].includes(process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET));
export const firebaseConfigured = emulator || validCloud;
export const usingEmulators = emulator;
let services: { auth: Auth; db: Firestore; storage: FirebaseStorage | null; functions: Functions } | undefined;

// Lazy initialization: no Firebase instance until the user opens the connection.
export function getFirebase() {
  if (services) return services;
  if (!firebaseConfigured) throw new Error('Firebase todavía no está configurado.');
  const options = emulator ? { apiKey: 'demo-api-key', authDomain: 'demo-alianza-v15.firebaseapp.com', projectId: 'demo-alianza-v15', appId: 'demo-alianza-v15' } : config;
  const app = getApps().length ? getApp() : initializeApp(options);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  const bucket = emulator ? 'demo-alianza-v15.appspot.com' : process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const storage = bucket ? getStorage(app, `gs://${bucket}`) : null;
  const functions = getFunctions(app,'us-central1');
  if (emulator) {
    const host = emulatorHost;
    connectAuthEmulator(auth, `http://${host}:9096`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8086);
    connectFunctionsEmulator(functions,host,5007);
    if (storage) connectStorageEmulator(storage, host, storagePort);
  }
  services = { auth, db, storage, functions };
  return services;
}

export function friendlyError(error: unknown): string {
  const code = (error as { code?: string })?.code;
  const messages: Record<string, string> = {
    'record-conflict': 'Otra persona actualizó este expediente. Carga la versión guardada antes de continuar.',
    'auth/invalid-credential': 'No se pudo iniciar sesión. Revisa tu correo y contraseña.',
    'auth/invalid-login-credentials': 'No se pudo iniciar sesión. Revisa tu correo y contraseña.',
    'auth/invalid-email': 'El correo no tiene un formato válido.',
    'auth/email-already-in-use': 'No se pudo crear la cuenta. Intenta iniciar sesión o recuperar el acceso.',
    'auth/weak-password': 'Utiliza una contraseña de al menos 12 caracteres.',
    'auth/too-many-requests': 'Se hicieron demasiados intentos. Espera antes de volver a intentar.',
    'auth/network-request-failed': 'No se pudo conectar. Revisa tu conexión y vuelve a intentar.',
    'permission-denied': 'No tienes permiso para esta operación. Revisa la activación de tu cuenta.',
    'unavailable': 'El servicio no está disponible. Tus cambios no se han confirmado; vuelve a intentar.',
    'failed-precondition': 'Falta configuración de la base de datos. Contacta al administrador.',
    'auth/operation-not-allowed': 'El acceso por correo todavía no está habilitado en Firebase.',
  };
  return messages[code || ''] || (!code && error instanceof Error ? error.message : 'No se pudo completar la operación. Intenta nuevamente.');
}
