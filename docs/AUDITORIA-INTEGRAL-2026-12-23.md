# Auditoría integral de Geeper

**23 de diciembre de 2026 · Revisión `941b713d` · Rama `integracion/sesiones-2026-11-19`**

> **Actualización del 24 de diciembre** · Consulta la [integración y las pruebas posteriores](auditoria-2026-12/INTEGRACION.md). Este documento, las sondas y el CSV inicial conservan la evaluación de la versión anterior.

## Decisión de producto

**Usaría Geeper como estudio local con supervisión. Mantendría la publicación automática en pausa hasta cerrar las incidencias de aprobación, cuenta y calendario.** También verificaría una restauración completa antes de confiarle la única copia de un proyecto de cliente. Estas son recomendaciones de la auditoría. La configuración del estudio sigue igual.

El problema de mayor impacto aparece al pasar de una pantalla a otra. En una campaña de cuatro semanas con un producto, una cuenta y tres fechas por semana, Geeper aceptó **12 aprobaciones**, creó **una sola publicación** y, al simular que esa publicación tuvo éxito, mostró **12 fechas publicadas**. Incluso mientras la red figuraba como procesando, las 12 aparecían publicadas. El calendario, la cola y el informe mensual no cuentan el mismo hecho.

Otras tres pruebas explican por qué conviene intervenir antes de ampliar la automatización.

- El asistente ofreció solo el canal A de dos conectados. El negocio activo tenía asignado B. Encoló la versión 1 vertical de un proyecto cuya versión 3 ya era horizontal.
- El piloto tomó una privacidad pública que se cambió **después** de aprobar con la cuenta en privado. Una revocación también reapareció al guardar desde otra pestaña. Son dos caminos independientes por los que se pierde la intención de la persona.
- Dos ediciones simultáneas obtuvieron respuesta satisfactoria. El nombre nuevo desapareció de la versión final. Conservar el historial permite recuperar parte del trabajo si alguien se da cuenta.

Todos los canales, publicaciones y proyectos de estas pruebas eran ficticios. Se observaron las decisiones de la aplicación y su cola local. Ningún video se envió a una red.

| Uso previsto | Dictamen a esta fecha | Condición principal |
|---|---|---|
| Producir, editar y exportar localmente | Viable con supervisión para el recorrido probado | Una edición a la vez, conservar los originales y revisar el archivo final |
| Trabajar con varias marcas | Condicionado | Verificar el negocio, el producto y la cuenta en cada entrega |
| Dejar que Geeper publique por sí solo o por medio del chat | Bloqueado | Aprobación exacta y revocable, calendario reconciliado, pruebas privadas del proveedor |
| Entregar webs e invitaciones | Condicionado | Abrir el ZIP final y comprobar audio, fotos y enlaces después de cada guardado |
| Usarlo como archivo único de clientes | Bloqueado | Recuperación íntegra demostrada después de fallo o borrado |
| Distribuir una versión estable para equipos ajenos | Pendiente de validación | Instalación limpia, actualización, restauración y capacidades verificadas por sistema operativo |

**Orden de lectura** · [Qué se probó](#evidencia) · [Hallazgos prioritarios](#prioridades) · [Cobertura por área](#cobertura) · [Plan de cierre](#plan) · [Criterios de salida](#salida)

## Qué significa terminar Geeper

Tomé como alcance el [producto de video](PRODUCTO.md), el [catálogo que ve el usuario y conoce el asistente](PLATAFORMA.md), las [metas de marketing multinegocio](AUDITORIA-EQUIPO-MARKETING.md), la [experiencia de uso](PLAN-RENOVACION.md), el [escritorio](ESCRITORIO.md) y la [versión web](WEB.md). Revisé también las brechas y auditorías anteriores como antecedentes. Sus listas describen otras revisiones y requieren confirmación antes de contarlas como pendientes actuales.

Propongo un criterio verificable para el “100 %”. Cada función que se ofrezca como estable debe completar su recorrido con datos válidos, explicar lo que falta con datos incompletos, soportar una interrupción, permitir corregir o deshacer cuando corresponda y dejar evidencia del resultado correcto. Para una publicación importa tanto el archivo como **quién autorizó qué versión, en qué cuenta, con qué visibilidad, para qué fecha y con qué resultado**. Las capacidades experimentales u opcionales deben estar identificadas y separadas de las promesas estables.

El desarrollo puede sostenerse en el modelo local del proyecto, con coste recurrente base de US$0, una sola tarea pesada de GPU a la vez y autorización humana para relanzar una generación interrumpida. Un porcentaje de avance global sería engañoso sin una lista de entregables pactada y sin ensayos del equipo y las redes reales.

<a id="evidencia"></a>
## Evidencia y límites

La base de evaluación es el árbol Git `827f9ce9f9c98cee3f460ff8a2eefaea96f93955` de `941b713d3b7fbd25d0a605c5e85d4ba8523688b3`. La copia de pruebas se cotejó con ese árbol. Los primeros ensayos coincidieron con ediciones en Webs y ShadyAI. Repetí los controles sobre la revisión fija y presento aquí este último resultado. Se reutilizaron dependencias y herramientas ya instaladas. Las bases, proyectos y medios de prueba se crearon aparte.

| Control | Resultado observado | Alcance real |
|---|---|---|
| Inventario | 56 páginas de Next, 259 archivos de rutas HTTP, 11 modelos Prisma | 35 secciones del menú, 17 herramientas de edición, 24 apps de Media y 32 acciones documentadas del asistente. Las categorías se solapan |
| Cola y ejecución | 53 tipos declarados y 53 ejecutores correspondientes, en 7 motores | Coinciden los identificadores de [cola](../src/lib/cola.ts#L18) y [ejecutores](../worker/ejecutores.ts#L815). Queda por probar cada motor con su material real |
| TypeScript y ESLint | `pnpm typecheck` y `pnpm lint` pasaron | Se comprobó además el archivo de sondas final con ESLint |
| Suite principal | `pnpm test --maxWorkers=3` pasó con **12 553 pruebas aprobadas y 23 omitidas**, 477 archivos aprobados y 2 omitidos, 144,61 s | Node 24.22.2, pnpm 10.34.7, Linux/WSL. Se aisló el directorio de usuario y se indicó la CLI local de VectorCraft |
| Paquete [shortform-qc](../packages/shortform-qc/package.json) | Compilación y **55 pruebas en 5 archivos** aprobadas | Suite separada, sin sumarla a la principal como indicador de cobertura |
| Producción local | `pnpm build` pasó con 56 advertencias de Turbopack | 55 avisos de acceso dinámico que amplía el rastreo de archivos y uno de patrón de archivos de entorno. Hace falta comprobar el contenido y peso del paquete distribuible |
| Navegación con Chrome | [49 rutas × 2 tamaños](auditoria-2026-12/pantallas.csv), 1440 × 1000 y 390 × 844. 98 respuestas finales HTTP 200. Sin excepciones de página ni desbordamiento horizontal del documento en la muestra | `/plantillas` redirigió a `/negocios`. Las peticiones de ShadyAI devolvieron 503 con su servidor aislado y Avnac 400 al faltar la app. Se dejó sin arrancar el proceso de trabajos. El aviso de pausa fue visible |
| Flujos HTTP con datos ficticios | Crear negocio, guardar marketing, crear campaña, crear web y generar ZIP de 61 733 bytes. Editar v1 → v2 y restaurar v1 como v3. Cambiar formato produjo v4 | Se comprobaron respuestas y archivos. En v4 el editor avisó de cambios sin exportar. Crear por API y abrir la pantalla no ensaya cada interacción con el ratón |
| Interfaz web | `pnpm web:armar` generó 607 archivos en la lista de caché, 155,3 MB sin comprimir. Chrome guardó los 607 | Apagado el servidor estático, `/`, `/nuevo` y `/proyectos/prueba` llegaron desde el service worker con 200 y mostraron la pantalla de conexión. Falta probar el motor vinculado y las actualizaciones con datos reales |
| Diagnóstico local | `pnpm run doctor` salió con código 1. API de MPT, Kokoro, Hyperframes, FFmpeg, Blender y herramientas locales detectadas. `mpt-ollama` y `mpt-image-server` figuraban detenidos o ausentes | El diagnóstico se ejecutó con configuración de prueba y consulta de IP externa bloqueada. Había 4 777 MiB de VRAM libres de 16 303 en ese instante. Las conexiones sociales de esta copia eran deliberadamente vacías |

No se solicitó una corrección del producto. No cambié la lógica ni el esquema, no modifiqué los proyectos reales, no ejecuté generación por GPU, no conecté cuentas, no instalé ni publiqué una versión. No probé una red de producción, una instalación nativa desde cero, la atribución de compras en productos externos ni una restauración del estudio real. La revisión de consentimientos y licencias se limita a cómo Geeper aplica sus propios controles.

### Cómo repetir los escenarios locales

El [script de sondas](auditoria-2026-12/sondas.mjs) y el [resultado observado](auditoria-2026-12/resultado.json) acompañan el informe. En una copia de la revisión indicada, con dependencias instaladas y cliente Prisma generado, ejecutar desde la raíz lo siguiente.

```bash
node --import tsx docs/auditoria-2026-12/sondas.mjs
```

El script crea un directorio temporal y una SQLite nueva con `prisma db push`, usa canales y archivos ficticios, desactiva servicios opcionales y bloquea `fetch` en el proceso. No arranca el worker. Simula el reloj de despacho y la respuesta de la red modificando registros locales. Para comprobar la reacción a un error de disco fuerza un fallo al sustituir un ZIP. Al salir elimina solo su directorio temporal. El objeto JSON describe lo que ocurrió. **Un código de salida cero significa que se pudo observar el comportamiento**. Los criterios de aceptación de las secciones siguientes son los que deben pasar tras los arreglos. En tres repeticiones consecutivas el resultado coincidió byte por byte. El orden de dos escrituras simultáneas puede variar en otros ensayos.


### Render real y control de calidad

Hice tres llamadas a [`renderEntregar`](../src/lib/render.ts#L68) con un proyecto desechable basado en [la muestra de pruebas](../tests/fixtures.ts). Usé tres clips de tres segundos generados con `testsrc2`, un tono de 440 Hz, subtítulos de prueba y la plantilla Dimerso. Forcé la ruta de CPU y conservé aparte el primer resultado para compararlo. Los [registros y mediciones](auditoria-2026-12/entregas.json) permiten verificar la diferencia.

| Entrega | Qué cambió | Resultado |
|---|---|---|
| Primera | Versión 1, formato 9:16 | 42,573 s de proceso. MP4 de 4 671 703 bytes, SRT, informe y hoja de contacto. 13 reglas con resultado favorable |
| Segunda | Mismas entradas | 1,861 s. Se reutilizaron la mezcla y el MP4. Nuevo registro con la misma ruta y huella |
| Tercera | Proyecto en v4 horizontal. Cambié el texto de marca y título final de la plantilla de prueba, y pedí expresamente un render de la v1 | 35,959 s. MP4 de 4 699 017 bytes. Se sustituyó la ruta anterior. Tres filas aprobadas, dos huellas distintas y un solo MP4 en esa ruta |

El primer video duró 12,1 s, audio y video coincidieron, 1080 × 1920 a 30 fps, 363 fotogramas, Rec.709 de rango limitado, −14,15 LUFS, pico −12,86 dBTP, seis grupos de subtítulos y cero duplicados detectados antes del cierre. Hyperframes informó cero errores y tres avisos de estructura anidada en marca, subtítulos y cierre. El ensayo acredita la cadena técnica de un caso pequeño. Quedan fuera la naturalidad de una voz, sincronía del habla, calidad creativa, comprensión del guion y consistencia de personajes.

### Lectura de arquitectura

Archify analizó 1 232 archivos del árbol fijo con su adaptador de TypeScript en unos 13,2 s, medidos entre el inicio del registro y la salida final. El mapa local está en `.archify/auditoria-integracion-20261223-171947/fijo/analysis/repo.analysis.html`. Permite explorar dependencias y copiar tareas de revisión. Es una captura local del código y no forma parte de los archivos versionados del informe. Excluyó 498 por su función de pruebas o generación, identificó 41 de Python fuera del adaptador y registró 78 referencias desconocidas y 4 opacas. Obtuvo cero errores de análisis y cinco avisos. Dos corresponden a herramientas auxiliares en `.claude`. Los tres de Geeper están en [VistaPr](../src/components/shady-pr.tsx#L47), [VistaGithub](../src/components/shady-github.tsx#L20) y el [servidor de ShadyAI](../scripts/shady/servidor.ts). El análisis de dependencias resueltas no señaló ciclos. La primera pasada usaba una copia anterior con cambios en curso y un alcance menor. Aquí se toma la pasada sobre el árbol completo fijado.

Estos avisos indican dónde será más difícil probar cambios. Los defectos críticos de este informe se reprodujeron entre componentes que por separado pueden compilar y funcionar. Conservaría la separación de capas de [sus pruebas](../tests/capas.test.ts), el control de trabajos por motor, los pasos reutilizables y el control técnico del archivo al subirlo. Concentraría el trabajo en las decisiones que hoy se vuelven a calcular en distintas partes.

<a id="prioridades"></a>
## Hallazgos prioritarios

**P0** bloquea el uso autónomo o pone en riesgo una entrega aprobada. **P1** requiere corrección antes de usar la función afectada como proceso confiable para clientes. **P2** cubre operación, mantenimiento y mejoras de experiencia. La prioridad se basa en el impacto. No se estimó la frecuencia. Cada nombre entre comillas de código se puede buscar en [los resultados](auditoria-2026-12/resultado.json), salvo la prueba de render que tiene su propio archivo.

### P0 · Publicación y entregas

#### A01. El asistente elige la primera cuenta y admite un render antiguo

**Reproducido** en `asistente`. Había dos cuentas de YouTube conectadas. Apareció únicamente la más antigua, A. La marca activa tenía B. El nombre de A sí era visible. El formulario carecía de opción para elegir B. El proyecto de prueba no tenía marca inequívoca, lo que hace especialmente importante elegir la cuenta. Con la versión actual en 16:9, el asistente encoló la v1 en 9:16.

[El formulario](../src/lib/manos.ts#L219) pide red y privacidad. [El catálogo](../src/app/api/asistente/manos-servidor.ts#L96) agrupa por red y [la ejecución](../src/app/api/asistente/manos-servidor.ts#L151) vuelve a buscar cuenta y render. [Publicar](../src/servicios/publicar-render.ts#L85) comprueba proyecto y aprobación técnica. [La subida](../src/servicios/redes/publicar.ts#L81) comprueba el MP4. Estas verificaciones siguen siendo necesarias aunque no resuelvan la selección.

**Cierre** · Compartir entre chat, editor y piloto la selección por identificadores de negocio, cuenta, versión y render. Mostrar miniatura, formato, nombre de la cuenta y privacidad. Exigir elección explícita si hay ambigüedad. Permitir una versión anterior solo cuando se seleccionó deliberadamente. Abrir con A y B, cambiar de marca, editar el video o desconectar B durante la confirmación debe conservar la selección válida o pedir una nueva, sin sustituirla.

#### A02. Aprobar puede autorizar otro render o una visibilidad distinta

**Reproducido** en `cambioDeRender` y `calendario`. La semana devolvió `render-cambio`. Antes de aceptar terminó `render-nuevo` y se aprobó este último. En otra prueba se modificó el valor por defecto de la cuenta después de aprobar con privacidad privada. La solicitud local resultante fue pública. El cambio de preferencia de cuenta fue deliberado en la prueba. El problema es que también se aplicó a una entrega aprobada antes del cambio. [Las opciones se fijan al encolar](PUBLICAR.md#L449) y la aprobación semanal puede ocurrir días antes.

[La interfaz](../src/components/anuncios/aprueba-semana.tsx#L88) envía la fecha, la cuenta y los textos. [El servicio](../src/servicios/marketing/piloto.ts#L250) elige el render en ese instante. La [aprobación](../src/lib/anuncios/esquema.ts#L163) guarda parte de los datos y [el despacho](../src/servicios/marketing/piloto.ts#L326) vuelve a decidir la privacidad.

**Cierre** · Aprobar exactamente la revisión mostrada con su archivo, destino, textos, privacidad efectiva, fecha, hora y zona. Si algo cambia entre vista y confirmación, devolver un conflicto legible. Después de aprobar, cualquier cambio material debe conservar el acuerdo original o invalidarlo y solicitar revisión. Probar cambio de render, privado a público, hora, cuenta y contenido.

#### A03. Una pestaña anterior puede deshacer una revocación

**Reproducido** en `revocacion`. Se leyó una campaña, se retiró la aprobación y se confirmó que estaba vacía. Guardar una edición del nombre de marca desde la copia previa repuso la aprobación. [Guardar la campaña](../src/servicios/anuncios/servicio.ts#L89) reemplaza el documento completo. [Aprobar o retirar](../src/servicios/marketing/piloto.ts#L250) también trabaja sobre una copia.

**Cierre** · Separar autorización, revocación y estado de entrega de los campos editables del formulario. Usar revisión esperada y operaciones parciales. Comprobar la autorización de nuevo al reclamar el trabajo y antes del envío. Si el proveedor ya recibió el pedido, explicarlo sin prometer una cancelación imposible. Una revocación seguida de un guardado antiguo y un reinicio debe producir cero trabajos nuevos.

#### A04. Eliminar un negocio pausado vuelve a habilitar sus fechas

**Reproducido** en `pausa`. Una fecha autorizada y vencida en ese instante produjo cero trabajos con el piloto apagado y uno después de eliminar la marca. [Borrar el negocio](../src/lib/negocios.ts#L94) lo saca de la lista y [el piloto](../src/servicios/marketing/piloto.ts#L298) construye las excepciones con las marcas que siguen existiendo. Además, por inspección, [un archivo ilegible](../src/lib/marketing/disco.ts#L19) devuelve valores iniciales con [piloto activo](../src/lib/marketing/esquema.ts#L118).

**Cierre** · Antes del despacho, si la campaña tiene dueño, exigir que siga existiendo, esté activo, tenga datos legibles y autorice la cuenta. Distinguir una campaña independiente de una campaña huérfana. Antes de borrar, enseñar las entregas futuras y permitir cancelarlas o reasignarlas con autorización nueva. Verificar pausa, borrado, archivo dañado y recuperación.

#### A05. Doce fechas pueden convertirse en una sola publicación

**Reproducido** en `calendario`. El [plan mensual](../src/lib/marketing/plan.ts#L93) rota conceptos. Un concepto con un video y una cuenta se repite. [La restricción de unicidad](../prisma/schema.prisma#L230) identifica una publicación por render y cuenta. [Al encontrar una anterior](../src/servicios/marketing/piloto.ts#L317), el piloto la asigna a la fecha nueva y la marca hecha. [La vista semanal](../src/servicios/marketing/piloto.ts#L91) trata también `procesando` como `publicada`. La sonda consultó el servicio de la semana sobre cuatro semanas completas para poder reconciliar todo el periodo.

**Cierre** · Distinguir un reintento de la misma fecha de una repetición intencionada en otra. Conservar la protección frente a doble clic, reanudación y dos procesos simultáneos. Por defecto, si se reutiliza un archivo ya enviado al mismo canal, solicitar una variante o una decisión expresa antes de aceptar el calendario. Si se permiten repeticiones, identificar cada entrega por campaña, entrada y cuenta, conservar su revisión y el identificador que devuelve la red. Doce fechas deben producir doce resultados explicables. Si solo se admite un envío, los otros once deben quedar bloqueados o pendientes de preparar.

#### A06. La aprobación semanal ignora un fallo de la revisión comercial

**Reproducido** en `revisionComercial`. El proyecto de la muestra tenía `comercial=false` y una fila de render aprobado. [La revisión de Anuncios](../src/lib/anuncios/revision.ts#L266) marcó fallo en licencias. El piloto aceptó las doce fechas. [Preparar para anuncio](../src/servicios/anuncios/servicio.ts#L163) permite corregir el destino, mientras que [el control de calidad](../src/lib/qc.ts#L334) decide si las dudas son avisos o bloqueos según el uso previsto. La prueba acredita una divergencia interna. No determina los derechos sobre ningún material real.

**Cierre** · Aplicar la misma decisión a «Hazla toda», preparación manual, aprobación, chat y envío. Una pieza comercial debe acreditar los requisitos internos de uso, formato, destino y revisión de afirmaciones aplicables. Si el uso es orgánico, declararlo expresamente y aplicar sus propias reglas. Probar un archivo técnicamente correcto con revisión comercial pendiente, otro bloqueado y uno válido. La primera pantalla debe explicar qué falta y ofrecer cómo resolverlo.

#### A07. Una nueva entrega sustituye el archivo de aprobaciones anteriores

**Reproducido** en las [tres entregas](auditoria-2026-12/entregas.json). [El motor](../src/lib/render.ts#L78) obtiene la plantilla vigente y [construye la ruta](../src/lib/render.ts#L127) con versión y perfil. [Crea registros nuevos](../src/lib/render.ts#L236) y cambia el estado del proyecto aunque haya entregado otra versión. Al rehacer v1 con la plantilla cambiada, la huella del MP4 pasó de `84c89d2b…` a `c3c50aa6…`. Las dos aprobaciones antiguas apuntaban al archivo nuevo. La v4 horizontal quedó con estado general `entregado` tras generar la v1 vertical.

Hay dos protecciones valiosas. [El editor](../src/components/editor-proyecto.tsx#L630) compara contenido y avisa cuando el último render queda atrás. La comprobación de huella al subir puede rechazar el archivo reemplazado. Ambas deben conservarse.

**Cierre** · Guardar una entrega inmutable por resultado, con su plantilla resuelta, perfil, medios, versión del compilador, MP4, SRT, informe y miniatura. Si el contenido coincide, reutilizar el resultado de manera explícita. Si cambia, crear otra ruta. El estado general debe derivarse de la versión vigente. Repetir este ensayo y descargar las dos variantes originales por su identificador, con la huella esperada en ambas.

### P1 · Trabajo guardado y recuperación

#### D01. Dos ediciones aceptadas pueden perder un cambio

**Reproducido** en `ediciones`. Se enviaron a la vez renombrar y cambiar formato. Ambas respuestas HTTP fueron 200 y se grabaron tres versiones contando la inicial. La última conservó el formato, pero perdió el nombre. [La ruta de edición](../src/app/api/proyectos/[id]/editar/route.ts#L55) lee antes de [tomar la transacción de escritura](../src/lib/almacen.ts#L40). Se protegen los números de versión y quedan dos copias completas que compiten.

**Cierre** · Aplicar las operaciones compatibles sobre el contenido más reciente dentro de la transacción, siguiendo el precedente de [`guardarEncima`](../src/lib/almacen.ts#L80). Si dos operaciones modifican el mismo elemento de forma incompatible, devolver conflicto y mantener el cambio de la persona para resolverlo. Repetir con dos pestañas, una operación del chat y una tarea larga. Dos respuestas de éxito deben conservar ambos cambios.

**Riesgo adicional por inspección** · [El guardado](../src/lib/almacen.ts#L106) escribe `geeper.json` antes de confirmar la transacción SQLite. [Render](../src/lib/render.ts#L61) lee la tabla Version y [Anuncios](../src/servicios/anuncios/servicio.ts#L58) también usa el archivo. Simular una interrupción entre ambas escrituras y conciliar revisiones al abrir. El proyecto declara `geeper.json` como fuente de verdad. Conservar ambas copias en conflicto y dar una recuperación verificable.

#### D02. La papelera pierde relaciones necesarias para restaurar

**Reproducido** en `papelera`. Se pudo eliminar un proyecto que tenía una tarea pausada, historial, una publicación local fallida y un concepto enlazado. Quedaron cero versiones y cero publicaciones en la base. El concepto seguía apuntando a `mes`. [El borrado](../src/lib/eliminar-proyecto.ts#L23) mueve la carpeta y borra la fila con [relaciones en cascada](../prisma/schema.prisma#L227). [La confirmación](../mensajes/es/editor.json#L124) menciona versiones, renders y papelera. El peligro adicional está en perder la relación con campañas, entregas y resultados. Esto tampoco retira lo ya publicado en una red.

**Cierre** · Archivar de forma reversible, mostrar dependencias y resolver tareas pausadas o futuras. Mantener identificadores, cifras e historial. Probar borrar → restaurar → abrir campaña → descargar la misma entrega → consultar los mismos resultados. La purga definitiva debe ser otra acción.

#### D03. Una copia incremental puede conservar datos viejos

**Reproducido bajo una condición precisa** en `respaldo`. Dos JSON del mismo tamaño recibieron marcas de modificación de 100 y 700 ms dentro del mismo segundo. Se simularon dos fechas de copia. La segunda conservó v1 aunque el origen contenía v2. [La comparación](../src/lib/respaldo.ts#L175) usa tamaño y segundos completos. La prueba fuerza la coincidencia de fechas. No estima con qué frecuencia ocurre en este equipo.

[La estrategia existente](../src/lib/respaldo.ts#L1) conserva siete instantáneas de la base con `VACUUM INTO`. La copia de archivos a otro destino depende de la configuración. La copia SQLite por sí sola no contiene los medios del estudio.

**Cierre** · Comparar contenido al reutilizar archivos mutables, registrar qué se copió u omitió y verificar la copia con un inventario. Restaurar en otra carpeta sobre una base vacía y abrir un video, su historial, medios, marca, web, invitación y campaña. Separar las credenciales que haya que volver a conectar. Mostrar fecha de última copia completa y de última restauración comprobada.

#### D04. Una invitación rechazada puede perder el audio anterior

**Reproducido** en `invitacion`. Se solicitó quitar el audio y usar un tema todavía sin diseñar. El guardado fue rechazado. El JSON previo aún decía que había música de archivo, pero `musica.mp3` ya se había eliminado. [El servicio](../src/lib/invitaciones/construir.ts#L205) modifica medios antes de construir y validar la invitación en la línea 268. La pérdida de foto por un camino parecido queda como riesgo por inspección.

**Cierre** · Validar primero, preparar en una carpeta temporal y sustituir documento y medios juntos. Fallar al elegir tema, convertir audio o procesar una foto debe conservar la última invitación reproducible, incluido el ZIP anterior si existe.

#### D05. La web editable y el ZIP pueden pertenecer a ediciones distintas

**Reproducido mediante fallo de escritura simulado** en `zip`. Tras cambiar «Tienda anterior» por «Tienda nueva» falló la sustitución del ZIP. La web ya contenía el nombre nuevo y el ZIP era idéntico al anterior. [Guardar](../src/servicios/webs/disco.ts#L132) escribe el documento y compila después. [Publicar desde el negocio](../src/app/api/negocios/web/route.ts#L27) comprueba que puede leer la web y el ZIP, sin comparar sus revisiones. No se hizo un despliegue.

**Cierre** · Asociar diseño, medios, compilación y ZIP a la misma revisión. Ante un fallo, identificar claramente el borrador pendiente y la última versión publicable. Impedir que «Publicar» envíe en silencio un paquete anterior. Simular falta de espacio y volver a intentar sin perder cambios.

### P1 · Negocio, campaña y resultados

#### M01. El plan admite más frecuencia de la que genera y recorta el catálogo

**Reproducido** en `frecuencia`. Con una ubicación y diez publicaciones semanales se obtuvieron 28 fechas en cuatro semanas frente a las 40 solicitadas. [La pantalla](../src/components/marketing-negocio.tsx#L243) y [el contrato de datos](../src/lib/marketing/esquema.ts#L70) admiten hasta 28 por semana en cada red. [La planificación](../src/lib/marketing/plan.ts#L17) limita a siete días, seis ideas y cuatro ubicaciones en la vía general. Una campaña basada solo en pilares crea ideas con guion vacío y [la producción](../src/servicios/anuncios/servicio.ts#L131) pide al menos 20 caracteres. Esto último requiere un paso de redacción.

**Cierre** · Elegir una capacidad real y comunicarla antes de guardar. Mostrar fechas, variantes por producir, productos fuera del mes, horas y guiones pendientes. Para un catálogo grande, rotar productos entre periodos o dejar seleccionarlos. Probar 0, 1, 7, 10 y 28 por semana, ocho productos, cinco ubicaciones, un mes sin productos y un periodo que cruza de mes. Cada límite debe ser explícito.

#### M02. Un recordatorio interno llega a la lista de piezas publicables

**Reproducido** en `tareaInterna`. Con la plantilla de Farol y un video aprobado en la primera idea, la acción «Revisión: Revisar qué funcionó» apareció como lista, con esa frase en el texto para publicar. [La plantilla](../src/lib/paquetes/aplicar.ts#L178) vincula la revisión a la primera idea. [La semana](../src/servicios/marketing/piloto.ts#L125) la interpreta como pieza. Aún hace falta que una persona la apruebe.

**Cierre** · Distinguir tareas internas, piezas por producir y publicaciones mediante un tipo explícito. Mostrar las tareas en el calendario, excluirlas de los envíos, los contadores de publicaciones y la aprobación masiva. Probar todas las plantillas con el primer video terminado.

#### M03. La marca, el producto y la página se resuelven por caminos diferentes

**Reproducido** en `web` y `productos`. Marketing dirigía la campaña a una web nueva mientras [el contexto del guion](../src/lib/memoria-disco.ts#L81) afirmaba que la marca todavía no tenía página. La sonda configuró esa combinación directamente. [La ruta de publicación web](../src/app/api/negocios/web/route.ts#L32) también actualiza el registro de marketing. El [plan general](../src/lib/marketing/plan.ts#L55) construyó dos conceptos para productos con enlaces propios y un único destino general con `productoNegocio=null`.

**Por inspección** · [Mis videos](../src/app/api/proyectos/route.ts#L45) infiere el negocio de la plantilla. [El reporte](../src/lib/marketing/reporte.ts#L168) emplea relaciones de campaña, proyecto y cuentas actuales. Una identidad visual compartida, una plantilla distinta y una cuenta reutilizada pueden volver ambigua la atribución histórica. El ensayo de dos canales mostró una consecuencia concreta de tener decisiones separadas.

**Cierre** · Guardar negocio y producto explícitos, admitir proyectos personales y preguntar solo en migraciones ambiguas. Resolver web propia, enlace de producto y destino de campaña con una regla compartida. Conservar los enlaces históricos de cada publicación. Cambiar el estilo de A, intercambiar cuentas y publicar una web de B no debe alterar la marca, los enlaces ni los resultados históricos de A.

#### M04. Los fallos sin hora registrada pueden desaparecer del informe

**Reproducido** en `reporte`. Se puso una publicación vinculada en estado fallido, sin hora programada ni hora de publicación. El informe de enero mostró cero fallos y cero pendientes entre once fechas de ese mes. La duodécima fecha de las cuatro semanas fue en febrero. Este caso comparte las entradas de A05. [El reporte](../src/lib/marketing/reporte.ts#L169) filtra por fecha real o programada y [cuenta pendientes](../src/lib/marketing/reporte.ts#L106) solo entre entradas sin marca de hecho ni vínculo. [La agenda](../src/lib/anuncios/agenda.ts#L218) tiene su propio filtro.

**Cierre** · Guardar hora prevista, inicio de intento, resultado y zona horaria. Recuperar fallos por fecha prevista o de intento. Mostrar «sin fecha» cuando sea necesario y mantener diferenciados borrador, programada, enviada, procesando, publicada, fallida, cancelada y confirmada manualmente. El calendario, el panel del cliente y el reporte deben poder explicarse con la misma lista de entregas, sin duplicar vistas o conversiones.

### P2 · Consistencia de operación y mantenimiento

| ID | Evidencia | Acción y verificación |
|---|---|---|
| O01 | [Sistema](../src/servicios/doctor.ts#L104) marca dos contenedores detenidos como problema esencial en desarrollo. [MPT](../src/lib/mpt.ts#L59) intenta encenderlos a demanda. [La gestión de memoria](../src/lib/liberar-mpt.ts#L27) contempla detenerlos | Diferenciar apagado intencional, ausente y averiado. Con otro trabajo usando la GPU debe informar «ocupado» y evitar una reparación que compita por memoria |
| O02 | [Biblioteca](../src/servicios/biblioteca.ts#L50) agrega nueve fuentes con tolerancia a fallos. Lee hasta 500 proyectos y los últimos 1 000 medios. Un medio de tipo video se clasifica como imágenes. [El antiguo índice de assets](../src/lib/almacen.ts#L141) está desactivado por identidades que colisionan | Paginar, filtrar por marca, clase y proyecto, mostrar fuentes incompletas, guardar procedencia y usos. Encontrar el primer archivo con 501 proyectos y 1 001 medios. Evitar reactivar la clave global sin corregirla |
| O03 | El [editor](../src/components/editor-proyecto.tsx#L934) muestra «Listo para publicar» y una advertencia de revisión anterior en la misma página. Se observaron ambos mensajes en v4 | Un solo resumen de estado por versión. Mostrar «La v1 pasó la revisión, falta generar la v4» y llevar a la acción adecuada. Probar versión nueva y restauración idéntica |
| O04 | [Whisper](../tests/whisper.test.ts#L101) condiciona una prueba al archivo de voz de un proyecto personal. [VectorCraft](../tests/vectorcraft.test.ts#L49) invoca la CLI al recoger pruebas aunque el grupo se vaya a omitir | Usar datos sintéticos, elevar el control de pruebas reales al inicio de la preparación y crear archivos dentro de la prueba. La suite normal debe pasar en un usuario vacío sin esa CLI ni proyectos personales |
| O05 | [El flujo de escritorio](../.github/workflows/escritorio.yml#L44) verifica tipos y subconjuntos de pruebas. [El paquete de calidad](../.github/workflows/shortform-qc.yml) tiene su propio flujo. No encontré en esos flujos una comprobación completa de cada cambio de la aplicación | Automatizar tipos, lint, suite normal, pruebas de contratos de esta auditoría y compilaciones. Revisar trazado y tamaño del paquete. Probar de forma periódica escenarios pesados en equipo autorizado |
| O06 | La documentación tiene cortes históricos distintos. [README](../README.md#L199) conserva un pendiente de Wan, [la guía de escritorio](ESCRITORIO.md#L131) advierte sobre columnas nuevas y [el arranque](../src/lib/db.ts#L56) ya contempla adiciones concretas | Publicar una matriz por versión y sistema. Distinguir función disponible, dependencias y prueba real superada. Verificar cada cambio de base sobre una copia de la versión anterior |
| O07 | ShadyAI concentra lógica de presentación y de servidor. El análisis estático identificó complejidad 63 en `VistaPr`, 40 en `VistaGithub` y 1 602 líneas en el servidor | Extraer decisiones de estado y efectos de las vistas. Probar servicio ausente, reconexión, selección de repositorio, cancelación y confirmación de acciones externas en un repositorio ficticio. Mantener separadas las tareas de desarrollo y las creativas |

<a id="cobertura"></a>
## Cobertura por área y recorrido pendiente

La siguiente tabla separa la capacidad encontrada del ensayo que falta para darla por estable. Cuando solo se abrió una pantalla o se leyó el código, se indica. Las pruebas de aceptación propuestas son trabajo futuro.

| Recorrido | Base comprobada | Evidencia necesaria para cerrarlo |
|---|---|---|
| Primer uso, negocio y ayuda | Se abrió la portada con base nueva y se llegó al formulario de video en un clic. Existe perfil, identidad y configuración por negocio | Una persona nueva completa una pieza sin conocer los motores. Los datos de la marca aparecen en voz, portada, web y cierre. Se puede seguir con un ejemplo sin instalar todos los complementos |
| Ideas, tablero, guion y memoria | Hay tareas de análisis, guiones, propuestas y [contexto por negocio](../src/lib/memoria-disco.ts#L81). M03 demuestra una inconsistencia | Elegir tres referencias, aceptar y rechazar sugerencias, corregir una afirmación y volver a generar. Comprobar que la corrección se usa solo donde corresponde y que ninguna marca hereda datos privados de otra |
| Nuevo video, fábrica y lotes | Se abrió el flujo y se verificó el registro de ejecutores. El diagnóstico no encontró dos contenedores activos | Completar F1 con interrupción, error de una pieza y continuación de las demás. Mostrar tiempo, disco y herramientas necesarias antes de empezar |
| Edición, vista previa y versiones | HTTP de edición y restauración, versión horizontal, avisos y render CPU comprobados. D01 y A07 abiertos | Corregir una frase, voz y formato. Comparar vista previa, texto, audio, subtítulos, duración y exportación. Conservar las entregas anteriores |
| Voz, música, clips y localización | Existen herramientas de voz, transcripción, selección de clips y traducción. La prueba CPU usó una señal sintética | Probar habla real autorizada, silencios, ruido y acentos. Validar que no se cortan palabras, que los subtítulos siguen el audio tras recortar y que una traducción mantiene nombres, precios e intención. Revisar voz y derechos de los recursos elegidos |
| Imagen, fondos, ángulos, miniaturas y avatares | Se abrieron las pantallas. [Avatares](../src/lib/avatares.ts#L369) exige confirmación para la foto aportada | Recorrer foto propia → variante → aprobación → inclusión en video → reutilización. Conservar origen, autorización, recorte y previsualización. Probar retirada y sustitución en futuras piezas |
| Escenas, objetos y espacios 3D, juegos | Hay herramientas, formatos y destinos separados. Se abrieron las rutas principales y se detectó Blender | Importar modelo con texturas, optimizar, exportar y reabrir. Montar escena en video y web. En juegos, comprobar entrada, guardado, captura, exportación, reapertura y funcionamiento en el navegador prometido |
| Apps Craft, edición externa, workflows y programas | Catálogo y páginas disponibles. Avnac ausente en el entorno aislado. [El proyecto documenta pérdidas de intercambio](../src/lib/que-no-llega.ts#L5) | Para cada app ofrecida como estable, comprobar instalación, apertura, envío, edición, retorno versionado, cancelación y recuperación. Advertir antes de exportar si se perderán subtítulos con estilo, rótulos o efectos |
| Calidad, portada, entrega y lanzamientos | El video CPU pasó 13 reglas. [La importación de Brag](../src/servicios/brag-proyecto.ts#L73) registra un render como `renderizado` | Exigir revisión de la pieza resultante antes de aprobar. Medir voz, contraste sobre fondos difíciles, encuadre de caras, zonas de interfaz, ortografía, precio y llamada a la acción. Inspeccionar el resultado en un teléfono |
| Biblioteca y almacenamiento | Nueve fuentes y límites identificados en O02 | Buscar por negocio, producto y uso, mostrar archivo ausente y dónde se usa, reenlazar y detectar duplicados por contenido. Evitar que limpiar medios rompa un proyecto o su restauración |
| Campañas, variantes, calendario y cliente | Creación mensual real por API. Sondas de autorización y resultados. Existen exportación para cliente y [resumen para consola](../src/servicios/consola-dimerso/resumen-base.ts#L10) | Demostrar que comentarios, versión revisada, aceptación del cliente, autorización del operador y entrega son pasos distinguibles. Un cambio de precio debe invalidar la revisión afectada. Reconciliar el panel con la cola y el proveedor |
| Cuentas y redes | [Configuración y adaptadores](PUBLICAR.md) para YouTube, TikTok, Instagram y Facebook. Los ensayos terminaron en SQLite | Probar cada destino autorizado con cuenta de prueba y privacidad controlada. Verificar conexión, caducidad, revocación, borrador local, subida interrumpida, reintento y recepción del identificador real. Comprobar el estado que ve el cliente |
| Resultados y aprendizaje | Hay cifras desde redes o manuales, UTM, [metas mensuales](../src/lib/marketing/reporte.ts#L197) y [selección por producto y vistas diarias](../src/lib/estadisticas/aprendizaje.ts#L51) | Distinguir sin dato y cero. Trazar un pedido, reserva o venta hasta la campaña y descontar duplicados. Distinguir alcance de conversión e impedir que una publicación duplicada sesgue las siguientes propuestas |
| Webs y dominio de la marca | Creación, ZIP y fallo inducido de D05 probados. Ruta de publicación inspeccionada | Probar previsualización, móvil, enlaces, contacto, metadatos, publicación autorizada, URL de retorno y reversión. Si se elimina la web, resolver campañas que apuntan a ella y distinguir borrado local de retirada pública |
| Invitaciones y confirmaciones | Formulario abierto y caso de pérdida de audio reproducido | Probar fecha y zona, mapa, foto, audio, QR, invitado repetido, cambio de asistencia, recuento, exportación y cierre del evento. Recuperar la versión anterior si falla la edición |
| Asistente creativo y ShadyAI | Catálogo de acciones y selección de publicación examinados. El servicio ShadyAI permaneció aislado | Repetir una misma tarea por pantalla y chat y comparar datos y permisos. Mostrar destino y consecuencias antes de modificar repositorios o publicar. Probar cancelación, caída y recuperación sin repetir acciones |
| Cola, almacenamiento y sistema | [Arrendamiento de trabajos](../src/lib/cola.ts#L134), [recuperación](../src/lib/cola.ts#L370), [pasos reutilizables](../src/lib/pasos.ts) y ejecución CPU | Cortar el proceso antes y después de cada efecto externo. Cero dobles entregas. Una tarea de GPU interrumpida exige intervención humana. Probar falta de espacio, rutas inaccesibles y ausencia de servicios |
| Escritorio, web y soporte | Compilaciones local y estática, prueba sin servidor web, tipos y pruebas del repositorio | Ensayar Windows, macOS y Linux en los formatos admitidos. Primera instalación, permisos, rutas con espacios y tildes, equipo sin NVIDIA, actualización, reversión, vinculación web, envío grande y reconexión. Verificar que el informe de soporte excluye secretos y archivos personales |

### Facilidad de uso comprobada

El [plan de renovación](PLAN-RENOVACION.md#L6) propone como máximo siete acciones visibles y tres clics desde la portada hasta «Crear». En [19 vistas con una base nueva](auditoria-2026-12/primer-uso.csv), **9 superaron siete acciones**. En 1440 × 1000 se contaron botones, enlaces, controles con rol de botón y cabeceras desplegables cuyo centro estaba visible en el contenido principal. Se excluyeron barra global y navegación lateral. Los campos se contabilizaron aparte. La medición incluye opciones de catálogos y controles que pueden estar desactivados. La medición indica la densidad de opciones. Queda pendiente evaluar su efecto con usuarios.

| Vista | Acciones visibles | Interpretación |
|---|---:|---|
| Inicio | 15 | Conviene priorizar continuar el último trabajo, crear y revisar lo pendiente. Mantener accesibles todas las herramientas con búsqueda |
| Nuevo video | 6 | Se llegó desde Inicio en un clic y «Crear el video» estaba visible con el campo de tema. No se pulsó para generar en GPU |
| Audio | 15 | Mostrar los estilos después de elegir tarea, con una recomendación inicial |
| Biblioteca | 12 | Agrupar filtros manteniendo búsqueda y categorías accesibles por teclado |
| Apps | 51 | Separar instaladas, compatibles y disponibles. Priorizar lo que resuelve la tarea actual |

En ocho rutas de escritorio revisé también el árbol de accesibilidad de Chrome. La búsqueda de botones, enlaces y controles comunes sin nombre accesible no devolvió coincidencias en el estado inicial. Faltan teclado completo, orden y retorno del foco en diálogos, lector de pantalla, zoom, contraste, mensajes de error, reducción de movimiento, español e inglés y pruebas en dispositivos físicos. La captura de 390 px no equivale a soporte móvil de la conexión web. [La guía web](WEB.md#L63) delimita los navegadores previstos.

### Qué falta para cerrar el ciclo comercial

La [auditoría de marketing de diciembre](AUDITORIA-EQUIPO-MARKETING.md#L11) registra M1–M5 y parte de M6. Esta revisión encontró funciones para producir y resumir campañas. Para poder decir qué vendió cada anuncio, hace falta conservar una referencia estable desde el producto y el enlace hasta el resultado. En este árbol encontré referencias a `results/v1` y `requests/v1` como contratos previstos. No comprobé su funcionamiento entre repositorios.

1. Para el equipo interno, permitir conciliación manual trazable de productos, metas y conversiones mientras se valida el intercambio. Mostrar origen, periodo y fecha de última actualización.
2. Para automatizar resultados, acordar con cada producto qué devuelve, qué identifica un evento único y cómo se corrige una devolución o cancelación. Probar con un evento duplicado, uno tardío y uno de otra marca.
3. Para atender solicitudes de terceros, acordar recepción, alcance, responsable, revisiones incluidas, aprobación de versión, entrega, soporte y cierre. Registrar qué ve el cliente y cómo se revoca su acceso. Requiere coordinación con Farol o la consola si forman parte de la oferta.
4. Dejar como decisiones separadas la venta del servicio, el cobro, la pauta pagada y nuevas redes. El estudio local puede cumplir su propósito sin exigirlas. No incluyo captación automatizada de clientes, envío de correos ni nuevas API de pago como requisitos.

<a id="plan"></a>
## Plan de cierre por dependencias

El [registro de trabajo](auditoria-2026-12/pendientes.csv) reúne **23 hallazgos agrupados en 7 P0, 9 P1 y 7 P2**. Un hallazgo puede agrupar varias observaciones del mismo problema. La matriz de recorridos añade comprobaciones de aceptación. Sus filas no son errores adicionales.

### Medidas para el uso actual

- **Publicación** · Mantener pausado el piloto de negocios con actividad sensible. Revisar autorizaciones pendientes, borradores y trabajos ya encolados por separado. No borrar la marca para pausar. Verificar en el editor el archivo, la cuenta, los textos y la privacidad antes de cada envío manual. Una pausa no demuestra que se haya cancelado algo ya enviado al proveedor.
- **Trabajo en curso** · Evitar dos escritores simultáneos sobre una campaña o proyecto. Antes de volver a renderizar una entrega aprobada, conservar una copia independiente del MP4, los subtítulos, el informe y los recursos relevantes.
- **Datos** · Comprobar que existe copia de medios y configuraciones además de SQLite. Probar la recuperación en una ubicación separada. Conservar los originales hasta verificar el resultado.
- **Comunicación con clientes** · Comparar fechas con publicaciones efectivas e identificadores externos antes de entregar cifras. Marcar como desconocidos los fallos sin fecha y las conversiones sin evidencia.

### Cambios propuestos

| Orden | Responsable sugerido | Trabajo | Resultado demostrable |
|---|---|---|---|
| 1 | Pruebas y operaciones | Convertir las sondas en regresiones independientes. Crear una copia de prueba restaurable y un adaptador social simulado. Iniciar D03 y O04 | Reproducir el fallo actual y su futuro arreglo sin datos reales. Recuperar una base y sus archivos antes de cambiar el almacenamiento |
| 2 | Motor y almacenamiento | D01, D02, D04, D05 y A07. Revisiones esperadas, entregas inmutables y recuperación ante fallos de disco | Dos ediciones compatibles sobreviven. Cada entrega anterior abre con su huella. Un guardado rechazado conserva el estado anterior |
| 3 | Negocios, redes y asistente | M03, A01–A04 y A06. Una autorización común para los tres caminos de publicación | Cuenta, marca, archivo, uso y visibilidad idénticos de la confirmación al envío. Revocar, pausar o eliminar no crea una salida nueva |
| 4 | Campañas y resultados | A05, M01, M02 y M04. Tipos de tarea, identidad por fecha y resultados conciliables | Los planes muestran el alcance real. Cada fecha tiene un único desenlace explicable y los tres paneles coinciden |
| 5 | Producto, diseño y plataforma | O01–O03, O05–O07. Simplificar primer uso, registrar capacidades disponibles y ampliar automatización de pruebas | Recorridos guiados con fallos recuperables, sin dependencia de datos privados. Cambios comprobados en las compilaciones local y web |
| 6 | Operación del estudio y responsables de cada integración | Ensayos de GPU, proveedores, instalación, actualización, vinculación y recuperación. Aceptación creativa humana | Una ficha por plataforma y capacidad con versión, equipo, fecha, evidencia, resultado, limitaciones conocidas y responsable |

Es posible trabajar a la vez en pruebas de recuperación y en el bloqueo de selecciones ambiguas. La sustitución de la regla de duplicados debe esperar a contar con una identidad estable por entrega y pruebas de reintento. Quitar la restricción actual sin reemplazarla podría duplicar envíos.

### Cómo conectar las piezas sin reescribir la plataforma

| Dato | Quién lo mantiene | Regla compartida |
|---|---|---|
| Negocio, producto, identidad y cuenta | Negocios y Marketing | Usar identificadores estables. La plantilla define apariencia. Una campaña personal queda marcada como tal |
| Proyecto y contenido | Almacén de proyectos | Secuencia de versiones, historial recuperable y conciliación entre JSON y SQLite. Una operación incompatible devuelve conflicto |
| Archivo entregable | Motor de render o compilador web | Una revisión identificable conserva archivos, huellas, medios y control de calidad. Los enlaces apuntan a esa revisión |
| Intención de publicar | Servicio compartido por editor, piloto y asistente | Se registra la revisión aprobada y su contexto. Cambio material, pausa o revocación se comprueban antes de despachar |
| Fecha e intento | Calendario, cola y adaptador de red | Reintentos de la misma fecha apuntan a la misma operación. Una segunda publicación requiere otra fecha válida y la política de repetición correspondiente |
| Resultado | Adaptador y conciliación | Un identificador externo confirmado registra un resultado. «Procesando», registro manual y fallo son estados distintos. Conservar hora, atribución y origen de las cifras |
| Seguimiento | Reportes y memoria | Las recomendaciones explican de qué producto, periodo y muestra provienen. Distinguir cifras observadas, ingresadas a mano y estimaciones |

**Migración recomendada** · Añadir referencias opcionales y conservar los datos existentes. Rellenar solo relaciones inequívocas. Marcar las demás como «por revisar» sin enviarlas. Comparar en paralelo los resultados antiguos y nuevos en una copia, verificar restauración y ejecutar una transición controlada. No reinterpretar publicaciones históricas como autorizaciones nuevas. Si el archivo anterior ya fue sustituido, marcarlo como no disponible hasta recuperarlo de una copia válida.

<a id="salida"></a>
## Criterios de salida

Los primeros cuatro objetivos proceden de [PRODUCTO, fases F1–F4](PRODUCTO.md#L180). Los siguientes son criterios de aceptación propuestos a partir de los hallazgos. F5 queda condicionado a las capacidades que se decida ofrecer, incluida la entrega en 4K. Las funciones opcionales que ya se anuncien como estables deben pasar su propio ensayo.

| Prueba | Cuándo se considera resuelta | Estado al corte |
|---|---|---|
| F1 · Fábrica | Desde la interfaz, diez temas, interrupción a mitad, reanudación controlada, diez entregas con QC favorable y cero duplicados | Pendiente de GPU y reinicio controlado |
| F2 · Pieza premium | 60 segundos con al menos cuatro planos Wan, guion y storyboard revisados, aprobación humana y regeneración de un plano independiente | Pendiente de generación autorizada |
| F3 · Reedición | Adaptar la pieza F2 a otro formato en menos de diez minutos. Conservar el montaje anterior y validar voz y subtítulos | Parcial. Se probaron edición, versiones y render CPU en muestra pequeña |
| F4 · Lanzamiento | Video de producto real con revisión técnica y visual, marca y llamada a la acción correctas en las entregas anunciadas | Pendiente de validación completa |
| Dos marcas y dos cuentas de la misma red | Elegir A y después B, alternar entre chat, editor y piloto, cambiar versión y revocar. Cero selecciones ambiguas o envíos indebidos | Bloqueado por A01–A04 y M03 |
| Mes completo | Un producto, una red y doce fechas, después dos productos y varias redes. Reintentar, cancelar, cruzar fin de mes y conciliar cada estado y cada vista | Bloqueado por A05 y M01–M04 |
| Entregas comerciales | El mismo archivo y sus permisos producen la misma decisión en todos los accesos. Un control fallido no se salta | Bloqueado por A06 |
| Integridad y recuperación | Interrumpir escritura, cambiar plantilla, borrar y restaurar. Cero archivos perdidos o mezclados y cero referencias huérfanas en el conjunto de prueba | Bloqueado por A07 y D01–D05 |
| Red por red | Con credenciales de prueba autorizadas, ensayar privado o borrador disponible, reconexión, reintento y consulta de resultado. Nunca contar como pública una entrega pendiente | Sin comprobar contra proveedores |
| Distribución | Instalar sobre equipo limpio y sobre una versión anterior, abrir proyectos, actualizar, volver atrás, verificar vinculación y trabajo local con red ausente | Parcial. Compilación y caché verificadas |
| Autonomía de una persona nueva | Desde el inicio, completar una pieza, reconocer un fallo simulado, corregirlo, recuperar el archivo y explicar qué se autorizará | Pendiente de ensayo con personas |

**La primera meta de entrega es una campaña pequeña que se pueda repetir y explicar de principio a fin.** Con dos marcas y dos canales de prueba, debe ser posible mostrar el recorrido desde un producto hasta el archivo aprobado, la cuenta elegida, la confirmación de publicación y su métrica, y después recuperarlo en una instalación limpia. Ese recorrido permite decidir cuándo ampliar el piloto sin confundir generación de contenido, publicación efectiva y resultados de negocio.
