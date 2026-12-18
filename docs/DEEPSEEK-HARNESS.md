# DeepSeek Harness en Geeper

En **Más → Plugins → DeepSeek Harness** puedes comprobar el SDK y cambiar seis opciones.
Vienen activadas por defecto en esta PC. Al cambiarlas se guardan en el archivo privado
`harness.json` del directorio de configuración. Si el archivo es ilegible se pausan las opciones.
Si ShadyAI sigue trabajando con una versión anterior, el panel comprueba el estado cada 30 segundos mientras está abierto.
En Linux puedes guardar los ajustes mientras esperas.

## Cuándo se activa

Geeper conserva el modelo local elegido, su ciclo de carga, el candado de GPU y los límites
del pedido. Funciona con llama.cpp, LM Studio, Basalt y Magnitude en las rutas locales compatibles.
Las tres primeras funciones y el diagnóstico usan el [SDK oficial](https://deepseek-harness.github.io/deepseek-harness/en/guide/python-sdk).
Las otras dos preparan contexto en Geeper sin pedir una respuesta adicional.

- **Análisis complejo** reconoce peticiones de análisis, comparación, diagnóstico o planificación
  en español e inglés con al menos 2400 caracteres de contexto. Si se pide verificar a fondo,
  el umbral baja a 1200. Se evalúa la última petición.
- **Segunda revisión** permite otra respuesta en la misma sesión si se pide verificar el análisis
  y queda espacio. Consume tiempo de inferencia adicional.
- **Corrección de formato** intenta reparar una vez las salidas que incumplen un esquema JSON
  y las valida de nuevo. Cubre los flujos que pasan el validador, como guiones, anuncios,
  traducción y planificación 3D. Un JSON válido pasa directamente.
- **Diagnóstico de código** propone hipótesis a Codex tras detectar dos resultados consecutivos
  de herramientas con errores en el puente local. Se limita a una consulta por turno.
  Codex conserva el control de la ejecución y sus permisos.
- **Tareas recurrentes** incluye hasta 3500 caracteres del último resultado satisfactorio
  de la misma tarea si se pide comparar con el anterior y se eligió un modelo local.
  Los nuevos resultados guardan una huella opcional del pedido y modelo. Los resultados
  sin huella compatible se omiten. La fecha se añade al final para conservar comandos como `/tdd`.
- **Skills y conectores** aporta al chat local los nombres configurados cuando se solicitan.
  También puede aplicar una guía destacada compatible para marketing, lanzamiento, precios,
  marca, SEO, calendario, revisión de código, diagnóstico, TDD o animación. Una selección
  explícita con `/` tiene prioridad. Esta función no ejecuta conectores ni comprueba sus credenciales.

## Preparación local

Con uv y Python 3.10 o superior, ejecuta `pnpm harness:preparar` en el repositorio.
El entorno queda en `node_modules/.cache/geeper-dsh`. Para usar otro entorno de la misma
versión, define `GEEPER_DSH_PYTHON` con la ruta absoluta del intérprete. Para desactivar
la integración usa `GEEPER_DSH=0` al iniciar los procesos.

El perfil es `sdk-minimal` de la versión `0.3.0rc2`. La sesión usa `127.0.0.1` y
`/v1/messages` directamente con llama.cpp o mediante un puente temporal con una clave
por petición. Se quitan las credenciales heredadas del entorno del SDK y se deshabilitan
sus herramientas de terminal y archivos. El perfil temporal se elimina al finalizar.
Si falta el SDK, falla la sesión o no cabe el contexto, Geeper conserva el flujo habitual.
El límite es de 180 segundos para análisis o diagnóstico y 45 para corrección, dentro
del tiempo total disponible. Cancelar el pedido detiene la sesión.

## Comprobación sin GPU

`GEEPER_PROBAR_DSH=1 pnpm exec vitest run tests/deepseek-harness.test.ts tests/harness-automatizaciones.test.ts`
prueba el SDK con servidores simulados, las revisiones y la selección de contexto.
La prueba del SDK se omite si falta el entorno o si no se habilita.
