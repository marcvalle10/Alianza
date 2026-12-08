# Privacidad y operación de Alianza Servicios

El sitio y la APK de revisión se destinan a pruebas con datos ficticios. Antes de habilitar clientes, Alianza debe confirmar los mercados, su papel en el tratamiento y el de cada cliente empresarial, aprobar y publicar el aviso, y designar al titular y suplente del canal de privacidad. La política propuesta parte de una operación en México. [Texto vigente de la LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf)

## Aviso de privacidad

Alianza debe completar su razón social, domicilio y canal de privacidad. El aviso debe describir los datos de acceso, perfiles, membresías, solicitudes, expedientes, evidencias, conformidades y exportaciones. Debe explicar el uso operativo de cada grupo, los destinatarios y sus permisos, el uso de Firebase, los flujos de tratamiento fuera de México cuando correspondan, el trámite de derechos ARCO y cómo se comunican cambios al aviso. Revisar la relación contractual con Google y confirmar la localización aplicable a Authentication y al soporte. Firestore y el bucket de pruebas están configurados en `us-central1`, Estados Unidos.

En el piloto se muestra un aviso antes de enviar credenciales y se pide confirmación del envío del reporte o archivo. El aviso definitivo debe definir cómo se informará del tratamiento en cada flujo y cuándo hará falta una autorización adicional. La conformidad del servicio confirma la recepción del trabajo.

## Plazos propuestos para aprobación

| Datos | Plazo propuesto | Acción al vencer |
| --- | --- | --- |
| Cuentas, expedientes, adjuntos y solicitudes ficticias | 30 días después del cierre del piloto | Retirar cuentas y eliminar registros y objetos de prueba mediante un procedimiento administrativo. |
| Cuenta, sesiones y membresías reales | Durante el acceso autorizado. Suspender el acceso al tramitar una baja y revisar en 30 días la supresión de los datos de perfil prescindibles. | Revocar sesiones, desactivar la cuenta y conservar solo los vínculos mínimos que el expediente deba mantener. |
| Expedientes, conformidades y cotizaciones | 24 meses desde el cierre del servicio | Suprimir o anonimizar si se puede preservar el trámite. Documentar las excepciones contractuales o legales y su fecha de revisión. |
| Fotografías de antes y después | 12 meses desde el cierre | Retirar de Storage y del expediente las referencias de acceso. Mantenerlas solo mientras sean necesarias para una garantía, reclamación u obligación aplicable. |
| Folio y resolución de solicitudes de privacidad y bajas | 12 meses desde la resolución, sujeto a aprobación administrativa | Conservar evidencia mínima de la atención y quitar documentos de verificación en cuanto se compruebe la identidad. |
| Copias de respaldo y objetos con borrado recuperable | Propuesta de 30 días después de la copia o del borrado, según el servicio y las obligaciones de conservación. | Configurar y registrar el plazo real de cada servicio. Restringir acceso hasta la expiración y reaplicar las bajas al restaurar. [Borrado recuperable en Cloud Storage](https://cloud.google.com/storage/docs/soft-delete) |

Los plazos tienen estado **pendiente de aprobación de Alianza**. La aprobación debe registrar fecha, versión de la política, responsable y suplente, canal de privacidad, plazos efectivos por entorno y excepciones por garantía, conservación legal o reclamación. Programar la revisión del calendario después de la firma. La confirmación en la app registra la revisión de un folio.

## Atención de solicitudes y bajas

1. El responsable de privacidad recibe el folio, registra la fecha, verifica la identidad por un canal aprobado y confirma el alcance. Su suplente cubre ausencias.
2. El operador inventaría Authentication, ambas rutas de membresía, roles administrativos, avisos, expedientes, conformidades, archivos y copias. Para una baja global autorizada, escribe el marcador privado `blockedAccounts/{uid}` y desactiva cada membresía de empresa y su espejo. Deshabilita la cuenta y revoca sesiones. Verifica el bloqueo desde una sesión anterior, inclusive para Storage. [Revocación de sesiones en Firebase](https://firebase.google.com/docs/auth/admin/manage-sessions)
3. El responsable aprueba el alcance concreto y sus excepciones. El operador elimina la cuenta, los datos de perfil y acceso y los archivos autorizados. Elimina sus referencias y conserva o anonimiza los expedientes bajo retención aprobada. Verifica el bloqueo, el borrado y los accesos de otras cuentas. Si se exportaron PDF, incluye las copias administradas por la empresa en la revisión.
4. El responsable registra la baja en un registro restringido fuera del respaldo que se restauraría. Guarda el folio mínimo, verifica los cuatro puntos de la pantalla de revisión y comunica la resolución por el canal validado. Conserva el marcador y el registro durante el plazo necesario para la última copia que pueda recuperar los datos.

## Restaurar un respaldo que antecede a una baja

1. Importa en una instancia aislada con acceso restringido. Verifica fecha, procedencia y servicios incluidos. Durante la recuperación, las cuentas ordinarias deben permanecer sin acceso.
2. Recupera el registro restringido externo y reaplica cada baja posterior a la copia, con su alcance autorizado. Incluye Authentication, Firestore, Storage y el marcador de bloqueo. Verifica que repetir la acción produce el mismo resultado.
3. Comprueba que las cuentas dadas de baja siguen sin acceso y que la restauración no recuperó adjuntos o datos que debían suprimirse. Comprueba también el acceso de una cuenta de control. Registra fecha, resultado y personas que autorizaron la reapertura.

El simulacro de la 1.6 usa `npm run test:privacy-restore` y datos ficticios en emuladores separados. Exporta e importa una copia de los tres servicios y verifica la reaplicación del registro externo. La configuración efectiva de copias, el plazo del borrado recuperable y una restauración en el entorno de Alianza requieren verificación independiente. [Exportar e importar datos en Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure)

## Validaciones antes de usar datos reales

- Probar lectura y carga autenticadas para usuarios de diferentes empresas, con y sin asignación, después de suspender un acceso y desde Android. La aplicación descarga por el SDK y comprueba las reglas. Verificar que en producción los objetos no conserven vínculos de descarga de larga duración que puedan compartirse fuera del control de sesiones. [Descargas con el SDK y reglas de Storage](https://firebase.google.com/docs/storage/web/download-files)
- Limitar adjuntos al contenido necesario y revisar metadatos como EXIF. Confirmar qué campos opcionales pueden omitirse, en especial RFC, teléfono, domicilio y datos de los co-responsables.
- Revisar dependencias de aplicación y herramientas de compilación. Cerrar o justificar hallazgos críticos y altos con una revisión de alcance, actualizar a versiones compatibles y volver a ejecutar CI. Mantener el piloto con datos ficticios mientras se atienden.
- Verificar la configuración efectiva de copias y borrado recuperable en el entorno que se vaya a publicar. Definir responsables de accesos, privacidad, seguridad y monitoreo de cuotas.
- Actualizar las declaraciones de la tienda si se publica allí. El piloto se distribuye por web y APK interna. Los adjuntos, la exportación y las membresías deben quedar descritos en las declaraciones que correspondan.

## Resultado de la revisión de dependencias

El 25 de noviembre de 2026, `npm audit --omit=dev --package-lock-only` reportó 39 hallazgos en la app, incluidos 20 altos y 2 críticos. Los críticos se atribuyeron a las dependencias transitivas `protobufjs` y `tar`. La auditoría del lockfile de herramientas reportó 58 hallazgos, 23 altos y 6 críticos. Estas cifras incluyen dependencias transitivas y su alcance en cada plataforma aún debe verificarse. La actualización automática se detuvo porque npm devolvió una versión de Babel que el registro disponible no pudo resolver. Revisar el lockfile compatible con Expo y repetir las pruebas antes de habilitar datos reales.
