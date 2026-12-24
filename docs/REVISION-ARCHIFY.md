# Revisión de Archify del 17 de diciembre de 2026

El pedido original enumeraba 148 avisos. Al retomar esta copia había 128, con la separación
del compilador de video ya iniciada. Al terminar quedan 103 avisos y cero errores. Las notas
informativas pasaron de 328 a 358. Archify también registra funciones auxiliares por debajo del
umbral de aviso. Ninguna de las dos mediciones señaló ciclos ni archivos demasiado largos.

Para actualizar el recuento ejecuta `archify-mapa . --check --nombre geeper` en la raíz.
El listado detallado está en el archivo `findings.json` que indica el comando. Filtra por
`severity === "warning"` para repetir la comparación.

## Qué quedó pendiente

- **Biblioteca compartida (1).** De los otros 22 módulos, 13 usan `src/lib`. La carpeta reúne
  funciones de dominios distintos. Antes de mover archivos conviene acordar qué dominios tendrán
  su propia API y cómo se conservarán las rutas de importación.
- **Pantallas (77).** La primera pendiente es `EditorVentanas` en `editor-proyecto.tsx` (148 caminos).
  Comparte estado de guardado, reproducción, historial y ventanas. Muchas pruebas comprueban
  fragmentos del archivo. Para dividirlo con confianza falta probar en navegador guardar, deshacer,
  cambiar de escena y recuperar una edición fallida. También quedan los formularios de avatares,
  video y audio, los paneles de edición, las pantallas de anuncios y las conversaciones de Shady.
  Cambiarlas todas juntas requeriría comprobar los flujos de cada pantalla, incluidos los trabajos
  que terminan mientras se edita.
- **Scripts (5).** La vuelta y el chat del servidor de Shady, la integración entre ramas,
  la prueba de datos extremos y la verificación de VPN requieren entornos aislados para
  reproducir fallos de procesos, cambios en Git, navegación o conectividad.
- **Rutas de API (3).** Aplicar un clip, reenviar peticiones de Shady y crear una ejecución
  de workflow combinan validación, archivos y efectos externos. Hay que comprobar también los
  errores a mitad de la operación y la limpieza de archivos temporales.
- **Procesos de fondo y modelos (9).** Quedan los dos avisos del worker, dirección y creación
  de escenas 3D, juegos, Llama, Magnitude, Wan2GP y control de calidad. Separar estas operaciones
  exige comprobar cancelación, orden de trabajos y liberación de recursos con motores simulados.
- **Persistencia e integraciones (8).** Quedan las variantes de anuncios, firma de solicitudes,
  diagnóstico de redes, descarga de fuentes, importadores de demo y MPT, guardado de invitaciones
  y puente de redes. Los riesgos son escrituras parciales, cambios de permisos y reintentos.
  Conviene probarlos con archivos, respuestas y cuentas ficticias.

## Comprobaciones manuales pendientes

Las pruebas de pantalla comparan HTML generado en el servidor. En navegador falta elegir y
cambiar archivos en 3D, editar y previsualizar una invitación, mover un presentador, comprobar
el guardado automático de la campaña y abrir, ejecutar y cancelar una receta. Para el compilador
queda comparar el video final con transiciones, pistas superpuestas y subtítulos.

# Revisión de Archify del 18 de diciembre de 2026

En la copia aislada, `archify-mapa . --check --nombre geeper` registró 109 avisos al
inicio, 87 tras la primera pasada y 2 al terminar. No hubo errores, ciclos ni archivos
por encima del límite de tamaño. Las notas informativas pasaron de 370 a 505.
El mapa también cuenta funciones auxiliares que quedan por debajo del umbral de aviso.

Se separaron responsabilidades en los formularios, el editor, Shady, las rutas,
los scripts y la cola de trabajos. Se conservaron los puntos de entrada públicos.
Configuración de Media prepara sólo los paneles visibles. El catálogo reutiliza el
conjunto de fuentes locales y el director 3D busca los textos en un índice que
conserva la primera coincidencia. Falta medir el rendimiento con carga real.

## Dos avisos pendientes

- **Concentración en `src/lib`.** De los otros 22 módulos, 13 dependen de ella
  directa o indirectamente. Contiene el 53 % de las líneas analizadas. Dividirla
  requiere acordar qué funciones compartirán los distintos módulos y cómo mantener
  las rutas de importación. El puente de redes reutiliza la implementación de la API.
- **`verificarPedido` en `src/lib/consola-dimerso/firma.ts`.** Es una copia verificada
  del contrato de Dimerso. Su cabecera exige modificar el original y volver a copiarlo
  íntegro. La firma queda intacta.

## Comprobaciones

Pasaron los tipos, el lint y las pruebas seleccionadas con datos ficticios.
Se añadieron pruebas de interfaz, de la selección de secciones de Media y del
controlador de Shady con un proceso simulado. Se compararon casos antes y después
con simulaciones temporales de procesos, Git y servicios externos. Para las pruebas
de VPN se usó una copia temporal con Node y tsx porque el entorno bloqueó la
comunicación entre procesos del lanzador habitual.

Queda probar en escritorio y teléfono las interacciones, la navegación con teclado,
el envío y cancelación de tareas y la recuperación tras un fallo. También faltan
pruebas de integración con servicios reales, procesos externos y generación con GPU.
