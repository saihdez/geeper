# Geeper · Auditoría de simplificación y facilidad de uso

27 de diciembre de 2026 · Aplicación local · Interfaz en español

## Decisión de diseño

Conservar todas las herramientas visibles en Inicio y permitir llegar directamente a cada una. Reducir las decisiones que se exigen **dentro** de la herramienta. La primera pantalla debe responder qué voy a obtener, con qué datos y qué debo hacer ahora. El resultado debe poder encontrarse después de salir.

El primer cambio que probaría es unificar el pedido de video. El segundo es hacer recuperable la carga de modelos. Ambos afectan al resultado incluso si la persona sabe exactamente qué quiere. Después unificaría el seguimiento de trabajos y aclararía la adaptación de webs.

Esta revisión identifica cambios propuestos. No modifica el producto ni certifica una configuración óptima de hardware. Las prioridades se basan en la consecuencia del fallo y la posibilidad de recuperación. No disponemos de tasas de abandono ni de entrevistas.

## 1. Decisiones que hoy pueden cambiar el resultado

### Alta · El mismo pedido puede cambiar de modalidad

En Chromium a 390 px, en **Nuevo video → Desde una idea**, observé los siguientes resultados antes de generar.

| Pedido | Respuesta de la interfaz | Criterio para aceptar la mejora |
|---|---|---|
| El gato salta del techo a la piscina | Narrado, rápido, 9:16 | La sugerencia debe coincidir con la fila siguiente |
| Un gato salta del techo a la piscina | Clip sin sonido, 10 s, 9:16 | El artículo no decide si hay voz |
| Un clip sin voz de 30 segundos | Clip sin sonido, 15 s, 9:16 | Explicar el límite y pedir aceptación antes de acortar |

En pruebas directas de [sugerirVideo](../src/lib/video-libre.ts), «Una escena de 10 segundos con narración» eligió un clip sin voz y «Una toma de 7 segundos en horizontal» produjo 10 s en 16:9. La detección combina palabras, duración y una lista de inicios de frase. Reconoce «con voz» pero omite «con narración». Las tomas se redondean a bloques de cinco segundos.

Al pasar a **Clip sin voz**, el campo de destino estaba vacío. Al volver, reapareció el texto. [Nuevo video](../src/components/nuevo.tsx) mantiene formularios separados. [Desde una idea](../src/components/form-nuevo.tsx) y [Clip sin voz](../src/components/form-accion.tsx) pueden acabar en la misma API de acción.

**Propuesta**. Un campo inicial «¿Qué quieres ver?» y una elección visible «Narrado / Sin voz». Mantener los accesos directos con la modalidad preseleccionada. Orden de decisión para la modalidad y el formato, de mayor a menor prioridad.

1. Elección manual para este pedido.
2. Instrucción inequívoca escrita por la persona. Si hay contradicción, preguntar solo por ese punto.
3. Sugerencia automática que se pueda cambiar en un toque.

Compartir el texto si el destino está vacío. Si ya hay dos borradores, ofrecer cuál usar sin sobrescribir el otro. Mantener la [mejora de texto con vista previa y deshacer](../src/components/mejorar-video.tsx). Si cambia la duración, mostrar «Pediste 7 s. Podemos generar 10 s» y permitir corregir antes de iniciar. Conservar enlaces a web, carpeta y extracción de clips como orígenes alternativos.

**Caso condicionado, revisado en código**. El modo libre ya tiene identidad interna. Al optar por usar el negocio, la falta de plantilla puede bloquear el envío incluso para un clip que no envía la identidad a la API. Validar los campos por tipo de salida. Probar negocio sin identidad, uso libre y negocio con identidad sin perder el encuadre.

### Alta · Cuando falla la carga de modelos, desaparece la decisión

En Configuración → Modelos simulé respuestas HTTP 503 para la lectura de modelos. En el contenido principal aparecieron cero alertas y cero botones de reintento. El [selector](../src/components/selector-modelo.tsx) queda sin estado y se oculta. Al guardar sí existe manejo de error. Además, la [API](../src/app/api/modelos-ia/route.ts) devuelve automático cuando ya no encuentra la elección guardada. La persona puede confundir una preferencia inexistente, una sustitución y un fallo de conexión.

**Propuesta**. Mostrar la tarea siempre. Distinguir «Buscando modelos», «Automático · modelo disponible», «El modelo elegido está desconectado» y «No pudimos consultar los modelos · Reintentar». Indicar si la selección se guarda para próximos pedidos. Si fallan varias filas por la misma causa, presentar un solo aviso y un reintento común. Conservar las filas sanas y el texto del pedido.

**Aceptación**. Simular éxito, 503 general, 503 parcial, recuperación y fallo al guardar. Al recuperar, mantener el foco, la tarea y el borrador. No enviar datos a otra cuenta o proveedor por un fallo de lectura.

## 2. Dónde se pierde continuidad

### Alta · Crear, seguir y reencontrar un trabajo

[Webs](../src/components/webs.tsx) y [Sites](../src/components/shady-sites.tsx) comparten el [panel de tareas web](../src/components/tareas-web.tsx). El [servicio](../src/servicios/webs/tareas.ts) guarda las tareas en memoria del proceso. Cambiar de pantalla y reiniciar el servidor tienen consecuencias distintas. El [panel flotante](../src/components/trabajos-flotantes.tsx) consulta [trabajos activos](../src/app/api/trabajos/activos/route.ts) por otra vía. Las sesiones de código también tienen su propio contexto. El riesgo es volver a pedir algo que sigue en marcha.

**Propuesta**. Una vista común en Trabajos con origen, identificador, negocio al iniciar, etapa, hora de última actividad y enlace al resultado. Cada motor conserva su ejecución. Usar origen e identificador para evitar duplicados. Una tarea terminada apunta al mismo archivo o proyecto desde la notificación, la herramienta y Biblioteca. En la galería mostrar el resultado una sola vez. Distinguir «Ocultar aviso» de «Eliminar web».

| Estado | Información mínima | Acción principal |
|---|---|---|
| En cola | Qué está esperando y por qué | Ver cola |
| En curso | Etapa y avance medido, o indicador indeterminado | Ver detalle |
| Requiere decisión | Qué falta y qué se conservará | Continuar o elegir alternativa |
| Interrumpido | Última etapa confirmada y posible coste de repetir | Revisar y reintentar |
| Terminado | Nombre y destino del resultado | Abrir resultado |

**Aceptación**. Iniciar una web de prueba, salir a Inicio, volver desde Trabajos y abrirla desde Sites. Ver una sola tarea. Tras reinicio, recuperar el estado persistido o comunicar la interrupción. Nunca reiniciar a ciegas un trabajo costoso. Al agotar una cuenta en ShadyAI, continuar desde la misma conversación con una alternativa compatible ya autorizada o permitir elegirla. Esta última es una prueba pendiente, no un fallo reproducido.

### Alta · «Usar como base» puede dar una web del producto equivocado

El [formulario de base](../src/components/base-web.tsx) empieza en duplicación. La adaptación con repositorio existe como alternativa y carga repositorios activos. La [adaptación](../src/lib/webs/desde-repo.ts) genera una portada en español. No implica que todas las páginas, modelos 3D, enlaces y contactos se hayan adaptado al nuevo negocio.

| Al pulsar «Usar como base» | Datos mínimos | Resultado que se debe anunciar |
|---|---|---|
| Adaptar para otro producto | Repositorio y nombre sugerido editable | Portada nueva basada en el producto. Revisar qué se conservó |
| Duplicar sin cambios | Nombre de la copia | Copia independiente con contenido de origen |

Dar el mismo peso a las dos opciones hasta conocer la intención. Si se entra desde un repositorio, preseleccionar adaptación y mostrar el nombre. Para Dimerso → Booka, comprobar marca, llamadas a la acción, idioma, precios y contactos antes de ofrecer publicar. Mostrar las fuentes utilizadas y los datos pendientes sin inventar prestaciones. Conservar la base intacta.

El [campo de Sites](../src/components/shady-sites.tsx) admite 2.000 caracteres, pero la [descripción](../src/servicios/shady/sites.ts) se limita a 400 y el enlace se reconoce solo si viene sin espacios internos. Ya hay aviso al exceder el máximo. Mostrar el contador antes de alcanzarlo y, si hay enlace e instrucciones, ofrecer separarlos conservando el texto. Comprobar 400 y 401 caracteres, URL sola, URL con instrucciones y repositorio no disponible. Paginar la galería al crecer.

### Media · Negocio activo y uso libre son decisiones diferentes

El [selector común](../src/components/selector-negocio.tsx) ya sirve a Inicio y al lateral. Fuera de Inicio, cambiar de negocio recarga la página. La [protección de borradores](../src/components/borrador-idea.tsx) tiene alcance limitado. Es un riesgo de pérdida parcial que no probé cambiando el negocio real.

Mostrar junto al pedido «Uso libre» o «Usar datos de Booka». Preservar el propietario inicial del borrador. Al cambiar de negocio con cambios pendientes, permitir guardar y cambiar, quedarse o descartar de forma explícita. Verificar que volver al negocio inicial restaura texto, formato y referencias sin copiar datos entre clientes.

## 3. Simplificar sin ocultar herramientas

- **Configuración**. [Configuración](../src/components/configuracion-geeper.tsx) y [ajustes de medios](../src/components/media-ajustes.tsx) reúnen diez entradas locales. Dentro de IA, Modelos se refiere a descargas. En el mismo nivel que IA, Modelos sirve para elegir por tarea. Agrupar bajo IA con «Cuentas», «Descargas» y «Modelos por tarea». Mantener los enlaces guardados. Reservar [Sistema](../src/components/sistema.tsx) para diagnóstico y reparación con retorno a la tarea.
- **Workflows**. De [diez objetivos](../src/lib/workflows-objetivos.ts), cinco enlazan a herramientas específicas. Cambiar o animar una foto, mejorar una foto o un video y suavizar video dependen aquí de recetas. Mantener visibles esos cinco recorridos. En [Workflows](../src/components/workflows.tsx) evitar repetir la pregunta de la pestaña como título. Llevar archivo y parámetros al destino cuando exista y mostrar allí el resultado.
- **Inicio y editores**. Mantener buscador, accesos y categorías completas. El [modo de propietario](../src/components/use-modo.ts) y los [envoltorios avanzados](../src/components/solo-avanzado.tsx) ya dejan visibles opciones. Plegar solo controles secundarios por tarea, con un resumen de lo elegido y «Restaurar recomendados». Evitar un interruptor global que haga desaparecer funciones.
- **Consistencia**. Aplicar la [guía de diseño](../DESIGN.md) a título, ayuda breve, acción principal y errores. Una acción principal por decisión. Conservar atajos para expertos. En teléfono, situar el botón después de los campos necesarios y antes de los opcionales. Validar que el teclado virtual no tape el error o el botón.

## 4. Valores iniciales recomendados para ensayar

| Situación | Elegir automáticamente | Mostrar antes de ejecutar |
|---|---|---|
| Idea sin negocio | Uso libre, una salida | Voz, duración y formato editables |
| Foto o video de entrada | Mantener proporción y original | Recorte o cambio de tamaño si se solicita |
| Imagen nueva | Una variante, formato solicitado o cuadrado | Cantidad, relación de aspecto y destino |
| Video corto | Respetar voz y encuadre explícitos. Sugerir 10 s vertical solo si procede | Duración real y posibles límites |
| IA local | Entre opciones compatibles y autorizadas, preferir una ya disponible con capacidad suficiente | Modelo efectivo, espera o descarga necesaria |
| GPU ocupada | Conservar pedido y ofrecer cola | Trabajo que ocupa el recurso y alternativa disponible |
| Web | Base seleccionada y repositorio confirmado | Alcance, idioma, contenido heredado y vista previa |
| Publicación | Borrador y destino visible | Cuenta, negocio, audiencia y confirmación |

El [filtro de recetas](../src/lib/workflows-objetivos.ts) usa un umbral de tamaño pensado para un equipo concreto. El peso de archivos por sí solo no mide la memoria disponible. Comparar en cada equipo calidad, tiempo, fallos y memoria con pedidos repetibles antes de designar un perfil como óptimo. Evitar instalaciones de terceros, gasto, envío externo o publicación sin la autorización correspondiente.

## 5. Cobertura y pruebas de uso propuestas

En Chromium con Playwright recorrí las 39 entradas y los 13 accesos directos del [registro de destinos](../src/lib/destinos.ts), más el modo de acción y la vista Sites abierta desde Más en ShadyAI. Cada recorrido comenzó a 1440 × 900 y se redimensionó a 390 × 844. Se permitieron únicamente GET y HEAD a localhost, sin ejecutar generaciones ni publicaciones. La prueba de 503 utilizó respuestas simuladas en el navegador.

- **108 observaciones de diseño en 54 recorridos**, contando la repetición que completó Portada. No apareció desplazamiento horizontal del documento superior por encima del margen de 1 px. Este control no detecta todos los recortes internos, estados de carga o problemas de teclado.
- **Clip sin voz**. En dos mediciones «Crear la escena» empezó a 977 px del borde superior en una pantalla de 844 px, frente a 817 px en la de 900 px. En teléfono hay que desplazarse. Ensayar una fila compacta «10 s · Vertical · Cambiar» encima del botón y dejar los detalles a demanda. En la repetición de One-shot, «Crear el clip» empezó a 1.003 px en teléfono. En Imagen, «Crear imagen» apareció a 411 px. Verificar también con texto ampliado.
- La primera navegación a Portada dio error. En Editar video a 390 px y Lugar 3D a 1440 px apareció una alerta durante el muestreo. Ninguno se reprodujo al repetir ambos tamaños. La causa sigue sin determinar. No usar esas muestras para afirmar que los editores fallan.

La tabla es una lista de **pruebas de aceptación pendientes**. La navegación comprueba la entrada, no el éxito de cada tarea. Sites es una vista interna. El alcance no incluye todas las rutas dinámicas, diálogo por diálogo, ni una comparación visual de las webs generadas.

| Entrada | Tarea que debe resultar sencilla |
|---|---|
| `/` | Encontrar una herramienta por su resultado y cambiar de negocio sin perder la búsqueda |
| `/biblioteca` | Localizar una creación por nombre y tipo con independencia del motor |
| `/media` | Distinguir abrir, instalar y actualizar antes de elegir una app |
| `/shady` | Retomar la conversación correcta después de agotar la cuota |
| `/nuevo` | Cambiar voz y duración sin volver a escribir la idea |
| `/video-modelo` | Reutilizar una persona y distinguir imágenes previas del video final |
| `/one-shot` | Explicar «toma continua» y anticipar la duración del resultado |
| `/imagen` | Comparar variantes y reutilizar la misma imagen sin dos galerías |
| `/audio` | Diferenciar música y voz antes de mostrar sus parámetros |
| `/clips` | Distinguir extraer fragmentos de generar una escena nueva |
| `/grabar` | Elegir fuente, comprobar señal y encontrar la grabación al terminar |
| `/avatares` | Reutilizar la misma persona en todos los selectores compatibles |
| `/escenas-3d` | Distinguir crear una escena de importar un objeto |
| `/invitaciones/nueva` | Previsualizar y volver a la invitación guardada |
| `/webs/nueva` | Retomar una web desde Sites sin crear una segunda copia |
| `/juegos` | Separar crear un juego de abrir uno existente |
| `/tablero` | Enviar una referencia a la herramienta sin descargar y subir |
| `/workflows` | Llevar el material al destino y conservar las recetas exclusivas |
| `/editar/foto` | Abrir desde Biblioteca y guardar una versión sin perder el original |
| `/editar/video` | Volver al proyecto si el editor no está disponible |
| `/fondo` | Comparar el antes y el después sobre fondo claro y oscuro |
| `/modelos-3d` | Distinguir inspeccionar un modelo de crearlo |
| `/angulos` | Reutilizar la foto inicial al comparar vistas |
| `/fotos-de-video` | Elegir un fotograma y abrirlo en edición directamente |
| `/editar/portada` | Explicar dónde se abrirá el editor y cómo volver |
| `/editar/textos` | Ver la animación antes de incorporarla al video |
| `/anuncios` | Separar borradores, programados y publicados |
| `/diagnostico` | Mostrar primero el problema de mayor impacto y su solución |
| `/cuentas` | Identificar plataforma y negocio antes de vincular |
| `/resultados` | Mostrar periodo y siguiente acción cuando faltan datos |
| `/negocios` | Distinguir cambiar de negocio, editar su ficha y gestionar identidades |
| `/ayuda` | Abrir ayuda del paso actual y regresar sin perder contexto |
| `/videos` | Abrir el mismo video desde Trabajos y Biblioteca |
| `/programas` | Mostrar solo requisitos pertinentes a la app elegida |
| `/foto-a-3d` | Reutilizar la foto y entregar el objeto a Modelos 3D |
| `/lugar-3d` | Explicar el material de entrada y previsualizar la escena |
| `/configuracion` | Encontrar una preferencia por tarea y restaurarla |
| `/sistema` | Pasar de diagnóstico a reparación y volver al pedido |
| `/trabajos` | Encontrar cada tarea una vez y continuar desde el último estado |
| `/negocios/marketing?traer=1` | Confirmar de qué negocio se importa el catálogo |
| `/webs` | Distinguir adaptar, duplicar, editar y eliminar |
| `/invitaciones` | Reabrir un borrador sin repetir la configuración inicial |
| `/anuncios/calendario` | Mover una campaña y verificar fecha y zona horaria |
| `/anuncios/semana` | Mantener la semana y el negocio al cambiar de vista |
| `/anuncios/plantillas` | Usar una plantilla sin modificar su original |
| `/anuncios/nueva` | Revisar la cuenta y el coste antes de publicar |
| `/negocios/marketing` | Reutilizar la ficha existente y pedir solo datos faltantes |
| `/negocios/reporte` | Explicar el periodo y la procedencia de las cifras |
| `/opiniones` | Enviar una opinión con contexto opcional y confirmación |
| `/juegos/consola` | Indicar cómo salir y volver a la biblioteca de juegos |
| `/juegos/pc` | Mostrar compatibilidad y diferenciar instalación de ejecución |
| `/sistema/web` | Ver qué equipo está conectado y cómo desconectarlo |
| `/nuevo?modo=accion` | Cambiar desde una idea a clip sin perder el texto |
| ShadyAI → Más → Sites | Distinguir una URL, un pedido y la adaptación con repositorio |

## 6. Orden de entrega y control de calidad

1. **Resultado correcto**. Fijar como pruebas los pedidos de video de la sección 1, el intercambio de borradores, la posición del botón y la recuperación de los modelos. Verificar antes y después del cambio.
2. **Continuidad**. Probar en un entorno aislado dos negocios, una web en segundo plano, una tarea de código sin cuota y un trabajo de video en espera. Exigir cero duplicados, cero transferencias de datos entre negocios y un único resultado al reintentar.
3. **Menos decisiones**. Comparar la navegación actual y la propuesta con cinco personas nuevas y tres habituales. Pedir un clip sin voz, adaptar una base a Booka, encontrar la descarga de un modelo y recuperar un trabajo. Alternar el orden de las versiones. Registrar primera elección, retrocesos, tiempo hasta identificar el siguiente paso y resultado final. Meta inicial por tarea, al menos cuatro de cinco personas nuevas sin ayuda y ningún resultado incorrecto aceptado sin advertencia.
4. **Accesibilidad**. Completar los mismos pasos con teclado, foco visible, Escape y retorno del foco. Probar lector de pantalla, zoom al 200 %, movimiento reducido, temas claro y oscuro y textos en español e inglés. En dispositivo físico revisar teclado virtual, orientación y controles táctiles. Anunciar cambios de etapa sin leer cada actualización del progreso.

Estas metas son propuestas de validación. Quedan pendientes las pruebas con personas, dispositivos físicos, modelos y servicios reales. Ninguna cifra de esta revisión mide la calidad de una generación, el rendimiento efectivo de una GPU o una publicación en producción.
