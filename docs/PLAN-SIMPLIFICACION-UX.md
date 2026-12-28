# Simplificación de Geeper por fases

El objetivo es llegar de una idea al resultado sin repetir datos ni tener que conocer los motores. La [auditoría](AUDITORIA-SIMPLIFICACION-UX.md) contiene la matriz de 54 recorridos y las condiciones de prueba. Conservar accesos, direcciones guardadas y opciones especializadas en todas las fases.

## Avance verificado el 28 de diciembre de 2026

| Fase | Cambios aplicados o comprobados | Falta para el cierre |
| --- | --- | --- |
| 1 | Video pide aclarar la voz y permite intercambiar textos. One-shot pliega opciones. Configuración explica el alcance y avisa si se sustituye un modelo. | Validar todos los pedidos contra una API de prueba y aclarar la diferencia en los avisos de sustitución. |
| 2 | Trabajos enlaza webs y sesiones abiertas de código. Se conserva el negocio de la web y su avance local. Se comprobó el reinicio tras dos horas y el doble clic durante el envío en una pestaña. Video, clip y Sites avisan al cambiar de negocio con texto editado. | Comprobar la continuidad entre dos negocios y varias pestañas con tareas simultáneas, cuota y GPU. |
| 3 | Sites permite separar la dirección de las instrucciones y pagina resultados. La adaptación admite un repositorio sugerido. Publicar muestra idioma, origen y contactos disponibles. | Clasificar cada página y contacto heredado y comprobar recursos, precios y enlaces de cada salida. |
| 4 | Cuentas, descargas y modelos se agrupan en IA. Se conservan los enlaces previos. Se eliminó un título duplicado en Workflows. | Probar el traspaso real de material en los diez recorridos, el regreso desde diagnóstico y los controles compartidos de los editores. |
| 5 | Pasaron 175 pruebas en 22 archivos. Se midieron 54 rutas en Chromium a 1440 × 900 y 390 × 844 sin desbordamiento horizontal del documento tras repetir las rutas que fallaron al cargar. | Completar la evaluación de accesibilidad, dispositivos, usuarios y rendimiento descrita abajo. |

En la simulación de fallos de modelos, las dos primeras ejecuciones agotaron el tiempo buscando el aviso. Al mantener el fallo por tarea en las consultas repetidas, se recuperaron los nueve selectores. Tras simular un error de guardado se restauró el valor anterior y se contaron ocho de nueve avisos de sustitución esperados. Queda pendiente determinar si la diferencia está en la interfaz o en la medición.

## 1. Control sobre el resultado inicial · En curso

- [x] Reconocer acciones con artículos definidos y pedidos explícitos de narración en español e inglés. Permitir cambiar de modalidad en un pedido libre y recuperar la sugerencia automática.
- [x] Mostrar la duración solicitada y exigir aceptación si la duración en segundos del clip es distinta. Revalidar cuando cambie alguna de las dos duraciones.
- [x] Transferir la idea libre al pulsar la otra modalidad si cabe y el destino está vacío. Mantener ambos textos si son distintos. Compactar los controles de Clip sin voz.
- [x] Mantener visibles los selectores de modelos al fallar la carga. En Configuración, agrupar los reintentos de filas fallidas. Diferenciar Descargas de Modelos por tarea.
- [x] Resolver instrucciones contradictorias de voz con una pregunta. Dar una opción explícita de intercambio entre borradores existentes. Probar duraciones escritas en palabras, minutos y decimales antes de ampliar la detección.
- [ ] Mostrar el modelo efectivo, el alcance de la preferencia y la razón de una sustitución. Verificar recuperación parcial, elección desconectada y error al guardar. Revisar la primera vista de One-shot.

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
