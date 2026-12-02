# Alianza Servicios 1.4

La rama `codex/servicios-v1.4` actualiza dependencias y separa el laboratorio actual del de la 1.3. Incluye el catálogo, las existencias, las cotizaciones, la decisión del cliente, el consumo, los gastos y la exportación de cotizaciones en PDF. La aplicación sigue en Expo SDK 54.

La rama `codex/publicacion-alianza` añade el modo `pilot` para compilar la web contra el proyecto `alianza-a1bc3`. La etiqueta `v1.0.0` identifica el código de la publicación anterior. El piloto usa cuentas y datos ficticios.

## Entorno local

El proyecto ficticio de Firebase es `demo-alianza-v14`. Usa Node.js 22 y Java 21. Para iniciar el laboratorio desde la raíz del repositorio, ejecuta estos comandos en PowerShell.

```powershell
npm ci
npm ci --prefix app
Push-Location functions
npm ci --ignore-scripts
Pop-Location
$env:EXPO_PUBLIC_USE_FIREBASE_EMULATORS = 'true'
npm run build:web --prefix app
$env:FUNCTIONS_DISCOVERY_TIMEOUT = '45'
npx firebase emulators:start --project demo-alianza-v14 --only auth,firestore,storage,functions,hosting
```

Con la suite en ejecución, prepara las cuentas y ejemplos ficticios en otra terminal.

```powershell
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8084'
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9095'
node scripts/seed-emulators.mjs
node scripts/seed-catalog-emulator.mjs
node scripts/seed-commercial-emulator.mjs
```

Abre [Alianza Servicios 1.4](http://127.0.0.1:5004) en el mismo equipo. Las cuentas ficticias reproducibles figuran en la [guía de la versión 1.3](version-1.3.md). Los emuladores guardan el estado en memoria por defecto. Los scripts pueden ejecutarse de nuevo en el laboratorio.

| Servicio | Puerto de la 1.4 |
|---|---:|
| Hosting | 5004 |
| Functions | 5005 |
| Firestore | 8084 |
| Authentication | 9095 |
| Storage | 9195 |
| Suite de emuladores | 4004 |

## Dependencias y auditoría

- Se actualizó el SDK cliente de Firebase de 12.4.0 a 12.19.0 y las utilidades de pruebas de reglas de 5.0.0 a 5.0.2.
- El backend instala Firestore de forma explícita y omite dependencias opcionales. Entre ellas está el SDK de Cloud Storage del servidor, que el backend comercial no utiliza. La aplicación conserva Firebase Storage para sus adjuntos.
- La combinación evaluada con Admin 14.0.0 y Functions 7.4.0 agregaba una alerta crítica en el backend. Se conservaron Admin 13.10.0, Functions 6.6.0 y CLI 14.17.0.

Medición del 1 de diciembre de 2026 con npm audit.

| Alcance | 1.3 total / críticas | 1.4 total / críticas |
|---|---:|---:|
| Backend, dependencias de producción | 20 / 3 | 18 / 3 |
| App, dependencias de producción | 46 / 4 | 46 / 4 |
| Herramientas de desarrollo y CI | 59 / 7 | 58 / 6 |

Para repetir la medición, ejecuta `npm audit --omit=dev --omit=optional` dentro de `functions`, `npm audit --omit=dev` dentro de `app` y `npm audit` en la raíz. El backend de la 1.3 se mide con `npm audit --omit=dev` porque su instalación incluye las dependencias opcionales. Cada cifra incluye rutas de dependencias afectadas. Los resultados cambian con el registro de avisos.

Siguen abiertas alertas críticas en `protobufjs`, `proxy-addr` y `websocket-driver` del backend. El registro consultado no ofrecía versiones parcheadas compatibles. Usar datos ficticios en el laboratorio y en el piloto web.

## Verificación

Desde la raíz, con los emuladores de la 1.4 detenidos, ejecuta `npm run test:rules` y `npm run test:commercial`. Conserva `FUNCTIONS_DISCOVERY_TIMEOUT=45` en la terminal de pruebas para dar tiempo al arranque de Functions. CI también ejecuta el linter, TypeScript y la exportación de los bundles web y Android. La exportación de Android genera un bundle de JavaScript.
