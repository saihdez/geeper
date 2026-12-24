# Plan de renovación de Geeper: una app que se entiende sola

> Encargo para otro agente (2026-12-09). Auditoría hecha sobre el código de `main` + `integracion/sesiones-2026-11-19`
> (commit `340f6c1`). Léelo entero una vez; luego trabaja por fases (§6). Reglas del repo: `CLAUDE.md`.

## 0. Objetivo y vara de medir

Que alguien que **no sabe de video ni de marketing** haga su primer resultado bueno **en 3 clics y escribiendo
lo mínimo**, y que nada de lo demás estorbe. Cada sección cumple:

| Vara | Meta |
|---|---|
| Datos obligatorios para empezar | **≤ 3** por pantalla, los primeros que aparecen; si falta uno, el botón dice cuál |
| Todo lo demás | Ya viene con un valor óptimo (del **perfil del negocio**) y vive en «Ajustes», plegado |
| Primer resultado | Desde la portada: ≤ 3 clics hasta pulsar «Crear» |
| Jerga | Cero nombres de herramientas o conceptos técnicos a la vista (§3 T7) |
| Opciones visibles a la vez | ≤ 7 acciones/botones en la vista inicial de cada sección |
| Vacío | Cada sección vacía muestra **una** acción principal y «Ver un ejemplo» |

Reglas que no cambian: US$0 al mes, sin dependencias nuevas, un trabajo de GPU a la vez por el candado, **no
se prueba con GPU** (se verifica con typecheck, lint, pruebas y capturas), tuteo, español, commits convencionales
en español, sin push, otra sesión puede editar a la vez (commitea sólo lo tuyo; `test -e` antes de crear).

## 1. Qué encontró la auditoría

Medido con el código (campos `input/select/textarea`, botones, líneas) y leyendo cada pantalla.

| Sección | Campos | Botones | Hallazgo principal |
|---|---|---|---|
| Mis videos (`lista-proyectos`) | 0 | 2 | Bien de simple. Falta decir «lo siguiente» y dar acceso directo a crear según el negocio |
| Nuevo video (`form-nuevo`, `form-demo`, `nuevo`) | 11 + 8 | 4 | **Defecto:** el estilo por defecto es `gta-vi-shorts` (canal personal del dueño) para todo el mundo. Además pide a la vez forma, estilo del canal, avatar, «qué tan real» (4 tarjetas con minutos), código MPT, tabla, rehacer voz y una casilla de «ya guardé» de la GPU |
| Clips (758 líneas) | 16 | 23 | Flujo de 5 pasos bueno, pero pide idioma, largo mín/máx, permisos y nombres difíciles antes de ver un resultado. «Ver detalle técnico» a la vista |
| Avatares (540) | 5 | 31 | Estilo, fondo, luz y look, voz, retoque: 31 acciones. Un negocio sólo necesita «sube una foto o descríbete → elige una voz» |
| Workflows (667) | 3 | 19 | Nombre y concepto de «workflows/recetas/ComfyUI» no significan nada para un novato |
| Escenas 3D (894) | 11 | 30 | Lo más cargado. Incluye una sección bloqueada de pago («🔒 Objetos 3D … bloqueado») que sólo mete ruido |
| Trabajos | 0 | 6 | Útil pero es una cola técnica; el usuario sólo necesita «qué se está haciendo y cuánto falta» |
| Anuncios | 87 | 5 + 7 pestañas | Siete pestañas: Tu negocio, Antes de lanzar, Ideas, Calendario, Revisión, Comparar, Lanzar. Mucho para quien nunca hizo un anuncio |
| Invitaciones | 32 | 10 | **El modelo a copiar:** «Más detalles (opcional: todo tiene un valor listo)». Pide sólo nombres, fecha, hora, lugar, WhatsApp |
| Juegos | 1 | 3 | Simple, pero poco claro para qué sirve a un negocio |
| Estilos del canal (`editor-plantilla` 537) | 2–N | 11 | Es de lo más importante y está escondido con un nombre que no dice nada |
| Media / Programas | 2 | 8 | Nombres de herramientas (Craft, CLI-Anything) en vez de lo que hacen. Pantallas de «avanzado» mezcladas con las de uso diario |
| Cómo les fue | 1 | 4 | Bien, pero no dice qué hacer con las cifras |
| Cuentas (`cuentas` 307 + `apps-redes`) | 3 | 11 | Lo primero que ve es **VPN** y las «Apps de las redes» (claves, secretos). Debería ser «Conectar Instagram/TikTok/YouTube/Facebook» con un botón por red |
| Sistema | 0 | 1 | Diagnóstico con rutas y comandos (`font-mono`). Debe decir «todo bien» o «falta X: pulsa aquí» |
| Editor de proyecto (`editor-proyecto` 919 + `edicion-avanzada` 764 + 20 `panel-*`) | — | muchas | 4 pasos correctos, pero el paso 3 apila estilo, música, efectos, avanzado, avatar, presentador; y por escena 6 paneles (imagen, animar, cámara 3D, avatar, escena 3D, rehacer) |
| Barra lateral (`destinos.ts`) | — | 17 | **17 destinos planos** con el mismo peso (capturas: 16 + ShadyAI) |
| Jerga en la interfaz | — | — | ~91 menciones de MPT, ComfyUI, Wan, Blender, workflow, QC, NVENC, OAuth, CLI… en `src/components` |
| Perfil del negocio | — | — | **No existe.** El nombre, el enlace, el tipo de negocio, la voz y los colores se piden de nuevo en cada sección |

**Causa raíz:** cada sección se diseñó sola. No hay un lugar que sepa quién eres y rellene el resto. Todo lo
demás (menú largo, jerga, formularios largos) es consecuencia.

## 2. Idea central: «Tu negocio» una vez, y todo se rellena

Un perfil guardado una vez (4 preguntas) + un **preset por tipo de negocio** que decide los valores por defecto
de todas las secciones. Cambiar de preset cambia los valores, no obliga a nada.

### 2.1 Primer arranque (pantalla única, 4 preguntas, ≤ 1 minuto)

1. **¿Cómo se llama tu negocio?** (obligatorio)
2. **¿Qué tipo de negocio es?** (obligatorio; elige un preset, §2.3)
3. **¿Cuál es tu enlace o WhatsApp?** (obligatorio: es el «a dónde llevar a la gente» de todas las campañas, invitaciones y publicaciones)
4. **¿Dónde publicas?** (opcional: marca las redes; si no, el preset trae las recomendadas)

Opcionales, después y plegados: logo y colores (con «sácalos de mi página web»: ya existe `marca-web.ts`), voz,
ciudad e idioma (por defecto español de Costa Rica). Botón «Saltar por ahora»: se usa el preset «Mi negocio» genérico.

### 2.2 Dónde vive

- `src/lib/perfil.ts` (nuevo): esquema Zod `PerfilNegocio` `{ nombre, preset, enlace, redes[], logo?, colores?, voz?, idioma, ciudad?, creado }`.
  Un archivo `perfil.json` en la carpeta de datos (`~/geeper-data/`; en escritorio, Documentos/Geeper). **No** se toca
  `geeper.db`. En la web (`ES_WEB`) se guarda en el navegador.
- `src/lib/presets.ts` (nuevo): el catálogo de presets (§2.3) y `valoresPara(perfil, seccion)`: función pura que
  devuelve los valores por defecto de cada pantalla. Una prueba recorre **todas** las secciones × presets y exige
  que cada valor sea válido contra el esquema de su pantalla.
- `GET/PUT /api/perfil`; hook `usePerfil()` en `comun.tsx` que cada formulario usa para su estado inicial.
- El perfil **sólo precarga**: cada pantalla sigue mostrando y dejando cambiar lo precargado («Usando: Salón de
  belleza · cambiar»).

### 2.3 Presets (lo que decide cada uno)

Cada preset trae: **estilo de canal** (colores, tipografía, CTA, tarjeta final), **voz**, **música** (ánimo), **forma**
(9:16 por defecto), **estilo de generación**, **plataformas y calendario** (reutiliza `src/lib/paquetes/`),
**tono y 6 temas de arranque**, **tipo de invitación** y **hashtags**. Los textos nunca inventan cifras ni resultados.

| Preset | Plataformas | Calendario | Forma | Tono | Ejemplos de temas listos |
|---|---|---|---|---|---|
| Restaurante o cafetería | Reels, TikTok, Facebook | Constancia 8 s | 9:16 | cercano, apetitoso | «El plato del día», «Cómo se prepara…», «Horario y cómo reservar» |
| Salón, barbería, spa o estética | Reels, TikTok, Facebook Reels | Constancia 8 s | 9:16 | cuidado, cálido | «Antes y después», «Reserva sin llamar», «Conoce al equipo» |
| Tienda o comercio | Facebook feed, Reels, TikTok | Constancia 8 s | 9:16 / 1:1 | práctico | «Lo nuevo de la semana», «Cómo comprar y pagar», «Envíos» |
| Servicios profesionales / pyme | LinkedIn, Facebook, Reels | Lanzamiento 4 s | 16:9 / 9:16 | serio, claro | «Qué hacemos», «Un caso real», «Cómo pedir una cotización» |
| Software o tecnología (Farol, Booka, Delfín) | LinkedIn, Reels, Facebook | Lanzamiento 4 s | 9:16 | directo | los de `paquetes/catalogo.ts` |
| Creador de contenido | Shorts, TikTok, Reels | Constancia 8 s | 9:16 | personal | «Hot take», «Lo aprendí así», «Mis 3 consejos» |
| Eventos (bodas, XV, fiestas) | WhatsApp, Reels, Stories | Prueba rápida 2 s | 9:16 | emotivo | invitaciones primero |
| Mi negocio (genérico) | Reels, TikTok | Constancia 8 s | 9:16 | neutro | los del estilo «Dimerso» |

Los de producto de Dimerso (Farol, Booka, Delfín) y los tipos de cliente de `paquetes/clientes.ts` se vuelven
**presets de verdad** (hoy sólo viven en Anuncios).

## 3. Cambios transversales (hacer primero)

| # | Cambio | Dónde | Hecho cuando |
|---|---|---|---|
| T1 | **Perfil + presets** (§2) y pantalla de primer arranque. La portada lo pide si no existe | `lib/perfil.ts`, `lib/presets.ts`, `app/api/perfil`, `components/primer-arranque.tsx` | Una instalación nueva llega a «Crear» sin abrir otra pantalla; prueba de presets × secciones en verde |
| T2 | **Quitar defaults personales.** `form-nuevo.tsx` y `clips.tsx` usan `"gta-vi-shorts"`; pasa a ser el estilo del perfil. `GTA VI Shorts` queda como ejemplo opcional, no como valor de nadie | `form-nuevo.tsx`, `clips.tsx`, `lib/plantillas.ts` | `grep -rn "gta-vi-shorts" src/components` sin resultados |
| T3 | **Menú en 5 grupos** (abajo, §3.1) y «Modo avanzado» que muestra lo técnico | `lib/destinos.ts`, `barra.tsx` | ≤ 7 destinos visibles por defecto |
| T4 | **Un patrón único por pantalla:** `Lo obligatorio` (arriba, ≤ 3) → `Crear` → `Ajustes (ya vienen listos)` plegado. Se extrae un componente `<PantallaGuiada>` con tarjeta «Falta: …» y botón deshabilitado que nombra lo que falta (copiar de `anuncios/plantillas-campana.tsx` y de `form-invitacion.tsx`) | `components/pantalla-guiada.tsx` y cada sección | Todas las secciones lo usan |
| T5 | **Modo simple y avanzado** (preferencia en el perfil). Simple por defecto. El avanzado reintroduce paneles y números | `lib/perfil.ts`, `editor-proyecto.tsx`, `escenas-3d.tsx`, `avatares.tsx` | Con «simple», el editor muestra sólo texto, voz, música, portada y publicar |
| T6 | **Una sola casilla de GPU.** «Ya guardé lo que tenía abierto» hoy se repite por trabajo (`useGuardeAntes`). Pasa a un aviso una vez por sesión, recordado (ya existe `leerGuarde/escribirGuarde`); mantiene la regla de la GPU | `comun.tsx` y formularios | Un solo aviso por sesión, sin romper el candado |
| T7 | **Cero jerga a la vista.** Lista de palabras prohibidas en `lib/glosario.ts` (MPT, MoneyPrinter, ComfyUI, Wan, Blender, workflow, QC, NVENC, OAuth, CLI, VPN en la vista simple, token, checkpoint, ruta de archivos). Prueba que recorre `src/components` y `src/app` y falla si aparecen fuera de «Modo avanzado» o de un `title`/`aria-label` técnico permitido | `tests/sin-jerga.test.ts` | Prueba en verde y las ~91 menciones resueltas o movidas |
| T8 | **Vacíos y primera vez:** cada sección sin datos muestra una acción principal + «Ver un ejemplo» (el patrón de Anuncios `verEjemplo`) | cada `components/*` | Captura de cada sección vacía |
| T9 | **Errores y avisos útiles:** cada error dice qué pasó y qué hacer, con un botón. Sin códigos ni rutas | `comun.tsx` (`Aviso`), `lib/conexion.ts` | Revisión manual con la lista de errores de `lib/textos.ts` |
| T10 | **«Lo siguiente»** en la portada: una sola tarjeta con la acción que más conviene (ya hay base: `panel-asistente`, `lib/asistente.ts`, `anuncios/siguiente.ts`) | `lista-proyectos.tsx` | La portada muestra 1 acción recomendada |

### 3.1 Menú propuesto (T3)

```
Inicio            (Mis videos + «Lo siguiente»)
Crear ▾           Nuevo video · Clips · Avatares · Invitaciones · Escenas 3D · Juegos
Publicar ▾        Anuncios (con Calendario) · Cuentas · Cómo les fue
Mi negocio ▾      Perfil y estilo (Estilos del canal) · Mis archivos (Media)
Avanzado (oculto hasta activar «Modo avanzado»)   Trabajos · Workflows · Programas · Sistema · ShadyAI
```

Renombrar para que se entienda sin explicar: *Workflows* → «Imágenes con IA», *Programas* → «Conectar otros programas»,
*Estilos del canal* → «Tu estilo», *Trabajos* → «En marcha», *Media* → «Mis archivos», *Cómo les fue* → «Resultados».
«Trabajos» sigue visible como un contador/insignia en la barra mientras haya algo corriendo.

## 4. Por sección: lo mínimo, lo precargado y lo que se quita

Formato: **Pide** (obligatorio, arriba) · **Viene listo** (perfil/preset, plegado) · **Quitar o fusionar**.

- **Inicio / Mis videos.** Pide: nada. Muestra la tarjeta «Lo siguiente» (T10) y el botón grande «Crear un video». Quitar: nada.
- **Nuevo video.** Pide: **el tema** (una línea; varias = varios videos). Viene listo: forma, estilo, voz, música y «qué tan real» del preset;
  avatar (si el perfil tiene uno, se usa). Plegado en «Ajustes»: forma, estilo del canal, avatar, calidad. **Quitar de la vista:** código
  MPT, «rehacer voz», tabla (queda como «Muchos videos a la vez» dentro de Ajustes). Las 4 tarjetas de «qué tan real» pasan a 3 palabras
  con el tiempo en minutos («Rápido · unos 10 min»), `3d` sólo en avanzado. «Desde una página web» y «Desde un video largo» pasan a
  una fila de 3 atajos arriba («Desde un tema · Desde mi página · Desde un video largo»). Invitaciones sale de aquí (ya está en Crear).
- **Clips.** Pide: **el video** (arrastrar o enlace). Viene listo: idioma del perfil, largo 15–60 s, estilo del perfil, permiso («Sí, es mío» recordado por canal).
  Quitar: «detalle técnico», largo mín/máx a Ajustes, «Videos que ya analizaste» a un enlace «Ver anteriores». Mantener los pasos 1–5 pero
  el 4 («nombres difíciles») y el 5 pasan a un único «Revisar antes de crear».
- **Avatares.** Pide: **una foto o una descripción** y **un nombre**. Viene listo: estilo, fondo, luz y voz (la del preset, con «escuchar»).
  Quitar: «luz y look» y «retoque» a Avanzado; ofrecer 3 avatares de ejemplo por preset para empezar sin foto.
- **Escenas 3D.** Pide: **qué quieres** (logo, título, producto) y **el texto**. Viene listo: plantilla, cámara, duración, colores del perfil.
  Quitar: la sección «🔒 Objetos 3D … (de pago, bloqueado)»; el resto a Avanzado. Una galería de 6 plantillas con un clic.
- **Imágenes con IA (Workflows).** Pide: **qué imagen quieres** (una frase). Viene listo: receta, tamaño según la forma del perfil.
  Quitar: el vocabulario «workflow/ComfyUI/receta»; la lista de recetas pasa a «Más tipos de imagen». Todo lo de pago, fuera de la vista.
- **En marcha (Trabajos).** Pide: nada. Una lista de «qué se hace y cuánto falta» en lenguaje humano; log y errores técnicos plegados. Insignia en el menú.
- **Anuncios.** Pide: lo de `plantillas-campana.tsx` (producto/negocio, enlace, lunes de inicio, confirmación). **Pasar de 7 pestañas a 4 pasos
  con barra de progreso:** ① *Tu negocio* (brief + «Antes de lanzar» fusionados: precio y números como sugerencias) ② *Ideas y videos* (Ideas + Calendario)
  ③ *Revisar* (Revisión) ④ *Lanzar y comparar* (Lanzar + Comparar). La pestaña actual sigue accesible en «Todo» (avanzado). Crear campaña
  desde plantilla se vuelve **la** entrada principal; «Nueva campaña» en blanco pasa a segundo plano. Perfil rellena marca, producto, audiencia y destino.
- **Invitaciones.** Pide: nombres, día, hora, lugar, WhatsApp (ya es así). Ya es el modelo; sólo añadir presets (boda, XV, cumpleaños, bautizo, evento de negocio) con textos y música.
- **Juegos.** Pide: **una frase** («un juego para…»). Reencuadrar como «Minijuego para tu negocio» con 3 plantillas (trivia, memoria, ruleta de premios) y el aviso de la GPU unificado (T6). Si no hay uso real, mover a Avanzado.
- **Tu estilo (Estilos del canal).** Pide: **nombre y color principal** (o «sácalo de mi página»). Viene listo: tipografía, CTA, tarjeta final, música, voz. Quitar: campos de bajo uso a «Más ajustes». Es el destino natural de «Mi negocio».
- **Mis archivos (Media).** Pide: nada. Renombrar las apps (Craft) por lo que hacen: «Editar una foto», «Hacer un PDF»… Detalle técnico y rutas, fuera.
- **Conectar otros programas (Programas).** A Avanzado: no es un flujo de negocio. Dejar un solo botón «Conectar» por programa.
- **Resultados.** Pide: nada. Cada cifra con una frase («Este video funcionó mejor: repite el mensaje») y un botón «Repetir lo que funcionó» (ya hay `Sugiéreme 3` con los mejores videos).
- **Cuentas.** Pide: **elegir la red y pulsar «Conectar»**. Quitar de arriba: VPN y «Apps de las redes» (claves y secretos) a «Ajustes de conexión» plegado; la VPN sólo aparece si detecta que hace falta.
- **Sistema.** Pide: nada. Un «Todo bien» o «Falta X» con un botón por problema; rutas y comandos plegados («Ver detalles»).
- **Editor del proyecto.** Mantener los 4 pasos. En modo simple: ① Mira ② Corrige texto ③ Voz, música y estilo (3 paneles) ④ Crea y publica. Los paneles por escena (imagen, animar, cámara 3D, avatar, escena 3D, rehacer) pasan a un menú «Más para esta escena». Efectos de sonido, avanzado, presentador, traducir y otro editor, a «Más herramientas».

## 5. Datos y contratos (para que no se rompa nada)

- Nada de lo precargado cambia `geeper.json` ni el esquema de los proyectos existentes: el perfil sólo da **valores iniciales** a formularios.
- Los esquemas nuevos llevan `.default()` para que lo guardado cargue igual (como `calendario` en Anuncios).
- El perfil **no** viaja a ningún servicio. El nombre del negocio ya viaja a la consola Dimerso como `marca` en las campañas; no cambiar eso.
- Migración: quien ya usa Geeper no ve el primer arranque como bloqueo; ve una tarjeta «Completa tu negocio» en la portada y puede descartarla.
- Tests: ver §7.

## 6. Orden de trabajo (fases con criterio de aceptación)

| Fase | Contenido | Aceptación |
|---|---|---|
| **F0 · Base** (1 agente) | `perfil.ts`, `presets.ts`, API, `usePerfil`, `PantallaGuiada`, prueba presets × secciones, prueba `sin-jerga` (en modo «avisar», aún no falla) | Typecheck, lint y pruebas en verde |
| **F1 · Entrada** | T1 primer arranque, T2 defaults, T3 menú en grupos + Modo avanzado, T10 «Lo siguiente» | Instalación nueva → primer video en ≤ 3 clics; capturas 1440 px y teléfono |
| **F2 · Crear** | Nuevo video, Clips, Invitaciones (presets) y Estilos (perfil) con `PantallaGuiada` | ≤ 3 obligatorios; «Ajustes» plegados; sin jerga |
| **F3 · Publicar** | Anuncios 7→4 pasos, Cuentas reordenada, Resultados con acciones | Campaña lista en ≤ 4 respuestas |
| **F4 · Lo pesado** | Avatares, Escenas 3D, Imágenes con IA, Editor en modo simple, Sistema, En marcha | Vista inicial ≤ 7 acciones; avanzado intacto |
| **F5 · Limpieza** | `sin-jerga` pasa de avisar a fallar; knip; capturas de todo; `docs/DECISIONES.md` | Todo en verde |

Las fases F2, F3 y F4 pueden ir en paralelo **después de F0 y F1** (tocan archivos distintos). Cada fase: commits propios y pequeños.

## 7. Pruebas y verificación (sin GPU)

- `tests/presets.test.ts`: cada preset × sección produce valores válidos contra el esquema; cada preset incluye plataformas y calendarios que existen.
- `tests/sin-jerga.test.ts`: palabras prohibidas (T7).
- `tests/pantalla-guiada.test.ts`: el botón se deshabilita con el mensaje «Falta: …» y se habilita al completar lo obligatorio.
- Por cada sección: capturas (`pnpm tsx scripts/ui/capturas.ts`) a 1440 px y teléfono antes y después; contar campos obligatorios visibles y acciones visibles contra la vara de §0.
- Accesibilidad: foco, `aria-*`, contraste, 390 px (`responsive-ui`, `frontend-a11y`).
- El dueño prueba al final lo que usa la tarjeta (generar un video, un avatar, una escena 3D).

## 8. Decisiones que el agente puede tomar solo (con lo recomendado) y las que no

**Puede tomar:** nombres del menú de §3.1, orden de los presets, textos de los presets (sin cifras inventadas), qué pasa a «Ajustes».

**Debe preguntar al dueño antes de:** quitar una función entera (p. ej. Juegos o Programas del menú), cambiar qué hace el candado de la GPU, tocar
el contrato con la consola Dimerso, definir colores o logos reales de Farol, Booka y Delfín, y cualquier cosa que implique un servicio de pago.

## 9. Riesgos

- **Perder funciones al esconderlas:** nada se borra; todo queda en Avanzado o «Ajustes» y se verifica con la lista de §4.
- **Presets que no encajan:** siempre se puede cambiar lo precargado; la prueba exige valores válidos, no que sean perfectos. Se afinan con «Resultados».
- **Choque con otra sesión:** `editor-proyecto.tsx`, `escenas-3d.tsx` y `clips.tsx` son grandes y los toca más de una sesión: parte en componentes antes de mover, y rebasa seguido.
- **Tamaño:** son ~18 000 líneas de componentes. No reescribir: reordenar, plegar y precargar.

## 10. Lo que ya está hecho y se reutiliza

`src/lib/paquetes/` (plataformas, calendarios, clientes, `recomendado()`), `anuncios/plantillas-campana.tsx` (el patrón «Lo obligatorio → Falta → Crear → Ya viene listo»),
`form-invitacion.tsx` («Más detalles: todo tiene un valor listo»), `marca-web.ts` (colores desde la página), `asistente.ts` y `panel-asistente` («Lo siguiente»),
`glosario.ts` y `textos.ts` (palabras en español), `leerGuarde/escribirGuarde` (aviso de la GPU recordado).
