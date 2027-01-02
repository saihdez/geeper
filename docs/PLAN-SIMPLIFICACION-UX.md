# Simplificación de Geeper por fases

El objetivo es llegar de una idea al resultado sin repetir datos ni tener que conocer los motores. La [auditoría](AUDITORIA-SIMPLIFICACION-UX.md) contiene la matriz de 54 recorridos y las condiciones de prueba. Conservar accesos, direcciones guardadas y opciones especializadas en todas las fases.

## Avance verificado el 28 de diciembre de 2026

La revisión de seguimiento pasó 217 pruebas en 26 archivos. Al abrir una receta y buscar alternativas más ligeras se conservan la categoría, el proyecto y la escena. En video se comprobaron pedidos sin narración en ambos idiomas y la separación entre la duración total y la de una introducción. El panel de trabajos identifica la edición de grabaciones en español e inglés.

| Fase | Cambios aplicados o comprobados | Falta para el cierre |
| --- | --- | --- |
| 1 | Se comprobó en Chromium el intercambio de borradores y la solicitud para un clip horizontal de quince segundos. Se recibieron tres tomas y el texto original en una API simulada. | Extender la comparación a los demás perfiles de generación. |
| 2 | En dos pestañas con dos negocios simulados se comprobó cancelar el cambio, cambiar, recargar y aislar borradores. Se probó el reinicio tras dos horas y el doble clic durante el envío. | Medir la recuperación con tareas reales simultáneas y cuota agotada. |
| 3 | La revisión antes de publicar enumera páginas, archivos locales ausentes, precios detectados, contactos, dominios externos y omisiones conocidas. Las webs nuevas distinguen copia de adaptación desde repositorio. | Revisar manualmente la exactitud de los datos y las interacciones que requieren JavaScript o servicios externos. |
| 4 | Se verificaron las cinco rutas directas y la conservación del proyecto y la escena en las cinco opciones de recetas. Seis editores abren el diagnóstico en otra pestaña. | Comprobar los resultados generados con cada motor instalado y la edición de archivos, personas y versiones. |
| 5 | Tras el recorrido inicial de 54 entradas a dos tamaños, se repitieron nueve rutas en español oscuro e inglés claro a 320, 390 y 1440 px con movimiento reducido. Ninguna de las 54 combinaciones mostró desbordamiento del documento ni alertas visibles. | Lector de pantalla, zoom real, dispositivos físicos y evaluación con usuarios. |

**Comprobaciones del conjunto.** Vitest ejecutó 15 146 pruebas con éxito y omitió 21. Pasaron TypeScript, ESLint y el control de duplicación y complejidad de los cambios. Next.js generó las 59 páginas estáticas en una copia aislada. Turbopack emitió 56 advertencias sobre el rastreo de rutas de archivos al empaquetar.

**Configuración de IA.** Los nueve controles visibles incluían ocho selectores de modelo y el tamaño de la página. Los ocho mostraron el aviso de sustitución. Tras simular un error al guardar se recuperó el valor anterior y permaneció el aviso. Se verificó el cambio de modalidad de video con teclado.

**GPU.** La RTX 5080 codificó con NVENC un patrón sintético de 720 × 1280 en H.264 a 30 cuadros por segundo. FFprobe confirmó 150 cuadros en 5 segundos. La ejecución con el bloqueo de Geeper duró 1,356 segundos. Esta medición cubre la codificación. La calidad de los modelos generativos sigue pendiente.

**Alcance de la revisión de webs.** Se lee el sitio compilado localmente. La herramienta reconoce referencias estáticas y muestra dominios sin contactar con ellos. El campo opcional `partida` del archivo `web.json` registra cómo nació la web. Las copias antiguas sin este dato conservan su formato. La procedencia no determina qué textos se han modificado después.

## 1. Control sobre el resultado inicial · En curso

- [x] Reconocer acciones con artículos definidos y pedidos explícitos de narración en español e inglés. Permitir cambiar de modalidad en un pedido libre y recuperar la sugerencia automática.
- [x] Mostrar la duración solicitada y exigir aceptación si la duración en segundos del clip es distinta. Revalidar cuando cambie alguna de las dos duraciones.
- [x] Transferir la idea libre al pulsar la otra modalidad si cabe y el destino está vacío. Mantener ambos textos si son distintos. Compactar los controles de Clip sin voz.
- [x] Mantener visibles los selectores de modelos al fallar la carga. En Configuración, agrupar los reintentos de filas fallidas. Diferenciar Descargas de Modelos por tarea.
- [x] Resolver instrucciones contradictorias de voz con una pregunta. Dar una opción explícita de intercambio entre borradores existentes. Probar duraciones escritas en palabras, minutos y decimales antes de ampliar la detección.
- [x] Mostrar el modelo efectivo, el alcance de la preferencia y la razón de una sustitución. Verificar recuperación parcial, elección desconectada y error al guardar. Revisar la primera vista de One-shot.

**Cierre**. Cada caso de la sección 1 de la auditoría tiene prueba de regresión y verificación en ambos tamaños. Comparar lo anunciado con el pedido recibido por una API de prueba. Garantizar que un fallo de consulta nunca autorice un cambio de proveedor.

## 2. Continuidad de tareas y negocios · En curso

- Inventariar los estados de Webs, trabajos multimedia y sesiones de ShadyAI. Unir la lectura en Trabajos por origen e identificador, sin reenviar solicitudes a los motores.
- Conservar el negocio inicial, el enlace de regreso y la última etapa confirmada. Mostrar porcentaje solo si se puede medir. Distinguir espera por GPU, cuota agotada y proceso interrumpido. Recuperar con una acción explícita y alternativas autorizadas.
- Proteger los cambios al alternar negocios. Separar ocultar el aviso de borrar el resultado. Enlazar al mismo proyecto desde Biblioteca y el panel flotante.

**Cierre**. Probar dos negocios, navegación, recarga, reinicio del servicio y doble clic. Un único resultado por encargo, ningún cruce de borradores y ninguna ejecución automática tras una interrupción.

## 3. Webs, Sites y repositorios · En curso

- Presentar por separado duplicación y adaptación con el alcance real de cada salida. Sugerir el repo cuando el origen lo identifica. Compartir el punto de entrada en Sites y Webs.
- Distinguir URL y descripción con contador y conservar ambas al pegar instrucciones mixtas. Paginar resultados y conservar los accesos de edición y eliminación.
- Antes de publicar, revisar idioma, marca, recursos, vínculos, precios, contactos y datos pendientes. Distinguir páginas adaptadas, heredadas y omitidas.

**Cierre**. Usar una base y un repositorio ficticios. Probar 400 y 401 caracteres, repo ausente, duplicación independiente y adaptación. Confirmar que la base no cambia y que los contactos heredados quedan identificados.

## 4. Navegación y configuración · En curso

- Mantener todas las herramientas visibles en Inicio. Unificar vocabulario, encabezados, errores, restauración de ajustes y acciones principales en español e inglés.
- Agrupar cuentas, descargas y preferencias de IA conservando enlaces antiguos. Regresar del diagnóstico al pedido. Aplicar los valores iniciales propuestos en la sección 4 de la auditoría.
- En Workflows llevar el material a las cinco herramientas directas y preservar los cinco recorridos exclusivos de recetas. Reutilizar la selección de archivos, personas y versiones en los editores.

**Cierre**. Probar los diez objetivos de Workflows. Cada resultado tiene una sola entrada en su galería. Elegir ajustes manuales sigue siendo posible. Ninguna descarga de terceros ni publicación se acepta al restaurar valores.

## 5. Calidad y validación · En curso

- Repetir las 54 entradas a 1440 × 900 y 390 × 844, incluyendo las alertas transitorias de la auditoría. Recorrer los formularios con teclado y lector de pantalla, zoom del 200 %, movimiento reducido, temas e idiomas. Incluir dispositivo físico y teclado virtual.
- Medir en pruebas con cinco personas nuevas y tres habituales los cuatro pedidos de la sección 6 de la auditoría. Comparar primera elección, tiempo hasta la siguiente acción, retrocesos y finalización con la versión anterior.
- Validar por equipo el perfil recomendado con tareas equivalentes y autorización de uso de GPU. Registrar tiempo, memoria, calidad y fallos. Mantener la elección manual cuando no haya evidencia suficiente.

**Cierre**. Al menos cuatro de cinco personas nuevas completan cada tarea sin ayuda. Ningún resultado incorrecto se acepta sin advertencia. Revisar tipos, estilo, pruebas y cambios por fase. Documentar cualquier excepción antes de publicar.
