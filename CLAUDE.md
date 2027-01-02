# Geeper: guía corta para agentes

Estudio de video local de Dimerso: de la idea al video terminado y editable. Corre en esta PC (WSL +
RTX 5080) y como app de escritorio (Windows y macOS). Responde en español, con tuteo en el código y en la
interfaz («crea», «puedes», nunca «creá»). Los textos de pantalla son para alguien que no sabe de
video: palabras simples, un paso a la vez, sin rutas ni nombres técnicos a la vista.

Este archivo es el índice. **No leas todos los documentos al empezar**: lee la sección que tu tarea
necesita (mapa más abajo).

## Reglas que no se rompen

- **US$0 al mes.** Ningún servicio de nube ni API paga. Si algo parece necesitarlo, propónlo con su
  costo mensual y no lo implementes. Sin dependencias nuevas salvo que la tarea lo pida.
- **Un trabajo de GPU a la vez**, siempre por `~/dev/video-tools/bin/gpu-lock`. Pide permiso antes de
  la primera generación con GPU de la sesión (Windows se reinicia sin aviso).
- **Nunca reintentes solo un trabajo de GPU** que corría durante un reinicio: queda «interrumpido» y lo
  relanza la persona desde la UI.
- **Contenedores de Farol:** no toques `supabase_*_farol` ni `farol-dev-redis`. Nunca
  `docker system prune`, `docker volume prune` ni `docker compose down -v`.
- **Sin `sudo`.** Si hace falta, dale al dueño el comando exacto.
- **Datos fuera del repo:** `~/geeper-data/` (base `geeper.db` y un directorio por proyecto). No borres
  ni modifiques nada ahí ni en las cachés de modelos. Para probar, usa otra carpeta (ver «Probar»).
- **Puerto 3300** es el de Geeper en uso; el 3000 es de Farol y de Remotion.
- **Secretos nunca en git** (`.env*`, claves de las redes, `redes.json`).
- **`geeper.json` es la fuente de verdad** de cada proyecto (esquema Zod en `src/lib/esquema.ts`).
  Hyperframes (0.10.79 fijado) es un destino de compilación, no el formato guardado.
- **Sesiones en paralelo:** otra sesión suele editar el repo a la vez. Antes de crear un archivo,
  comprueba que no exista; commitea sólo lo tuyo; no uses `git stash` sin etiqueta ni `git reset --hard`.
- Commits: Conventional Commits en español. Sin push hasta que el dueño pida publicar una versión.

## Trabajo en vivo y versiones (pedido del dueño, 2026-12-10)

El dueño usa «Geeper en vivo», que corre desde **esta carpeta**: lo que cambias se ve al guardar, con sus
datos reales. Por eso: edita aquí, en `integracion/sesiones-2026-11-19` (no en worktrees ni otra rama),
commitea sólo lo tuyo y **no hagas push, ni empaquetes ni instales** hasta que él pida publicar una versión.
Cambios de esquema: sólo sumar, y avísale. Detalle y pasos de publicación: `docs/EN-VIVO.md`.

## Comandos de calidad

```bash
pnpm typecheck          # tsc --noEmit
pnpm lint               # eslint .
pnpm test               # vitest run (las pruebas de trabajo real se saltan; ver abajo)
pnpm test:escritorio    # las que corren también en Windows y macOS (CI)
pnpm run doctor         # qué falta en el equipo y cómo arreglarlo (sólo lectura)
```

- Pruebas que hacen trabajo real (whisper, PhotoCraft, VectorCraft, paridad de subtítulos): sólo con
  `GEEPER_PRUEBAS_REALES=1 pnpm exec vitest run`. Córrelas antes de integrar si tocaste esas partes.
- Una prueba que toque la GPU usa un candado falso: `GPU_LOCK=/tmp/gpu-prueba-$$.lock`.
- Código muerto: `pnpm dlx knip` con el `knip.json` del repo (knip no es dependencia). Quita un
  `export` sobrante sólo cuando ya estés tocando ese archivo.

## Probar sin tocar los datos reales

```bash
export GEEPER_DATA=/tmp/geeper-prueba GEEPER_DB=/tmp/geeper-prueba/geeper.db
pnpm exec prisma db push && pnpm tsx prisma/seed.ts
pnpm exec next dev --port 3310 & GPU_LOCK=/tmp/gpu-falso.lock pnpm run worker
```

Para que la prueba no use la tarjeta, deja tomado ese candado: `flock -x /tmp/gpu-falso.lock sleep 86400 &`
(el render cae a CPU y lo que espera la GPU se queda en fila).

UI: `pnpm tsx scripts/ui/capturas.ts /tmp/capturas [proyectoId]` (1440 px y teléfono, sin errores).

## Cómo está hecho (mapa del código)

| Parte | Dónde |
|---|---|
| Web (Next.js 16, App Router) | `src/app/` (páginas y `api/`), `src/components/` |
| Lógica compartida | `src/lib/` (una pieza por archivo: `cola.ts`, `compilador.ts`, `render.ts`, `qc.ts`…). Es la base: no importa nada de fuera de `src/lib/` |
| Conexiones y lo que se apoya en ellas (IAs, redes, ShadyAI, ArtCraft, juegos, programas) | `src/servicios/` (usa `src/lib/`, nunca al revés; lo vigila `tests/capas.test.ts`) |
| Base (Prisma 7 sobre SQLite) | `prisma/schema.prisma`, `src/lib/db.ts`; cliente en `src/generated/` |
| Cola y worker | `src/lib/cola.ts` (lease, `input_hash`), `worker/index.ts`, `worker/ejecutores.ts` |
| Redes (publicar) | `src/servicios/redes/` |
| Python del estudio | `py/` (caras, alineación, reencuadre, voz) |
| App de escritorio | `escritorio/` (Electron), `scripts/escritorio/empaquetar.ts`, `.github/workflows/escritorio.yml` |
| Scripts de terminal | `scripts/` (`dev-up.ts`, `doctor.ts`, `ui/`, `novedades.ts`) |
| Pruebas | `tests/` (vitest), ayudas en `tests/ayudas/` |
| Skill de Claude | `.claude/skills/geeper/SKILL.md` (proponer cambios a `geeper.json`) |
| Skill de Blender | `.claude/skills/geeper-blender/SKILL.md` (reglas de Geeper + qué skill `blender-*` usar) |

`pnpm run dev:up` arranca web (:3300) y worker juntos; el worker no recarga código en caliente: tras
cambiar código, reinícialo (lo que corría queda «interrumpido»).

## Para esto, lee esto

| Si vas a… | Lee |
|---|---|
| Entender qué es Geeper, sus principios y la arquitectura | `docs/PRODUCTO.md` §1, §2 y §5 |
| Saber qué parte de Geeper (sección, herramienta del video, app de Media o programa) conviene para algo, o qué puede hacer el chat del asistente por la persona | `docs/PLATAFORMA.md` (sale de `src/lib/plataforma-mapa.ts` y `src/lib/manos.ts`: si sumas o cambias una sección, actualiza su entrada, dale una mano si se crea algo ahí, y corre `pnpm plataforma:mapa`) |
| Tocar calidad (sonoridad, color, subtítulos) | `docs/PRODUCTO.md` §7 y `docs/DECISIONES.md` §10–13 |
| Cambiar una decisión ya tomada (voz, música, NVENC, vista previa…) | `docs/DECISIONES.md`, la sección del tema |
| Trabajar en la cola, reinicios o reanudar | `docs/PRODUCTO.md` §8 y `docs/DECISIONES.md` §7, §12 y §20 |
| Clips de material largo | `docs/DECISIONES.md` §21–22 y §136 (yt-dlp se actualiza solo; los subtítulos del video puntúan los momentos) |
| Tocar «Tu grabación, editada sola» (tomas repetidas, pausas, frases en grande, ritmo) | `docs/DECISIONES.md` §146; `src/lib/director.ts` y `src/servicios/grabacion.ts`. Prueba real en procesador: `tests/grabacion-real.test.ts` |
| Tocar los efectos de sonido (los que se ponen solos, el buscador, sumar uno a la biblioteca) | `docs/DECISIONES.md` §147; `src/lib/audio-libre.ts`, `src/lib/sonidos-palabras.ts` y la lista `audio-libre/reales.tsv` |
| Cambiar cuántos sonidos se ponen solos, cuándo, a qué volumen o la nota del final | `docs/DECISIONES.md` §148; `src/lib/diseno-sonido.ts` (reglas) y `src/lib/sonidos-auto.ts` (cuáles). Para un video que no es de Geeper: skill `real-sound` y comando `sonorizar` |
| Elegir qué construir después | `docs/BRECHAS.md` §2–3 |
| Usar un modelo o revisar su licencia | `MODELOS.md` y `docs/PRODUCTO.md` §9 |
| Traer algo de otro repo (storytold, ComfyUI, Wan2GP…) | `docs/HEREDADO.md`, sólo la sección de ese repo; `docs/fuentes.json` |
| La app de escritorio o los instaladores | `docs/ESCRITORIO.md` |
| Geeper en la web (geeper.vercel.app en Vercel + el motor de la PC, sin internet) | `docs/WEB.md` |
| Publicar en redes | `docs/PUBLICAR.md` y `docs/TRAMITES.md` |
| Anuncios | `docs/ANUNCIOS.md` |
| Tocar «Qué pregunta la gente» (temas, búsquedas y dudas) o sumarle una fuente | `docs/DECISIONES.md` §144; `src/lib/conversacion.ts` y `src/servicios/conversacion.ts`. Para investigar una herramienta o empresa desde la terminal: `ultimos-30` |
| Tocar «Qué funciona» (qué destaca en otras cuentas y cómo llega a los guiones), o saberlo desde la terminal | `docs/DECISIONES.md` §143; `src/lib/referentes.ts` y `src/servicios/referentes.ts`. Comando `que-funciona` en cualquier repo |
| Conectar Geeper con otro sistema por API, o que un producto le dé contenido real (no inventar) | `docs/INTEGRACIONES.md` |
| Entender cómo se conecta una parte (quién importa a quién, ciclos, funciones demasiado complejas) o explicarlo con un diagrama | `archify-mapa --check` (resumen y qué cambió; el mapa completo se rehace cada noche en `~/.cache/archify-mapas/geeper/`) y la skill `archify` para diagramas o una página que lo explique (`.archify/`, ignorada). Ciclos conocidos: `burbuja` → `caras-zonas` → `linea`, `actualizar-app` ↔ `media-ajustes` |
| Tocar permisos, claves, subidas, webhooks, dependencias o una IA que lee texto ajeno | `revisar-seguridad --cambios` antes de cerrar y la skill `revision-seguridad`. La pantalla es ShadyAI → Seguridad (`src/servicios/shady/seguridad.ts`). `docs/DECISIONES.md` §117 |
| Comprobar que un cambio en el compilador o el render no altera el video, o ver cuánto código hay y cuánto creció | `nanolize product-compare antes.mp4 despues.mp4` (idénticos) o `product-measure` (diferencia que no se ve); `nano-tokens`. `docs/DECISIONES.md` §90. Los videos de Geeper no se hacen con la skill `nano-code2video` |
| Buscar código repetido, ver si tu cambio copió o enredó algo, o saber si las pruebas de un archivo avisan de un fallo | `calidad-codigo`, `calidad-codigo --cambios` y `calidad-codigo --pruebas <archivo>` (en una copia aislada). `docs/DECISIONES.md` §139 |
| Tocar «Lo aprendido» (reglas que la persona corrigió una vez) o cómo llegan a los agentes | `docs/DECISIONES.md` §141; `src/servicios/shady/aprendido.ts` y `scripts/shady/aprendido.ts`. Las guarda el comando `aprende` |
| Tocar la interfaz: animar algo, que se sienta bien en el teléfono, saltos al cargar, datos extremos | Las skills de Emil Kowalski (`/ask-emil` dice cuál). Curvas `--ease-out` / `--ease-in-out` y reglas de tocar en `src/app/globals.css`: úsalas, no inventes otras |
| Revisar si Google y los asistentes de IA encuentran una página (de Geeper o de otro proyecto), o tocar «Clientes posibles» | `pnpm diagnostico <enlace…>` (sin IA ni tarjeta). Reglas en `src/lib/diagnostico/` y `src/lib/clientes.ts`; Geeper nunca escribe a un cliente por su cuenta. `docs/DECISIONES.md` §131 |
| Diseñar o rehacer una web o una pantalla, o escribir sus textos | `DESIGN.md` manda; las skills `design-taste-frontend` y `taste-copywriting` ayudan. Para verla en cinco tamaños y sin tarjeta: `mirar-web <index.html o http://127.0.0.1:3310/…>`. Los estilos de las webs que crea Geeper están en `src/lib/webs/catalogo.ts` (`ESTILOS`, `temasPara`). `docs/DECISIONES.md` §95 y §113 |
| Hacer un campo que responde a Enter, elegir un color de letra o armar un componente complejo (tabla, fechas, árbol) | `componiendo` (`src/lib/teclado.ts`) antes de todo Enter y contraste de 4,5:1 en los dos modos: lo exige `tests/legible.test.ts`. Cómo se comporta un componente bien hecho: `astryx component <Nombre>`, sólo de consulta. `docs/DECISIONES.md` §111 |
| Sumar o cambiar un menú, llamado, pie, la 404 u otra parte (opiniones, equipo, fotos…) de las webs que crea Geeper | `src/lib/webs/variantes.ts`, `src/lib/webs/no-encontrada.ts` y `docs/DECISIONES.md` §129. Qué versión conviene y dónde ver ejemplos: skill `referencias-ui` |
| Sumar movimiento a las webs que crea Geeper | `src/lib/webs/efectos.ts` y `docs/DECISIONES.md` §112. Efectos propios: aquí no se copian componentes de React Bits (licencia) |
| Tocar «Una escena de acción» o su ensayo (cámara, tomas, maqueta) | `docs/DECISIONES.md` §100, §132 y §151; `src/lib/ensayo.ts`, `src/lib/cine.ts` y, para que el video copie la cámara, `src/lib/guia-camara.ts`. Para ensayar una pieza hecha con código: skill `ensayo-camara` |
| Tocar el asistente que ve y usa los programas, o las pruebas de «terminado» de ShadyAI | `docs/DECISIONES.md` §137 y §152 (enseñar señalando, permisos, notas, órdenes sin IA); código en `src/lib/pantalla-control.ts`, `src/lib/pantalla-riesgo.ts`, `src/lib/programa-*.ts` y `src/servicios/shady/evidencia.ts` |
| Tocar a Geepy (hablar con el asistente: turnos, voz, el «sí» hablado, qué cuentas puede mirar) | `docs/DECISIONES.md` §153; `src/lib/geepy.ts`, `src/components/shady-voz.tsx`, `src/lib/voz-hablada.ts` y `src/servicios/geepy-conectores.ts`; oír rápido, parar y pasar la voz a un programa: `src/lib/oido-rapido.ts`, `src/lib/geepy-mando.ts` y `src/components/voz-relevo.ts` |
| Tocar la tele virtual o la isla (Islote, `islote/`) y cómo se instalan en Windows, Linux y Mac | `docs/DECISIONES.md` §154; `src/lib/tele-emulador.ts`, `src/lib/islote.ts`. Prueba real: `scripts/escritorio/probar-equipo.ts` (baja 1,3 GB; nunca con la isla de verdad abierta) |
| Tocar las acciones listas para una foto, «Arregla muchas fotos», «Tu foto en video», «Elementos», «Ver los dibujos antes» o el puente con Adobe Firefly | `docs/DECISIONES.md` §150 y `docs/PLAN-FIREFLY.md`; cada acción es un dato, no una pantalla. Geeper nunca entra a la cuenta de Adobe |
| Tocar las fotos y los sonidos de internet (licencias, créditos, límites, «Fotos reales»), o buscar una para otro proyecto | `docs/DECISIONES.md` §149; `src/lib/medios-libres.ts` y `src/servicios/medios-libres.ts`. Comando `medios-libres` en cualquier repo |
| PhotoCraft / EffectCraft | `docs/PHOTOCRAFT.md`, `docs/EFFECTCRAFT.md` |
| Elegir qué app Craft conviene, o cómo se hace algo en una (menús, atajos, IA por MCP, problemas) | `docs/craft-wiki/README.md` y luego la página de esa app (copia de craft.wiki; `pnpm craft-wiki` la actualiza). El asistente de la app usa `src/lib/craft-wiki.ts`. Para los flujos de ArtCraft (lienzo 2D, editor 3D, imagen → objeto 3D): `docs/artcraft-tutoriales.md` (sale de `src/lib/artcraft-tutoriales.ts`) |
| Pasar fotos a 3D o tocar el visor y los modelos 3D | `docs/DECISIONES.md` §86; código en `src/servicios/foto3d.ts`, `src/servicios/modelos3d.ts` y `src/lib/foto3d-*.ts` |
| VPN para el equipo | `docs/VPN.md` |
| Tocar «Computadoras» (varias PC que se reparten el trabajo) o sumar un trabajo que se pueda repartir | `docs/PLAN-COMPUTADORAS.md` y `docs/DECISIONES.md` §166; `src/lib/pcs.ts`, `src/lib/tailscale.ts`, `src/servicios/pcs/` y `worker/pcs-*.ts` |
| «Cuéntanos», el buzón del público, el triaje o la skill `/opiniones` | `docs/OPINIONES.md` |
| Instalar y usar (lo que ve la persona) | `README.md` «Instalación» y «Uso» |
| El alcance original del MVP | `docs/ENCARGO-MVP.md` |

## Al terminar una tarea

1. `pnpm typecheck && pnpm lint` y las pruebas que toquen lo cambiado, en verde.
2. Si cambiaste algo que la persona ve, revísalo en la UI (capturas a 1440 px y en teléfono).
3. Si tomaste una decisión que cuesta revertir, anótala en `docs/DECISIONES.md`.
