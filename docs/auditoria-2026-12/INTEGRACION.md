# Integración de Geeper · 24 de diciembre de 2026

El cambio integra las correcciones de los diez bloques de trabajo de la [auditoría](../AUDITORIA-INTEGRAL-2026-12-23.md). Los resultados corresponden a una copia local aislada con datos ficticios. El lanzamiento y las pruebas con proveedores reales quedan pendientes.

## Cómo leer el avance

- **Trabajos y panel flotante**. La barra muestra el progreso medio de los trabajos en ejecución y pendientes, con el mismo peso para cada uno. Al cambiar la cola también puede bajar el porcentaje. Los trabajos pausados, fallidos e históricos quedan fuera. En la prueba, una tarea al 80 % y otra pendiente dieron un 40 %.
- **Anuncios → Aprueba la semana**. Se cuentan únicamente fechas confirmadas como publicadas entre las fechas externas visibles. Una confirmada entre dos dio un 50 %. Los borradores, los envíos en proceso y las cancelaciones conservan su estado.
- **Inicio** muestra todas las herramientas desde el primer momento. Junto al buscador están Mi negocio, Biblioteca, Apps y ShadyAI. El nombre de la marca activa queda visible incluso con el menú lateral plegado. Si tienes varias marcas, pulsa el nombre para cambiar de negocio sin perder la búsqueda.

[Ver Trabajos en escritorio](avance-trabajos.png) · [Ver la semana en teléfono](avance-semana.png)

## Hallazgos y comprobación

| Referencias del registro inicial | Cambios y evidencia | Límite de la comprobación |
| --- | --- | --- |
| A01 | El asistente enseña los canales por cuenta y confirma la versión, la entrega y el acceso antes del envío. Con dos canales, cambiar la cuenta invalidó la confirmación. | Prueba hasta la cola con cuentas ficticias. |
| A02, A03, A04 | La aprobación queda asociada al contenido, hora, cuenta y opciones. La revocación resiste un guardado antiguo. Se vuelve a comprobar el negocio y el permiso antes de encolar y subir. | Las aprobaciones antiguas sin constancia requieren revisión. La pausa detiene futuros despachos. No retira algo ya recibido por una red. |
| A05, A06 | La publicación y su fecha se enlazan en una transacción. Dos procesos simultáneos crearon un único trabajo. Se bloquea repetir entrega y cuenta. Las tarjetas y el servidor aplican controles de anuncio. | Producir otra entrega para volver a publicar en la misma cuenta. Sigue siendo necesaria la revisión humana de derechos, políticas y requisitos visuales. |
| A07 | Dos entregas reales por CPU de la misma versión conservaron archivos y huellas separados. Ambas pasaron el control de calidad y la edición posterior mantuvo su estado. | Sin prueba de GPU. |
| D01, D02, D03 | Dos cambios compatibles se conservaron. Una edición con versión antigua obtuvo conflicto. La papelera conserva las filas y la carpeta. Se bloqueó el traslado con trabajo pausado. Dos copias sucesivas conservaron contenido distinto de igual tamaño y fecha. | El archivo reversible aplica a partir del cambio. La limpieza general excluye esos proyectos. Falta ensayar cortes de corriente y restauración completa en otro equipo. |
| D04, D05 | La invitación se prepara aparte y conserva el audio si falla el guardado. Descargar o publicar una web reconstruye el ZIP desde el contenido vigente. | Se verificaron fallos locales. No hubo despliegue externo. |
| M01, M02, M03, M04 | Se comprobaron 40 turnos distintos, dos productos con enlaces propios, exclusión de revisiones internas, identidad por negocio y fallos sin fecha programada. El calendario usa el vínculo de la fecha cuando existe. | Los datos antiguos sin identificadores conservan la asociación disponible. Falta contrastar con cifras reales de los proveedores. |
| O01, O02, O03 | Se distingue un motor detenido a demanda de un fallo. La biblioteca encontró los extremos de 501 proyectos y 1.001 medios. El editor separa una entrega previa del estado de la versión actual. | Pruebas con fuentes simuladas y revisión de pantallas seleccionadas. |
| O04, O05 | Whisper y VectorCraft opcionales se aíslan en la suite ordinaria. Se agregó el [flujo de integración](../../.github/workflows/integracion.yml) y la inspección de salidas. | La ejecución remota de CI y los instaladores no se probaron. Persisten 51 advertencias de rastreo de archivos dinámicos de Turbopack. |
| O06 | [Matriz y actualización de datos](../ESCRITORIO.md#compatibilidad-y-datos). La base previa ficticia mantuvo el proyecto y su publicación tras aplicar dos veces la ampliación. | Las comprobaciones nativas de Windows, macOS y Linux siguen pendientes. |
| O07 | Se verificaron los cambios de ShadyAI presentes en la rama. Dos arranques con un ejecutable local simulado retomaron una sola vez la tarea interrumpida. Se preservaron tareas terminadas y canceladas y se indicó el error de una carpeta ausente. | No se probaron agentes remotos. |

## Verificación reproducible

En una copia de desarrollo con directorios de datos, configuración y SQLite exclusivos para pruebas, con las dependencias y el cliente Prisma preparados, usa los siguientes comandos. El último armado deja la salida del servidor local en su lugar.

```bash
pnpm typecheck
pnpm lint
pnpm test --maxWorkers=3
pnpm web:armar
pnpm build
node scripts/comprobar-salida.mjs
```

- La ejecución completa dejó **12.643 pruebas aprobadas y 23 omitidas**. Después se agregó el caso de reinicio de ShadyAI y se ejecutaron 36 pruebas específicas con éxito, incluidas pruebas que ya formaban parte del total anterior. El paquete independiente `shortform-qc` pasó sus 55 pruebas. Tipos, análisis estático y compilación limpia pasaron.
- El servidor declaró 9.395 dependencias de archivo únicas, 572,0 MB. La salida web incluyó 610 archivos, 155,6 MB. La comprobación de nombres de archivos privados no encontró coincidencias en esas salidas. Estos tamaños son previos a la compresión.
- Chrome abrió Inicio, Trabajos, Semana, Editor, Mis videos y Biblioteca a 1440 × 1000 y 390 × 844. Las doce vistas respondieron con HTTP 200, sin excepciones de página ni desbordamiento horizontal del documento. El reencuadre automático por caras quedó sin validar porque al entorno temporal le faltaba el intérprete de Python de Clips.
- Tras ajustar la navegación, las 22 herramientas y el menú completo cupieron en una pantalla de [2416 × 1087](inicio-escritorio.png) y de 1440 × 1000. En [teléfono](inicio-telefono.png) se recorre la lista con desplazamiento vertical. Se probaron siete anchos, la búsqueda y el regreso a Inicio desde Biblioteca, Apps, ShadyAI, Invitaciones, Ángulos y Resultados. Se usaron datos de prueba y un servicio local de ShadyAI sin cuentas.
- Se probó Mi negocio con cero, una y varias marcas. Al alternar entre empresa y producto desde Inicio y el menú lateral, ambos selectores y el perfil coincidieron. La búsqueda se mantuvo y la selección persistió al volver a abrir la página. Ante un fallo simulado de guardado se conservó la marca anterior. La prueba `pnpm tsx scripts/ui/recargas.ts` comprueba los dos selectores con marcas ficticias sin escribir en Geeper.
- Chrome guardó 608 archivos en caché y abrió Inicio, Nuevo, Proyecto, Trabajos y Semana con el servidor estático apagado. El motor de la PC sigue haciendo falta para ejecutar trabajos.
- El contrato actual de autorización se prueba en [integracion-piloto.test.ts](../../tests/integracion-piloto.test.ts). El archivo `sondas.mjs` de la auditoría corresponde a la versión anterior y envía aprobaciones sin los datos de revisión ahora obligatorios.

## Activación en la instalación local

El esquema agrega siete campos opcionales. No se ejecutó una migración sobre los datos reales. Al abrir la base, Geeper completa las columnas que falten. El proceso de trabajos debe recargarse con el mismo código que la interfaz. Si sigue corriendo una versión anterior, espera a que termine su trabajo y reinicia Geeper antes de habilitar las publicaciones automáticas. Revisa de nuevo los permisos de las fechas anteriores.
