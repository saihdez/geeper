# DeepSeek Harness en Geeper

Geeper usa el [SDK oficial](https://deepseek-harness.github.io/deepseek-harness/en/guide/python-sdk)
para gestionar sesiones de texto con el modelo de llama.cpp ya cargado. El modelo elegido,
el candado de GPU y el límite de tiempo siguen a cargo de Geeper. El perfil se fija en
`sdk-minimal` de la versión `0.3.0rc2`. Antes de cambiarla hay que revisar las herramientas
del perfil y ejecutar la prueba de integración.

## Cuándo se activa

- En el chat local de ShadyAI, para solicitudes de análisis, comparación, diagnóstico o
  planificación en español o inglés con al menos 2400 caracteres de contexto. Se comprueba
  la última petición. Es una heurística ajustable en `analisisComplejo`.
- En las secciones que usan `pedirJson`, como guiones, títulos, ganchos, anuncios y traducción,
  si la salida de llama.cpp incumple el esquema. También cubre la selección de plantillas
  de Escenas 3D y la planificación de Todo en 3D. Se intenta una corrección con la respuesta
  y hasta ocho errores. Se vuelve a validar antes de aceptar el resultado.
- Si no hay espacio de contexto, no hay SDK compatible o falla la sesión, se conserva el
  flujo habitual. Una cancelación detiene el proceso y sus hijos. Los límites de la sesión
  son 180 segundos para análisis y 45 para corrección, dentro del tiempo total del pedido.
- Las solicitudes simples, los JSON válidos, las imágenes, el render y los agentes que editan
  repositorios mantienen su ruta habitual. También la conservan los otros proveedores,
  incluidos Claude, ChatGPT, Nemotron, LM Studio, Magnitude, Basalt y Ollama.

## Preparación local

Con uv y Python 3.10 o superior, ejecuta `pnpm harness:preparar` en el repositorio.
El entorno queda en `node_modules/.cache/geeper-dsh`. Si se elimina, vuelve a prepararlo.
Para usar otro entorno de la misma versión, define `GEEPER_DSH_PYTHON` con la ruta
absoluta de su intérprete. Para desactivar el SDK, usa `GEEPER_DSH=0` al iniciar el proceso.

La sesión usa exclusivamente el puerto de llama.cpp en 127.0.0.1 y la ruta
`/v1/messages`. Se quitan las credenciales heredadas antes de iniciar el SDK, se deshabilitan
las herramientas de terminal y archivos y se crea un directorio temporal por petición.
Al finalizar, Geeper elimina el perfil y sus registros. No se inicia la interfaz web de DSH.

## Comprobación sin GPU

`GEEPER_PROBAR_DSH=1 pnpm exec vitest run tests/deepseek-harness.test.ts` usa el SDK
instalado y un servidor HTTP de prueba. Comprueba el protocolo, el texto recibido y la
ausencia de herramientas. La prueba se omite si falta el SDK o si no se habilita.
