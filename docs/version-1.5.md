# Alianza Servicios 1.5

## Pendientes operativos

- Administración puede abrir **Expedientes sin cliente** desde el tablero, revisar el folio y confirmar una cuenta cliente activa de la empresa. El cambio y la bitácora se guardan en la misma operación. Los expedientes cerrados, cancelados o en conformidad conservan su estado y acceso.
- El inicio reúne tareas por rol. Administración detecta asignaciones y cierres pendientes, el técnico ve sus visitas y servicios a atender, y el cliente ve cotizaciones y conformidades. Los cambios de asignación, visita, estado y cliente crean avisos internos para participantes autorizados. Marcar un aviso como leído guarda el estado en Firestore. Los avisos aparecen en la app.
- El perfil muestra el estado de las solicitudes de privacidad. El permiso `privacyManagers/{uid}` habilita la revisión y la resolución para el responsable designado. Registrar una eliminación verificada documenta una acción operativa ya realizada y comprobada. Para atender bajas sigue el procedimiento de [privacidad y operación](privacidad-operacion.md).

## Android y evidencias

- Los borradores de reporte y de trabajo se guardan de forma voluntaria en almacenamiento cifrado del dispositivo. La clave de acceso separa empresa, cuenta y expediente. Se pueden recuperar o eliminar desde el formulario. Caducan al consultarlos después de siete días. Si la versión del expediente cambió, la recuperación no sobrescribe el trabajo de otra persona.
- Se conservan las fotos principales del PDF original. El expediente también admite fotos adicionales de antes y después, selección desde archivos o cámara en Android y reintento de la foto seleccionada con el mismo identificador. El cliente autorizado puede leer las fotos. El estado de conformidad bloquea nuevas cargas.
- Android envía los archivos como datos binarios autenticados. Si la subida tarda más de 25 segundos, se puede volver a intentar desde la selección actual. Las reglas de Storage validan la cuenta, el expediente y su estado antes de guardar el archivo.

## Cotización y almacén

- Aprobar una cotización con materiales crea una tarea de surtido. Administración puede preparar tareas para cotizaciones aprobadas de versiones previas. Reservar comprueba existencias en una transacción y mantiene el stock físico. Liberar una reserva devuelve su saldo al disponible.
- Un consumo por ticket utiliza primero la reserva de su cotización o la del proyecto y luego las existencias disponibles. Una devolución devuelve lo asignado a su reserva activa. Las operaciones quedan registradas por actor, fecha y referencia. El cliente conserva acceso a sus cotizaciones y a las cantidades del expediente.

## Laboratorio

Node.js 22 y Java 21. Desde raíz, instala las dependencias con `npm ci`, `npm ci --prefix app` y `npm ci --prefix functions`. Desde PowerShell inicia el laboratorio.

```powershell
$env:EXPO_PUBLIC_ALIANZA_ENV='emulator'
$env:EXPO_PUBLIC_USE_FIREBASE_EMULATORS='true'
$env:FUNCTIONS_DISCOVERY_TIMEOUT='60'
npm run build:web --prefix app
npx firebase emulators:start --project demo-alianza-v15 --only auth,firestore,storage,functions,hosting
```

En otra terminal carga datos ficticios.

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8086'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9096'
node scripts/seed-emulators.mjs
node scripts/seed-catalog-emulator.mjs
node scripts/seed-commercial-emulator.mjs
```

Abre [Alianza Servicios 1.5](http://127.0.0.1:5006). Para la prueba principal usa el expediente `demo-sin-cliente` y las cuentas locales de administración y cliente de la [guía de laboratorio](version-1.3.md). Las pruebas de reglas y comerciales se corren con los emuladores de la 1.5 detenidos mediante `npm run test:rules` y `npm run test:commercial`.

El perfil Android `laboratorio` genera una APK interna conectada a los emuladores de esta PC desde Android Emulator. Supone acceso local a Firebase Emulator Suite. El perfil `preview` conserva su configuración separada. [Configuración de APK con Expo Build](https://docs.expo.dev/build-reference/apk/)

## Dependencias y datos

La auditoría del laboratorio registró **18 alertas en el backend, 3 críticas**, y **60 en el árbol de la app, 4 críticas**. Se reproduce con `npm audit --omit=dev --omit=optional` dentro de `functions` y `npm audit --omit=dev` en `app`.

- En el backend, `protobufjs` llega por Firestore y Functions, `proxy-addr` por Express y `websocket-driver` por la compatibilidad de Realtime Database del Admin SDK. La app utiliza Firestore como base de datos.
- En el árbol de la app, `cross-spawn` y `tar` llegan por la CLI de Expo. `protobufjs` y `websocket-driver` llegan por dependencias de Firebase. La alerta alta adicional corresponde a `fast-uri`, transitiva del complemento que configura la APK de laboratorio.
- El registro consultado no ofreció las versiones parcheadas compatibles de estos paquetes críticos. Los bloqueos y las pruebas de permisos no sustituyen la actualización de las dependencias.

La versión se valida con datos ficticios. El inventario y el esquema detallan qué se guarda en la cuenta, Firebase y el dispositivo. La publicación a clientes reales depende del aviso y los plazos aprobados, la revisión de dependencias y la comprobación de bajas y restauración.
