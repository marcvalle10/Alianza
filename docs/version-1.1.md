# Alianza Servicios 1.1 — incremento operativo

Estado: rama de trabajo `codex/servicios-v1.1`. No desplegar sobre la versión 1.0 publicada. Mantener `main` y `codex/publicacion-alianza` intactas.

## Flujo
- El informe conserva `createdBy` como autor; `clientUid` identifica a la cuenta cliente responsable dentro de la empresa. Un cliente crea para sí; administración selecciona un cliente activo. La asignación técnica sigue limitada a administración y al directorio de la empresa.
- Pendiente → Asignado → Programado (opcional) → En proceso. Hay etapas de espera de material/autorización y seguimiento. La visita requiere fecha y hora local capturada por administración y se almacena como Timestamp. La agenda muestra visitas abiertas, incluidas las vencidas.
- El personal asignado registra resultado y pruebas antes de solicitar conformidad. Durante la conformidad no se modifican archivos ni el trabajo. Técnico y cliente confirman por sus propias cuentas. Administración finaliza cuando existen ambas confirmaciones. Puede volver a En proceso antes de la primera firma; cancelar requiere motivo. Los expedientes concluidos/cancelados no se reabren en esta versión.
- Los cambios v2 crean un evento inmutable en `activity` con hora del servidor, actor, rol, estado resultante, responsable, técnico y fecha de visita. Firestore exige los dos documentos en la misma operación. Las conformidades se guardan en su colección propia.
- Avisos dentro de la app: último cambio relevante por expediente más próximos seguimientos y visitas. La interfaz permite ocultar el aviso durante la sesión de pantalla. No hay servicio push, correo ni distribución fuera de la app; se requerirá infraestructura de entrega y consentimiento adicional.
- Las vistas web y nativa conservan el PDF de cuatro páginas y las etiquetas del formato original. El estado adicional aparece junto a las opciones originales. Android usa bloques plegables y guarda el expediente desde el pie de pantalla.

## Laboratorio local seguro
1. En raíz: `npm ci` y `npm ci --prefix app`. Java 21 para Firebase Emulator.
2. `npm run emulators` (proyecto ficticio demo-alianza; Auth 9099, Firestore 8080, Storage 9199).
3. En otra terminal PowerShell:
   ```powershell
   $env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
   $env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
   node scripts/seed-emulators.mjs
   ```
4. En `app`: `npm run web`. Esta rama usa emuladores por defecto, aunque exista el archivo .env de la versión publicada. Las tres cuentas de seed son ficticias y locales. Para Android físico, define EXPO_PUBLIC_FIREBASE_EMULATOR_HOST como la IP de la PC y permite únicamente la red privada de pruebas.
5. Prueba crear como admin para cliente, asignar, guardar, programar, iniciar como técnico, completar trabajo, solicitar conformidad, firmar con las dos cuentas y finalizar como administración. Verifica agenda, avisos, bitácora y PDF.

## Migración y separación
El listado de un cliente v2 consulta `clientUid`. Antes de migrar un entorno antiguo, analizar en una copia de datos y vincular clientes responsables de los informes legados. No deducir una cuenta de un correo libre ni de un nombre. El script `scripts/migrate-workflow-emulator.mjs --check|--apply` funciona solo en el emulador de loopback; conserva el autor y fechas, utiliza un cliente autor elegible o marca el cliente como pendiente de identificar (null). Evita inventar bitácoras históricas. Reconciliar explícitamente los expedientes sin responsable y preservar las conformidades anteriores. No se ejecuta contra la nube.

Para staging, crear un **nuevo** Firebase, distinto del piloto anterior `alianza-a1bc3`. Copiar .env.example y configurar EXPO_PUBLIC_ALIANZA_ENV=staging, EXPO_PUBLIC_EXPECTED_FIREBASE_PROJECT_ID y los campos públicos del nuevo proyecto; EXPO_PUBLIC_USE_FIREBASE_EMULATORS=false. Reglas, cuentas, archivos y datos ficticios propios. La versión no habilita producción real: requiere aprobación del aviso de privacidad, retención, recuperación y revisión de dependencias. No publicar ni compilar una APK comercial antes de validar ese entorno separado. El proyecto Expo vinculado se conserva en app.json.

## Pruebas
- `npm run lint --prefix app`
- `npm run typecheck --prefix app`
- `npm run build:web --prefix app`
- `npm run test:rules` (con emuladores detenidos). Validación local: 27/27.
- `npx expo export --platform android --output-dir ../tmp/v11-android` desde app: exportación del bundle Android aprobada; no es una APK firmada.
- Ejecutar auditoría: `npm audit --omit=dev --package-lock-only --prefix app` y `npm audit --package-lock-only` en raíz.
- Auditoría 29-nov-2026: app 39 alertas (20 altas, 2 críticas); herramientas 58 (23 altas, 6 críticas). El intento de actualización compatible por npm audit fix --package-lock-only --ignore-scripts no se completó porque el registro no ofreció una versión requerida. No se aplicó --force ni se cambió el SDK. Resolver/reevaluar antes de producción y volver a probar; los avisos del grafo de dependencias no prueban un incidente.
- Prueba de interfaz opcional: con los emuladores recién iniciados y las cuentas de seed, exporta la web y ejecuta `node tests/ui-workflow.cjs` con Playwright disponible en el entorno de pruebas y Microsoft Edge instalado. El script bloquea conexiones fuera de loopback y verifica el recorrido y el PDF. La prueba local del 29-nov-2026 pasó con cliente, administración y técnico; se validó también la migración de un expediente legado.
- El flujo requiere nueva prueba Android física antes de emitir APK 1.1. Los avisos internos no equivalen a notificaciones push del sistema.

## Privacidad
La agenda y bitácora agregan fecha/hora de visita, rol, UID de participantes y actor del cambio. Se preserva el ámbito de empresa y la autorización del expediente. No se incorpora GPS, contactos del dispositivo, seguimiento de ubicación, IA ni nuevos proveedores de tratamiento. Los avisos son derivados de los datos accesibles en Firestore. Actualizar el inventario de privacidad y aprobación de retención antes del uso real.
