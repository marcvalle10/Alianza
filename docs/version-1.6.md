# Alianza Servicios 1.6

Versión de laboratorio para validar accesos, privacidad y dependencias con datos ficticios. Para reutilizar las cuentas, el expediente sin cliente y el perfil de Android, consulta la [guía de laboratorio de la 1.5](version-1.5.md).

## Operación diaria

- La bandeja de expedientes sin cliente conserva la confirmación de administración y la bitácora. La validación de cuentas de baja impide volver a concederles una membresía.
- Los avisos pendientes se consultan antes del límite de resultados, de modo que cien avisos leídos recientes no ocultan uno más antiguo sin leer. El tablero también muestra visitas vencidas aún asignadas o programadas.
- El expediente conserva el borrador cifrado, las fotos adicionales y el reintento de subida de Android. Se mantiene el flujo de cotización aprobada, reserva, consumo y liberación de materiales.

## Baja de cuentas y respaldos

El operador de Firebase ejecuta la baja que autorizó Alianza. Al cerrar el folio, el responsable de privacidad registra cuatro verificaciones sobre acceso, Firestore, adjuntos y respaldos. Las reglas requieren esas comprobaciones para aceptar una nueva resolución de eliminación.

El simulacro `npm run test:privacy-restore` usa emuladores independientes y una copia anterior a la baja. Desactiva el acceso de una cuenta ficticia con dos membresías, comprueba la revocación con una sesión anterior, elimina el perfil y los adjuntos autorizados, minimiza un expediente que debe conservarse y preserva su folio. Al importar la copia previa reaplica el registro externo y verifica la cuenta de control. El procedimiento y la propuesta de plazos se describen en [Privacidad y operación](privacidad-operacion.md).

## Dependencias

Se actualizaron `protobufjs`, `proxy-addr` y `websocket-driver` en el backend, y `protobufjs`, `websocket-driver`, `cross-spawn` y `tar` en la app. También se fijaron versiones corregidas para dependencias adicionales, entre ellas `fast-uri` y `undici`. Expo se conserva en el SDK 54 y la compilación requiere Node.js 22.

La instalación ajusta la extracción de plantillas de Expo CLI al formato de entrada de `tar` 8. El ajuste se ejecuta al instalar y se comprueba con la generación nativa de Android.

| Auditoría del 8 de diciembre de 2026 | Total anterior | Total revisado | Críticas antes y después |
| --- | ---: | ---: | --- |
| Aplicación con `npm audit --omit=dev` | 60 | 43 | 4 → 0 |
| Backend con `npm audit --omit=dev --omit=optional` | 18 | 7 | 3 → 0 |

El backend con dependencias opcionales registra 9 alertas moderadas y cero altas o críticas.

El árbol de la app conserva 19 hallazgos altos, algunos transitivos. Al cruzar los mapas de código de web y Android con las dependencias altas que tienen avisos directos, se encontraron `decode-uri-component` y `nanoid` en ambos productos. Herramientas como `@xmldom/xmldom`, `browserslist`, `postcss` y `compression` forman parte del entorno de compilación. Los mapas se generaron en una carpeta local de pruebas.

## Android por USB

El perfil `laboratorio-usb` genera una APK que se conecta a los emuladores de la PC mediante Android Debug Bridge. Enciende los emuladores, conecta el teléfono con la depuración USB habilitada y confirma la conexión con `adb devices`. Usa el número de serie para dirigir cada comando al teléfono de prueba.

```powershell
foreach ($port in 9096,8086,9196,5007) {
  adb -s SERIAL reverse "tcp:$port" "tcp:$port"
}
```

Con la APK instalada, inicia sesión como técnico, guarda un borrador y comprueba su recuperación. Para interrumpir solo la subida sin cerrar la app, retira temporalmente el enlace a Storage con `adb -s SERIAL reverse --remove tcp:9196`. Restablece ese enlace y reintenta la subida. Comprueba que el expediente muestra las dos fotos en la etapa y que cada una aparece una sola vez. [Compilar e instalar APK con Expo](https://docs.expo.dev/build-reference/apk/)

## Revisión antes de publicar

- Aprobar los plazos de retención, el aviso y el canal de privacidad con las personas responsables de Alianza. Registrar la configuración efectiva de copias de cada servicio y verificar una restauración en el entorno aislado destinado a operación.
- Dar seguimiento a las alertas altas y moderadas que mantiene la auditoría. Verificar el alcance en el código entregado y las herramientas usadas para compilar y desplegar.
- Instalar la APK en un teléfono de prueba. Repetir la recuperación del borrador y la carga de dos fotos después de una interrupción de red.
