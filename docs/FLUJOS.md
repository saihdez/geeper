# Conexiones de Geeper

Se regenera con `pnpm flujos:auditar`. El análisis es estático y no comprueba la ejecución de los servicios.

72 páginas, 317 rutas de API y 0 inconsistencias entre páginas, secciones y enlaces registrados.

## Páginas

La última columna cuenta archivos de código con la ruta literal fuera de la API y del registro central. Incluye referencias que podrían no ser enlaces. Las páginas contextuales necesitan datos o se abren desde otra pantalla.

| Ruta | Sección | Entrada | Referencias |
|---|---|---|---:|
| `/angulos` | Ángulos | Menú | 2 |
| `/anuncios/[id]` | Anuncios | Contextual | 9 |
| `/anuncios/calendario` | Anuncios | Acceso directo | 5 |
| `/anuncios/nueva` | Anuncios | Acceso directo | 2 |
| `/anuncios` | Anuncios | Menú | 7 |
| `/anuncios/plantillas` | Anuncios | Acceso directo | 3 |
| `/anuncios/semana` | Anuncios | Acceso directo | 3 |
| `/audio` | Música y voz | Menú | 8 |
| `/avatares` | Avatares | Menú | 8 |
| `/ayuda` | Ayuda | Menú | 1 |
| `/biblioteca/editar` | Biblioteca | Contextual | 1 |
| `/biblioteca` | Biblioteca | Menú | 6 |
| `/clips` | Clips | Menú | 8 |
| `/configuracion` | Configuración | Buscador o pestaña | 2 |
| `/cuentas` | Cuentas | Menú | 8 |
| `/diagnostico` | Diagnóstico | Menú | 2 |
| `/editar/foto` | Editar una foto | Menú | 1 |
| `/editar/portada` | Diseñar una portada | Menú | 1 |
| `/editar/textos` | Animar textos | Menú | 1 |
| `/editar/video` | Editar un video a mano | Menú | 2 |
| `/elementos` | Elementos | Menú | 1 |
| `/escenas-3d` | Escenas 3D | Menú | 7 |
| `/fondo` | Quitar o cambiar el fondo | Menú | 4 |
| `/foto-a-3d` | De foto a 3D | Buscador o pestaña | 6 |
| `/foto-a-video` | Tu foto en video | Menú | 2 |
| `/fotos-de-video` | Fotos de un video | Menú | 1 |
| `/grabar` | Grabar la pantalla | Menú | 2 |
| `/imagen` | Crear una imagen | Menú | 5 |
| `/invitaciones/[slug]/a-mano` | Invitaciones | Contextual | 2 |
| `/invitaciones/[slug]/editar` | Invitaciones | Contextual | 1 |
| `/invitaciones/[slug]` | Invitaciones | Contextual | 4 |
| `/invitaciones/nueva` | Invitaciones | Menú | 3 |
| `/invitaciones` | Invitaciones | Acceso directo | 6 |
| `/juegos/[id]` | Juegos | Contextual | 2 |
| `/juegos/consola/[id]` | Juegos | Contextual | 1 |
| `/juegos/consola` | Juegos | Acceso directo | 3 |
| `/juegos` | Juegos | Menú | 8 |
| `/juegos/pc` | Juegos | Acceso directo | 2 |
| `/lugar-3d` | Un lugar en 3D | Buscador o pestaña | 1 |
| `/media/[app]` | Apps | Contextual | 3 |
| `/media` | Apps | Menú | 13 |
| `/modelos-3d` | Modelos 3D | Menú | 5 |
| `/musica` | Música | Menú | 3 |
| `/negocios/marketing` | Mi negocio | Acceso directo | 5 |
| `/negocios` | Mi negocio | Menú | 12 |
| `/negocios/reporte` | Mi negocio | Acceso directo | 1 |
| `/nuevo` | Nuevo video | Menú | 19 |
| `/one-shot` | One-shot | Menú | 2 |
| `/opiniones` | Ayuda | Acceso directo | 1 |
| `/` | Inicio | Menú | 0 |
| `/plantillas` | Mi negocio | Redirección | 0 |
| `/programa-chat` | Apps | Contextual | 3 |
| `/programas` | Conectar otros programas | Buscador o pestaña | 2 |
| `/proyectos/[id]/filmcraft` | Biblioteca | Contextual | 3 |
| `/proyectos/[id]` | Biblioteca | Contextual | 32 |
| `/que-funciona` | Qué funciona | Menú | 1 |
| `/resultados` | Resultados | Menú | 3 |
| `/shady` | ShadyAI | Menú | 3 |
| `/sistema` | Sistema | Buscador o pestaña | 13 |
| `/sistema/web` | Sistema | Acceso directo | 3 |
| `/tablero` | Tablero de ideas | Menú | 3 |
| `/trabajos` | En marcha | Buscador o pestaña | 8 |
| `/tv` | Canales en vivo | Buscador o pestaña | 1 |
| `/tv/tele` | Canales en vivo | Contextual | 4 |
| `/varias-fotos` | Varias fotos | Menú | 2 |
| `/video-modelo` | Video de modelo | Menú | 2 |
| `/videos` | Biblioteca | Buscador o pestaña | 6 |
| `/webs/[id]/disenar` | Webs | Contextual | 2 |
| `/webs/[id]` | Webs | Contextual | 5 |
| `/webs/nueva` | Webs | Menú | 4 |
| `/webs` | Webs | Acceso directo | 7 |
| `/workflows` | Workflows | Menú | 5 |

## Workflows

Las recetas guardan sus resultados en `/imagen`, `/nuevo`, `/audio`, `/fondo`, `/modelos-3d`.

- `imagen` → `/imagen` o receta
- `cambiarFoto` → requiere receta
- `animarFoto` → requiere receta
- `accion` → `/nuevo?modo=accion` o receta
- `mejorarFoto` → requiere receta
- `quitarFondo` → `/fondo` o receta
- `mejorarVideo` → requiere receta
- `videoFluido` → requiere receta
- `musica` → `/audio` o receta
- `foto3d` → `/foto-a-3d` o receta

## Confirmaciones del navegador

45 archivos con llamadas a confirm(). Revisar la presentación en cada flujo antes de unificarla. Conservar la confirmación en las acciones destructivas.

- [abrir-filmcraft.tsx](../src/components/abrir-filmcraft.tsx) (1)
- [anuncios/campana.tsx](../src/components/anuncios/campana.tsx) (1)
- [anuncios/conceptos.tsx](../src/components/anuncios/conceptos.tsx) (3)
- [anuncios/revision.tsx](../src/components/anuncios/revision.tsx) (1)
- [apps-redes.tsx](../src/components/apps-redes.tsx) (1)
- [avatares.tsx](../src/components/avatares.tsx) (3)
- [biblioteca.tsx](../src/components/biblioteca.tsx) (1)
- [chat-asistente.tsx](../src/components/chat-asistente.tsx) (1)
- [consola.tsx](../src/components/consola.tsx) (1)
- [crear-audio.tsx](../src/components/crear-audio.tsx) (1)
- [cuentas-ia.tsx](../src/components/cuentas-ia.tsx) (1)
- [cuentas.tsx](../src/components/cuentas.tsx) (2)
- [datos-negocio.tsx](../src/components/datos-negocio.tsx) (1)
- [disenador-ia.tsx](../src/components/disenador-ia.tsx) (1)
- [disenador-web.tsx](../src/components/disenador-web.tsx) (2)
- [edicion-avanzada.tsx](../src/components/edicion-avanzada.tsx) (2)
- [editar-medio.tsx](../src/components/editar-medio.tsx) (1)
- [editor-plantilla.tsx](../src/components/editor-plantilla.tsx) (1)
- [editor-proyecto.tsx](../src/components/editor-proyecto.tsx) (7)
- [elementos.tsx](../src/components/elementos.tsx) (1)
- [eliminar-varios.tsx](../src/components/eliminar-varios.tsx) (1)
- [escenas-3d.tsx](../src/components/escenas-3d.tsx) (2)
- [instalar-wan2gp.tsx](../src/components/instalar-wan2gp.tsx) (1)
- [invitacion-a-mano.tsx](../src/components/invitacion-a-mano.tsx) (1)
- [invitacion-formularios.tsx](../src/components/invitacion-formularios.tsx) (3)
- [invitacion-imagenes.tsx](../src/components/invitacion-imagenes.tsx) (1)
- [invitaciones.tsx](../src/components/invitaciones.tsx) (1)
- [liberar-espacio.tsx](../src/components/liberar-espacio.tsx) (1)
- [lista-proyectos.tsx](../src/components/lista-proyectos.tsx) (1)
- [marketing-negocio.tsx](../src/components/marketing-negocio.tsx) (1)
- [marketing-piloto.tsx](../src/components/marketing-piloto.tsx) (1)
- [media-ajustes.tsx](../src/components/media-ajustes.tsx) (1)
- [media.tsx](../src/components/media.tsx) (1)
- [negocios.tsx](../src/components/negocios.tsx) (1)
- [paleta.tsx](../src/components/paleta.tsx) (1)
- [panel-musica.tsx](../src/components/panel-musica.tsx) (1)
- [panel-presentador.tsx](../src/components/panel-presentador.tsx) (1)
- [panel-publicar.tsx](../src/components/panel-publicar.tsx) (3)
- [plan-asistente.tsx](../src/components/plan-asistente.tsx) (2)
- [selector-negocio.tsx](../src/components/selector-negocio.tsx) (1)
- [tablero-ideas.tsx](../src/components/tablero-ideas.tsx) (1)
- [tus-voces.tsx](../src/components/tus-voces.tsx) (1)
- [ver-tv.tsx](../src/components/ver-tv.tsx) (1)
- [webs.tsx](../src/components/webs.tsx) (2)
- [workflows.tsx](../src/components/workflows.tsx) (3)

## Componentes por revisar

0 archivos de src/components sin cadena de importación desde las entradas de Next.js. Se incluyen importaciones de tipos. No se evalúan condiciones ni importaciones calculadas.


## API con conexión indirecta

Se comprueba que el archivo sigue conectado y conserva el fragmento que genera la dirección o selecciona la acción.

- `/api/cuentas/callback/[red]` → [Retorno de autorización de redes](../src/servicios/redes/config.ts)
- `/api/cuentas/callback/formularios` → [Retorno de Google](../src/servicios/invitaciones/google.ts)
- `/api/efectos-animados/[id]` → [Fondo animado en CSS](../src/components/panel-animados.tsx)
- `/api/fuentes/archivo/[slug]/[archivo]` → [Fuente servida desde CSS](../src/app/api/fuentes/css/route.ts)
- `/api/juegos/[id]/jugar/[[...ruta]]` → [Visor de juegos](../src/components/juego.tsx)
- `/api/medios-libres/[busqueda]/[id]` → [Miniatura y archivo de una foto o un sonido libre](../src/components/buscar-libre.tsx)
- `/api/musica/[id]/archivo` → [Canción que suena en «Música»](../src/components/reproductor.ts)
- `/api/musica/[id]/letra` → [Letra de una canción](../src/components/barra-musica.tsx)
- `/api/musica/[id]/portada` → [Portada de una canción](../src/components/musica-piezas.tsx)
- `/api/musica/[id]/usar` → [«Usar en mi video»](../src/components/musica.tsx)
- `/api/proyectos/[id]/ganchos` → [Sugerencia del panel asistente](../src/lib/recomendaciones.ts)
- `/api/shady/[...ruta]` → [Tareas de ShadyAI](../src/components/shady-tarea.tsx)
- `/api/shady/pc/[...ruta]` → [Tareas en la PC](../src/components/shady-tarea.tsx)
- `/api/shady/proyectos/[id]/archivos` → [Archivos del proyecto](../src/components/shady-proyectos.tsx)
- `/api/shady/proyectos/[id]/memoria` → [Memoria del proyecto](../src/components/shady-proyectos.tsx)
- `/api/sistema` → [Actualización del sistema](../src/components/sistema.tsx)
- `/api/webs/[id]/referencia/[nombre]` → [Captura de referencia](../src/components/partir-de-web.tsx)
- `/api/workflows/archivo/[nombre]` → [Archivo de una receta](../src/app/api/workflows/route.ts)

## API por verificar

0 rutas sin referencia literal ni evidencia indirecta registrada. Pueden recibir peticiones de programas externos, usar enlaces generados o depender de otras rutas. Verificar antes de retirar cualquier servicio.

