# Alianza Servicios 1.3 — gestión comercial e inventario

Rama `codex/servicios-v1.3`. Mantiene los tickets, conformidades, expedientes, proyectos y PDF de la 1.2. El piloto público y la vista local 1.2 no se modifican.

## Módulos

- **Productos y refacciones:** SKU único por empresa, descripción, tipo material o servicio, unidad y precio de venta en MXN sin IVA. Los productos pueden editarse o archivarse cuando no tienen existencias. SKU, tipo y unidad permanecen inmutables.
- **Inventario:** entradas con costo unitario, costo promedio ponderado por unidad, cantidades en milésimas y registro inmutable de entradas, consumos y devoluciones completas. Las piezas y servicios exigen cantidad entera. Las cotizaciones no reservan ni descuentan existencias; el consumo de material sí las descuenta en una transacción que no admite stock negativo.
- **Cotizaciones:** borrador por ticket o proyecto, 1–50 partidas, precio de catálogo modificable por administración en el borrador, captura de cantidad, condiciones e IVA configurable (16% en los ejemplos). Los nombres, marca, descripción, unidades y precios quedan como instantánea. El servidor recalcula los importes usando centavos, calcula el IVA sobre el subtotal y conserva la revisión. El borrador no es visible al cliente; al enviarlo, se bloquea su edición. Solo el cliente responsable con cuenta verificada puede aprobar o rechazar confirmando el importe vigente. Administradores pueden cancelar borradores o propuestas enviadas; no anular una ya aprobada. Una propuesta base aprobada por ticket/proyecto evita contar dos veces versiones. Ampliaciones comerciales y órdenes de cambio posteriores a una aprobación son trabajo futuro.
- **Materiales utilizados:** administración o técnico asignado registran consumos en tickets abiertos. El movimiento privado incluye costo neto en centavos; la ficha del ticket muestra cantidades sin costos internos. El proyecto se determina al registrar el movimiento. Las devoluciones de consumos y reversiones de gastos son completas, una por registro, mediante asientos inversos; se mantiene el historial.
- **Costos reales:** administración registra mano de obra, traslado y otros costos antes de IVA, vinculados a un ticket abierto. La comparación por proyecto o ticket muestra presupuesto aprobado (subtotal neto), consumo neto de almacén, gastos reales y diferencia. No añade cotizaciones de los tickets al presupuesto de proyecto para evitar doble contabilización; no se identifica la diferencia como utilidad fiscal o contable.
- **PDF:** cotización comercial con partidas, IVA, total, condiciones y decisión registrada, con paginación para múltiples partidas. El PDF de cuatro páginas del expediente original sigue independiente.

## Arquitectura y reglas de acceso

Las escrituras comerciales se ejecutan exclusivamente en la función callable `commercialCommand`. El backend valida el ID token, verificación de correo y pertenencia a empresa (membresía vigente, con compatibilidad legado), ámbito del cliente/técnico, fechas de cierre, revisión y cantidades. Se utilizan transacciones Firestore para el catálogo/SKU, las existencias, el costo promedio, movimientos, gastos, aprobación única y devolución. Se registra un ID de operación junto con huella SHA-256 del contenido para que repetir la misma petición no repita el movimiento. Las reglas deniegan escrituras comerciales desde el SDK cliente y protegen las lecturas.

| Recurso | Administración | Técnico activo | Cliente |
|---|---|---|---|
| Productos, existencia | lectura/gestión | lectura de almacén | no |
| Costos internos, gastos, movimientos | lectura/gestión | no | no |
| Cotizaciones | gestión | no | sus propuestas enviadas y decisión |
| Materiales de ticket | lectura y consumo | lectura y consumo solo asignados | lectura de sus tickets, sin costos |
| Presupuesto | consulta/registro de gastos | no | no |

Se crea un candado de referencia para tickets con actividad comercial para no alterar su atribución a proyectos. No afecta las transiciones operativas ni las conformidades. No se crean facturas electrónicas, cobros, cuentas bancarias ni información de pago. El envío de la propuesta es visibilidad en la cuenta del cliente, no un correo o push externo.

## Entorno aislado y ejecución

Se utiliza `demo-alianza-v13`. La vista 1.2 anterior conserva sus puertos y su carpeta app/dist; la compilación web 1.3 se genera en app/dist-v13.

| Emulador | Puerto 1.3 |
|---|---:|
| Web Hosting | 5002 |
| Functions | 5003 |
| Firestore | 8082 |
| Auth | 9097 |
| Storage | 9197 |
| Suite UI | 4002 |

1. Instalar dependencias con `npm ci`, `npm ci --prefix app` y `npm ci --prefix functions` (Node 22 y Java 21 recomendados). 
2. Desde raíz: `npm run build:web --prefix app`; iniciar Hosting local y emuladores con `npx firebase emulators:start --project demo-alianza-v13 --only auth,firestore,storage,functions,hosting`.
3. En una segunda terminal PowerShell:
   ```powershell
   $env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8082'
   $env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9097'
   node scripts/seed-emulators.mjs
   node scripts/seed-catalog-emulator.mjs
   node scripts/seed-commercial-emulator.mjs
   ```
4. Abrir http://127.0.0.1:5002, acceder con admin@example.test, technician@example.test o client@example.test (contraseña de laboratorio Demo-Alianza-2026!) y entrar en Gestión comercial / Materiales e inventario / Mis cotizaciones.
5. Los scripts de demostración tienen guardas de puertos y se aplican únicamente a los emuladores; no sobrescriben datos existentes. Las operaciones comerciales de ejemplo usan el backend con IDs idempotentes.

## Pruebas y dependencias

- `npm run lint --prefix app`; `npm run typecheck --prefix app`; `npm run build:web --prefix app`; exportación Android.
- `npm run test:rules` y `npm run test:commercial` con los emuladores **1.3** detenidos (no es necesario detener la 1.2). CI instala functions y ejecuta ambas suites. Resultados locales: 32/32 reglas y 6/6 pruebas comerciales, con roles, concurrencia, idempotencia, costo promedio, aprobación y rechazo.
- Con emuladores 1.3 limpios, cuentas de seed y catálogo, Playwright y Edge: `node tests/ui-commercial.cjs` verifica alta, recepción, cotización, autorización, PDF, consumo, gasto y presupuesto. Las pruebas usan exclusivamente loopback; pasaron el 30-nov-2026 junto a las regresiones UI 1.1 y 1.2. Se verificó el PDF de una página y una cotización de 35 partidas en seis páginas, sin recortes.
- El backend requiere además de Firebase Auth y Firestore una función Cloud Functions (SDK 6.6.0 compatible con Firebase CLI del repositorio, Admin SDK 13.10.0, runtime Node.js 22 para nube). El último SDK de funciones 7 retiró una API que usa la CLI instalada; no se aplica una migración incompatible. La auditoría de dependencias del backend informó 16 alertas (10 moderadas, 4 altas y 2 críticas), incluso después de actualizaciones sin forzar; también siguen pendientes las del frontend. Revisar y corregir antes de producción.
- Se debe preparar un proyecto Firebase staging independiente, desplegar reglas, índices y función en región us-central1 y validar permisos del servicio (el Admin SDK se usa solo en servidor). No se habilita el piloto público ni se desplegó la APK 1.3. La revisión de datos reales, App Check, retención, facturación y monitorización es requisito para producción.

El esquema de datos está en `database/schema.json`. Al inventario de privacidad se incorporan precios, existencias y referencias comerciales, datos de cotización y decisión del cliente, UID y hora de cada movimiento. Los costos internos se separan de los registros del cliente. No se guarda información de tarjeta ni se envía a nuevos proveedores de IA.
