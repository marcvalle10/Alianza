# Alianza Servicios 1.7

La 1.7 se prepara para el piloto de Firebase en `alianza-a1bc3`, con cuentas y expedientes ficticios. La rama de entrega es `codex/servicios-v1.7`. Las versiones anteriores quedan identificadas por sus ramas y etiquetas.

## Expedientes, avisos y almacén

- Administración puede buscar expedientes sin cliente por folio, empresa, equipo y contacto. La confirmación muestra el folio, el nombre y el UID de la cuenta que recibirá acceso. El selector distingue cuentas con el mismo nombre. Cada vinculación individual queda en la bitácora.
- Los avisos pendientes y la bandeja del cliente abren la cotización indicada en el aviso, aun si hay varias propuestas para el mismo proyecto o expediente.
- Una cotización histórica aprobada puede generar una tarea de surtido mientras el expediente o proyecto siga abierto. El almacén permite liberar el saldo de una reserva existente aunque el servicio ya esté cerrado. Las reglas siguen separando las operaciones de cliente, técnico y administración.
- La revisión previa del piloto contó 24 expedientes. Hay 16 sin cliente responsable, 12 de ellos aptos para asignación desde la bandeja. Alianza identifica la cuenta correcta de cada expediente antes de concederle acceso.

## Dependencias y compilación

`decode-uri-component` sube a 0.5.1 y `nanoid` a 3.3.18. El instalador adapta el importador CommonJS de `query-string` al nuevo módulo. El proyecto conserva Expo 54 y Node.js 22. [Aviso del decodificador de URL](https://github.com/advisories/GHSA-qr28-fpjm-wq7f) · [Aviso de Nano ID](https://github.com/advisories/GHSA-2v37-7h3g-55p8)

| Auditoría | Hallazgos totales | Altos | Críticos |
| --- | ---: | ---: | ---: |
| App con `npm audit --omit=dev` | 38 | 14 | 0 |
| Backend con `npm audit --omit=dev`, incluidas dependencias opcionales | 9 | 0 | 0 |

## Privacidad y respaldos del piloto

Firestore está en `us-central1`, con recuperación a un punto en el tiempo desactivada y sin calendario de copias. El bucket está en la misma región y conserva los archivos con borrado recuperable durante siete días. Los ajustes de conservación continúan sujetos a la aprobación de Alianza. [Copias de Firestore](https://firebase.google.com/docs/firestore/backups) · [Borrado recuperable de Cloud Storage](https://cloud.google.com/storage/docs/soft-delete)

El simulacro `npm run test:privacy-restore` verifica restauración y reaplicación de bajas con datos ficticios. Para incorporar usuarios reales, Alianza debe aprobar los plazos y el aviso, designar a la persona responsable de los folios, configurar respaldos y comprobar la recuperación en un destino aislado. [Privacidad y operación](privacidad-operacion.md)

## APK del piloto

El perfil EAS `piloto` genera una APK interna que usa Authentication, Firestore, Storage y Functions de `alianza-a1bc3` por HTTPS. Requiere los campos públicos de Firebase en el entorno `preview` de EAS. Para probarla, instala el archivo en un Android, entra con una cuenta técnica ficticia, guarda un borrador e interrumpe la red durante una carga. Al recuperar la conexión, verifica que el reintento guarde una sola foto y que se pueda agregar otra a la misma etapa. [Instalación de una APK de Expo](https://docs.expo.dev/build-reference/apk/)
