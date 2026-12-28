# Auditoría de estandarización y calidad de Geeper

Revisión local del 27 de diciembre de 2026. El alcance cubre el código del proyecto, sus pruebas y las entradas de navegación de la aplicación local. Los resultados corresponden a esta revisión y no certifican todas las instalaciones.

## Resultados

- El análisis estático terminó sin referencias pendientes de revisión en las 64 páginas y 274 rutas de API. No detectó componentes sin cadena de importación.
- TypeScript y ESLint pasaron. El primer análisis de ESLint incluyó la salida local de Archify. Se comprobó que los 167 errores y 7198 avisos procedían de esa carpeta generada antes de excluirla.
- En el recorrido final por 51 entradas a dos anchos, 50 pasaron a la primera. En /juegos/consola Chromium no devolvió una respuesta HTTP de navegación. La repetición de esa ruta, /juegos/pc y /sistema/web pasó. No se determinó la causa de la incidencia aislada.
- La prueba adicional con Chromium confirmó en Biblioteca que introducir solo espacios desactiva Guardar y que Escape devuelve el foco. Otra prueba mantuvo un error 503 simulado en la lectura de /api/web hasta pulsar Volver a intentar y comprobó la recuperación sin cambiar la vinculación.

## Pruebas y alcance de la evidencia

La última ejecución completa de Vitest recorrió 557 archivos y registró 14.502 pruebas aprobadas, 5 fallidas y 21 omitidas. Durante esa ejecución se modificaron en paralelo archivos de ShadyAI, del catálogo y de traducciones. Las cinco incidencias correspondían a cuatro suites.

| Incidencia | Verificación posterior |
|---|---|
| Dos diferencias de claves entre idiomas | Las suites de idiomas y frases pasaron al volver a leer ambos catálogos. |
| Dos expectativas de aplicaciones sin asistente | El código actual admite asistencia por pantalla para apps sin CLI. Se actualizaron los contratos de LoopCraft y FontCraft y se comprobó la exclusión del taller con IA propia y de apps desconocidas. |
| Una referencia ausente en la prueba aislada de ShadyAI | El entorno de prueba ahora carga las funciones reales de comprobación del trabajo. |

Se repitieron las cuatro suites afectadas junto con otras siete relacionadas. Pasaron las 113 pruebas de esa selección. TypeScript también pasó después de los cambios concurrentes. No se obtuvo una ejecución completa en verde sobre una revisión congelada. Antes de publicar, repetir los controles sobre el commit que se distribuirá.

Las 21 omisiones se distribuyeron entre DeepSeek Harness (2), física 3D (3), automatizaciones (2), agente real de juegos (1), objetos 3D (1), PhotoCraft (1), pruebas reales (1), subtítulos (4), VectorCraft (5) y Whisper (1). No se contabilizan como aprobadas.

## Criterios y hallazgos

| Área | Criterio | Resultado de la revisión |
|---|---|---|
| Navegación | Cada página tiene sección y cada acceso va a una página existente | 64 páginas registradas. El asistente y Ctrl+K usan la misma lista de destinos y 13 accesos adicionales. |
| Integración | Cada ruta de API tiene una referencia local o indicios de uso indirecto | 274 rutas. Se identificaron 14 conexiones indirectas y se añadió la descarga de la línea de tiempo en el editor. |
| Arquitectura | La biblioteca común no depende de servicios | Se movieron los contratos de generación desde repositorios a la biblioteca. La prueba de capas detectó la dependencia anterior. |
| Workflows | Conservar el proyecto y la escena al elegir una herramienta | Cinco objetivos ofrecen una alternativa directa en un flujo libre. Los demás requieren una receta. Las alternativas incompatibles se ocultan al trabajar en una escena. |
| Biblioteca | Crear y renombrar desde el mismo formulario | Nombres vacíos y cambios sin efecto bloqueados. Cancelar devuelve el foco al botón. La confirmación al borrar se conserva. |
| Errores | El usuario puede ver el problema en la pantalla afectada | Se eliminaron las alertas bloqueantes al subir una tabla y al borrar escenas 3D. Sistema muestra la carga y permite volver a intentar. Apps ofrece una salida cuando falta la aplicación. |
| Idioma | Coherencia entre traducciones y glosario | Se corrigió la acción de reintento de Sites. El control de vocabulario se ejecuta junto a las pruebas. |
| Análisis de código | Separar los archivos del proyecto de los resultados locales de herramientas | ESLint omite la salida generada en .archify, ya ignorada por Git. No se desactivaron reglas de código. |

## Comprobaciones reproducibles

1. Ejecutar `pnpm flujos:auditar` desde la raíz. Regenera el [inventario de conexiones](FLUJOS.md) y devuelve un error ante destinos inexistentes, páginas sin sección o entrada, componentes sin cadena de importación y rutas sin evidencia. Este paso se añadió a la integración continua.
2. Ejecutar `pnpm typecheck`, `pnpm lint` y `pnpm test --maxWorkers=3` de forma secuencial. Usar las mismas dependencias y base de pruebas que en integración continua.
3. Con Geeper en localhost en el puerto 3300 y Chromium disponible para Playwright, ejecutar `pnpm calidad:ui`. Para repetir solo dos pantallas, ejecutar `pnpm calidad:ui /biblioteca /sistema/web`.
4. En Biblioteca, abrir Nueva carpeta con teclado. Verificar que un nombre en blanco desactiva Guardar. Pulsar Escape y comprobar que el foco vuelve al botón. En Sistema, simular una respuesta 503 en la lectura de /api/web, restaurar la respuesta y pulsar Volver a intentar. Comprobar que se muestra el estado sin enviar una petición de vinculación.

El recorrido de interfaz comprueba el estado HTTP, excepciones JavaScript, alertas visibles, un título principal, desbordamiento horizontal y nombres accesibles de botones, enlaces, campos de texto, listas desplegables y casillas en el contenido principal. Usa anchos de 1440 y 390 píxeles. Una alerta indica que debe revisarse la pantalla, incluso si la causa es un servicio sin configurar.

## Pendientes y límites

- **Prioridad alta.** Probar en la máquina de destino una generación real de cada tipo de medio, el cambio de proveedor al agotar cuota y la liberación de GPU tras cancelar. Registrar el estado inicial, el trabajo, el resultado y si se liberaron los recursos. Evitar publicaciones y cobros durante la prueba.
- **Prioridad media.** El inventario marca 42 archivos con confirmaciones del navegador. Antes de migrarlas a un diálogo común, verificar cancelación, foco, teclado y protección contra envíos dobles. Conservar los avisos de cambios sin guardar.
- **Prioridad media.** Verificar con datos de prueba las rutas contextuales y los estados con listas vacías, permisos insuficientes y tiempos de espera. El recorrido automático abre entradas y no ejecuta acciones destructivas ni evalúa cada combinación de datos.
- **Cobertura visual.** Completar las pruebas con lector de pantalla, navegación íntegra por teclado y comparación de capturas en ambos temas. El recorrido actual no evalúa contraste, equivalencia visual 1:1, rendimiento de modelos ni fidelidad de sitios importados.

El inventario busca referencias en código y recorre importaciones. Una referencia puede estar en un comentario, en un tipo o en una rama que nunca se ejecuta. Es una señal para revisar conexiones y requiere pruebas de comportamiento para confirmar que funcionan.
