# Alianza Servicios 1.2 — directorio, activos y proyectos

Incremento independiente en `codex/servicios-v1.2`, basado en la 1.1. No publicar sobre el piloto 1.0; no se han modificado datos de la nube.

## Módulos y funcionamiento

- **Clientes:** ficha comercial y contacto opcional vinculados al UID de una cuenta cliente activa de la empresa seleccionada. El alta de cuentas y la suspensión siguen en Usuarios y permisos. La ficha no da permisos por sí sola.
- **Sucursales:** nombre, domicilio, departamento y contacto en sitio. Una sucursal pertenece a un cliente; el cliente no puede cambiarse después del alta.
- **Equipos:** nombre, marca, modelo, serie/inventario, ubicación manual y notas. Cada registro pertenece a una sucursal (inmutable para mantener su historial). Consultar los tickets vinculados desde la ficha. Crear un reporte desde una sucursal o equipo con referencias precargadas.
- **Proyectos:** nombre, alcance, cliente y sucursal, técnico líder opcional, fechas de inicio/objetivo, estado Planeado / En curso / En pausa / Finalizado / Cancelado y tickets como órdenes de trabajo. El avance mostrado es tickets Concluidos / tickets no Cancelados visibles para la cuenta (0% cuando no hay). El estado del proyecto es administrativo y no concluye ni cancela tickets automáticamente. El técnico líder puede consultar su proyecto, pero solo sus tickets asignados; la cifra de avance en esa vista es parcial.
- **Vínculos:** al dar de alta un ticket o desde su proyecto, seleccionar sucursal, equipo y proyecto; el botón de autocompletar solo rellena campos vacíos. Administración puede vincular expedientes 1.1 abiertos mediante una operación independiente con bitácora. Los tickets finalizados/cancelados o pendientes de conformidad no se pueden revincular. El PDF original y los datos originales del reporte no se modifican.

## Seguridad y datos

| Colección por empresa | Lectura | Escritura |
| --- | --- | --- |
| clients/{clientUid} | admin de empresa / cliente propietario | admin |
| sites/{siteId} | admin de empresa / cliente propietario | admin |
| assets/{assetId} | admin de empresa / cliente propietario | admin |
| projects/{projectId} | admin de empresa / cliente propietario / técnico líder activo | admin |
| tickets/{ticketId} | permisos de 1.1 (cliente responsable o técnico asignado, además de admin) | permisos por rol y fase de 1.1; modificación de vínculos solo por admin cuando abierto |

Las referencias son IDs de documentos de la misma empresa, cliente y sucursal. El evento de creación/vinculación y el ticket se validan conjuntamente en el lote atómico. No se permiten nuevos vínculos a perfiles/sucursales/equipos archivados ni proyectos cerrados. Archivar no borra datos históricos ni revoca la cuenta; la suspensión de acceso se realiza por separado en Usuarios y permisos. No se permite eliminar documentos desde la app.

El esquema está en `database/schema.json`. Los tickets de 1.1 que carecen de `links` siguen siendo válidos: no necesitan una migración de catálogo ni se infieren responsables por nombre o correo. Para datos legados anteriores a 1.1 aplicar previamente el procedimiento de la versión 1.1 en una copia segura. Los proyectos no amplían los permisos de los técnicos sobre los expedientes.

## Entorno local

1. Instalar las dependencias con `npm ci` en raíz y en app.
2. Con Java 21: `npm run emulators` desde raíz. Los datos, reglas y cuentas son locales por defecto.
3. En otra consola PowerShell, preparar cuentas y ejemplos:
   ```powershell
   $env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
   $env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
   node scripts/seed-emulators.mjs
   node scripts/seed-catalog-emulator.mjs
   ```
4. `npm run web --prefix app` o exportar `npm run build:web --prefix app` y probar Hosting local. Los scripts de seed nunca conectan a la nube y no sobrescriben fichas existentes.
5. Acceder con las cuentas ficticias existentes de administración, cliente y técnico. Desde Inicio, entrar en Directorio y proyectos (Mis proyectos para técnicos).

## Pruebas
- Lint, TypeScript, exportación web y bundle Android aprobados localmente.
- `npm run test:rules` con emuladores detenidos: 31/31 aprobadas; incluye las reglas previas, directorio, aislamiento, validación de referencias, archivado y enlace con bitácora.
- Con laboratorio limpio y cuentas de seed (sin catálogo), web exportada y Playwright + Edge disponible, ejecutar `node tests/ui-catalog.cjs`; después `node tests/ui-workflow.cjs` para el flujo de la 1.1. Los scripts solo permiten peticiones a loopback. Ambos pasaron el 30-nov-2026: se cerró un ticket vinculado y el proyecto avanzó del 0 al 50 %, se archivó/reactivó el equipo con historial y se conservó el PDF de cuatro páginas.
- No se ha generado una APK firmada para la 1.2; primero validar cliente, técnico y admin en dispositivo físico y preparar Firebase staging separado, según la guía 1.1.

## Privacidad y límites
Se amplía el inventario con nombres comerciales, datos de contacto, domicilio del sitio, identificador de inventario, descripciones, referencias y fechas de proyecto. No hay captura de ubicación GPS, pagos ni nuevo SDK de terceros. Los datos se mantienen según la política pendiente de aprobación; archivado operativo no equivale a supresión ARCO. Para clientes reales revisar retención, aviso y peticiones de eliminación, dependencia de Firebase y auditoría del piloto. La lista de catálogos y tickets se suscribe al ámbito autorizado; si crece el volumen, agregar paginación e índices sin ampliar acceso. Cotizaciones comerciales por partidas, inventario de materiales, garantías, QR y notificaciones push quedan para incrementos posteriores.
