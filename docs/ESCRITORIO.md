# Geeper como app de escritorio (Windows, macOS y Linux)

Objetivo (decidido el 2026-11-20): instaladores para el equipo interno. Windows **nativo** (sin WSL) y
macOS Apple Silicon completo y adaptado (VideoToolbox, IA en CPU/Metal). Linux x64 desde el 2026-12-09
(mismo Geeper, misma ventana: la interfaz es la misma página web dentro de Electron, así que se ve y se
siente igual que en Windows). Sin firma de código de pago por ahora. El desarrollo sigue igual en Linux/WSL: nada de esto cambia `pnpm run dev:up`.

## Cómo está armado

La app no reescribe Geeper: es una **carcasa Electron** (`escritorio/main.ts`) que arranca los mismos
dos procesos que `dev:up` y abre una ventana:

```
Electron (main.cjs)
 ├─ preparar-db.mjs   crea/completa las tablas (esquema.sql con IF NOT EXISTS) y siembra plantillas
 ├─ standalone/server.js   Next en modo standalone, en 127.0.0.1:3300 (o un puerto libre)
 └─ worker.mjs        la cola (render, voz, MPT, redes)
```

Los tres corren con el Node de Electron (`ELECTRON_RUN_AS_NODE=1`). La carcasa les pasa dónde viven las
cosas y `src/lib/plataforma.ts` lo traduce para todo el código:

| | Desarrollo (WSL) | App en Windows | App en macOS | App en Linux |
|---|---|---|---|---|
| Datos (proyectos, base) | `~/geeper-data` | `Documentos\Geeper` | `~/Documents/Geeper` | `~/Documents/Geeper` |
| Herramientas (venvs, CLIs, modelos) | `~/dev/video-tools` | `%LOCALAPPDATA%\Geeper\herramientas` | `~/Library/Application Support/Geeper/herramientas` | `~/.local/share/geeper/herramientas` |
| ffmpeg | `~/.local/bin` (NVENC) | incluido (Gyan 9.1, NVENC) | incluido (9.0.2, VideoToolbox) | incluido (BtbN, con NVENC) |
| Hyperframes | `npx hyperframes@0.10.79` | incluido (paquete npm) | incluido | incluido |
| whisper-cli | lo compila Hyperframes | incluido (whisper.cpp v1.9.5, CPU) | incluido (compilado con Metal) | incluido (compilado en el empaquetado, CPU) |
| uv (crea los Python) | el del PATH | incluido (0.13.9) | incluido |
| Python (voz, clips) | venvs de `~/dev/video-tools` | los crea «Preparar el estudio» en Herramientas | ídem | ídem |
| Candado de GPU | `gpu-lock` del estudio (flock) | archivo con PID y latido (`gpu.ts`) | ídem | ídem |
| Logs | consola | `%APPDATA%\Geeper\logs` | `~/Library/Application Support/Geeper/logs` | `~/.config/Geeper/logs` |

Las variables `GEEPER_*` siguen mandando sobre todo (pruebas, scripts). El puerto preferido es 3300
porque es el que tienen registrado las apps de OAuth de las redes.

## Construir

```bash
pnpm escritorio:preparar     # arma escritorio-app/ (sin instalador) para probar
pnpm escritorio:probar       # abre la app desde escritorio-app/ (Linux/WSLg)
pnpm escritorio:empaquetar   # instalador del sistema donde corre → dist-escritorio/
```

Desde la terminal de VS Code, `ELECTRON_RUN_AS_NODE=1` viene puesto y hace que Electron arranque como
Node, sin ventana: `escritorio:probar` lo quita. Probado en WSLg el 2026-11-20: crea la base, siembra
las plantillas, arranca servidor y worker, todas las páginas sin errores y al cerrar no quedan procesos.

Los instaladores de Windows y macOS se hacen en **GitHub Actions** (`.github/workflows/escritorio.yml`),
en una máquina de cada sistema: a mano desde la pestaña *Actions* («Run workflow»), en cada push a una
rama `integracion/**` (los dos sistemas van a la release `integracion`, también con los nombres fijos
`Geeper-instalar-win-x64.exe` y `Geeper-instalar-mac-arm64.dmg` que ofrece la web) o subiendo una
etiqueta `v*` (entonces publica una release con el `.exe` y el `.dmg`). El repo es público: los minutos
de Actions, también los de macOS, no cuestan.

`scripts/escritorio/empaquetar.ts` hace: `next build` standalone (en `.next-escritorio`, para no pisar el
`.next` del servidor que esté corriendo) → bundles con esbuild → `escritorio-app/` con un `node_modules`
plano instalado con npm (los enlaces de pnpm no viajan en un instalador) → `better-sqlite3` recompilado
para Electron (la versión que usa el adaptador de Prisma) → `esquema.sql`, `py/`, `docs/fuentes.json` →
ffmpeg, uv y whisper-cli de ese sistema, bajados y verificados con SHA-256 (en macOS whisper.cpp se
compila desde el tag fijado y se comprueba su commit; `escritorio/recursos.json`) → electron-builder.

En CI corren `pnpm typecheck` y `pnpm test:escritorio` (las pruebas que no dependen del estudio de
desarrollo de Linux). El flujo corre a mano, con una etiqueta `v*` o al subir una rama `integracion/**`.

## Instalar (equipo interno, sin firma)

- **Linux (x64):** dos formas, las dos sin sudo salvo el `.deb`. Los instaladores de GitHub piden Ubuntu 24.04,
  Mint 22, Debian 13 o más nuevo (se compilan en 24.04: el gcc de 22.04 no compila contra Electron 44).
  - `bash instalar-linux.sh` (`scripts/escritorio/instalar-linux.sh`, también en la release): baja el
    AppImage a `~/.local/share/geeper`, crea el acceso en el menú de aplicaciones con su icono y se actualiza
    solo. `--quitar` lo desinstala sin tocar los proyectos. Si falta `libfuse2` (Ubuntu 22.04 o más nuevo),
    abre igual con `--appimage-extract-and-run` y avisa el `apt install` que lo arregla.
  - `Geeper-<versión>-linux-x64.deb` (Ubuntu, Debian, Mint): `sudo apt install ./Geeper-*.deb`. Se actualiza
    con el aviso de Geeper (pide la contraseña del equipo).
  - El AppImage arranca con `--no-sandbox` sólo si el sistema bloquea el sandbox de Chromium (Ubuntu 23.10+, con
    `apparmor_restrict_unprivileged_userns=1`; el AppImage no puede traer el ayudante setuid). En WSL y en el
    resto el sandbox queda puesto: con `--no-sandbox` en WSLg la ventana salía en negro. El `.deb` conserva el sandbox. Después: Sistema → **Preparar el estudio**.

- **Windows:** `Geeper-<versión>-win-x64.exe`. SmartScreen dice «Windows protegió su PC»: *Más
  información* → *Ejecutar de todas formas*. Se instala por usuario, sin permisos de administrador.
- **macOS:** `Geeper-<versión>-mac-arm64.dmg`, arrastrar a Aplicaciones. La primera vez: clic derecho
  sobre Geeper → *Abrir* → *Abrir* (va firmado ad hoc; sin eso macOS diría que está dañado). Si aun así
  dice que está dañado o bloquea ffmpeg o whisper: `xattr -dr com.apple.quarantine /Applications/Geeper.app`.
- **Después de instalar:** «Preparar el estudio» empieza solo la primera vez (también está en Sistema → *Preparar*). Baja unos 3 GB la primera vez
  (Python, modelos de voz y de transcripción, PhotoCraft, VectorCraft) y deja todo en la carpeta de
  herramientas; no toca el sistema ni pide permisos de administrador. Se puede repetir: sólo instala lo
  que falte.
- **Actualizar (Windows, macOS y Linux): un clic.** Los builds de GitHub traen su canal: la release `integracion` para las
  ramas de integración y la última release publicada para las etiquetas `v*`. Geeper mira ahí al abrir y
  cada hora, y baja la versión nueva en segundo plano. Gracias a los `.blockmap`, cuando puede baja
  sólo lo que cambió. Cuando está lista, sale un aviso flotante arriba a la derecha
  (`src/components/aviso-version.tsx`) con «Actualizar»: cierra, instala y vuelve a abrir Geeper. Si hay tareas en
  marcha, avisa que se detienen. Con «Más tarde» se instala al cerrar. También está en Ayuda → Buscar actualizaciones. Instala en
  silencio, sin tocar los datos (Documentos/Geeper) ni las herramientas. Registro:
  `logs/actualizaciones.log`.
  - Cada build de integración lleva la versión `0.1.<número de corrida>`, así que siempre es mayor
    que la anterior. Los armados a mano (en la PC o con «Run workflow» en otra rama) siguen el canal de
    integración y también avisan, pero sólo se reemplazan al tocar «Actualizar», nunca al cerrar.
  - La primera vez hay que instalar a mano un build que ya traiga el actualizador. Desde ahí, ya no.
  - `.deb`: Linux pide la contraseña del equipo al tocar «Actualizar». Si se cancela, Geeper vuelve a abrir en la
    versión de siempre. No se instala al cerrar.
  - En la web y en el teléfono también sale: actualiza el Geeper de la PC y recarga la página cuando vuelve.
  - macOS (desde 2026-12-17): `escritorio/actualizar-mac.ts` baja el `.zip` de la release (con su
    `latest-mac.yml`), comprueba la huella y, al cerrar, cambia la app por la nueva. El actualizador de
    electron-updater no sirve ahí sin la firma de pago de Apple. Si se abrió desde el `.dmg` o desde
    la descarga (macOS la «traslada» a una carpeta de sólo lectura), el aviso ofrece pasarla a Aplicaciones.

## Fases

1. **Hecho (2026-11-20):** núcleo multiplataforma (`plataforma.ts`, rutas, ejecutables `.exe`, venvs
   `Scripts\python.exe`, zips sin `unzip`/`python`, junctions en Windows, candado de GPU propio,
   reinicio y telemetría sin `/proc`), Hyperframes empaquetado (`hyperframes.ts`), instaladores de CLIs
   de Craft por sistema, carcasa Electron, base de datos en el primer arranque, empaquetador, CI.
2. **Hecho (2026-11-20): «Preparar el estudio»** (`src/lib/estudio.ts`, Sistema; desde la terminal:
   `scripts/preparar-estudio.ts`). Pasos, cada uno comprueba antes y sólo instala lo que falta:
   navegador de Hyperframes → Python de la voz con `uv` (Python 3.12 propio, kokoro-onnx y soundfile
   fijados) y una frase de prueba que baja los modelos de Kokoro → transcripción con el whisper-cli
   incluido y el modelo `medium`, probada sobre esa frase → Python de clips (OpenCV, yt-dlp) y YuNet →
   PhotoCraft → VectorCraft → Docker (sólo se revisa). La alineación de subtítulos ya no depende del
   estudio: `py/alineacion.py` es la copia de `alinear()` de `mpt_acabado.py` (una prueba compara las dos
   cuando el estudio está) y en la app corre con el Python de la voz. El doctor tiene chequeos por
   sistema; en la app, sus arreglos apuntan al botón.
   **MoneyPrinterTurbo y la IA local quedan sólo en el PC del estudio** (decidido el 2026-11-20): en los
   equipos, Docker es opcional y Sistema explica qué funciones faltan sin él.
3. **Pruebas reales** con los instaladores en Windows (NVENC, rutas con tildes y espacios, OneDrive en
   Documentos) y en un Mac (VideoToolbox: `hyperframes render --gpu` hoy usa NVENC, por eso en macOS
   el render va por CPU; voz en CPU/Metal; MPT en Docker sin GPU).

## Límites conocidos

- Las columnas opcionales se agregan desde `src/lib/db.ts` al abrir la base. Los cambios de tipo, eliminaciones y transformaciones de datos necesitan una migración específica.
- **En una Mac con chip de Apple y 16 GB** los videos nuevos los hace Geeper, sin Docker (DECISIONES §158). Lo que sigue vale para los demás equipos.
- **Docker / MoneyPrinterTurbo** no se instalan en los equipos (decisión del 2026-11-20): generar videos
  nuevos con MPT y la IA local (títulos, ganchos, ideas) se hacen en el PC del estudio. Sin Docker, Geeper
  funciona para editar, renderizar, voz, clips, portadas, Media y anuncios.
- **Transcripción en Windows** va por CPU (whisper `medium`, el binario oficial sin CUDA): más lenta que
  en el estudio, pero sin depender del driver.
- **Actualización**. Windows, macOS y AppImage admiten actualizar al cerrar si lo permite el canal. El paquete `.deb` requiere la acción explícita «Actualizar» y la autorización de Linux.
- **ffmpeg de Linux** viene de las compilaciones de BtbN, que borra las viejas: si la descarga da 404, hay que
  fijar otra en `escritorio/recursos.json` (url, carpeta y sha256). Linux por ahora sólo x64 (no arm64) y las
  pruebas reales (arranque en una distribución limpia, NVENC) las hace el dueño.
## Compatibilidad y datos

| Entorno | Entrega y actualización | Comprobación pendiente en el equipo de destino |
| --- | --- | --- |
| Windows x64 | NSIS y canal de actualizaciones de la aplicación | Instalación limpia y actualización con datos, rutas con espacios, transcripción por CPU y NVENC cuando esté disponible |
| macOS Apple Silicon | DMG para instalar y ZIP para actualizar desde Aplicaciones | Permisos, sustitución al cerrar, exportación y reapertura |
| Linux x64 | AppImage con canal propio o paquete DEB con confirmación | FUSE, actualización aceptada y cancelada, reapertura tras reiniciar |
| Linux o WSL en desarrollo | Código fuente, Next y proceso de trabajos | Validación local por CPU. Una prueba con Node no acredita un instalador |
| Navegador y teléfono | Sitio estático conectado al motor de la PC | Reconectar con la PC y verificar que la cola no se duplique |

En una base existente, `completarColumnas` agrega dos campos de proyecto (`negocioId` y `productoNegocio`) y cinco de publicación (los dos anteriores, `campanaId`, `entradaId` y `prevista`). Son opcionales. Los registros anteriores se conservan con las columnas nuevas vacías. La lectura mantiene las asociaciones antiguas que pueda identificar. Las autorizaciones anteriores sin constancia de cuenta y opciones necesitan una revisión nueva.

La prueba `pnpm exec vitest run tests/migracion-campanas.test.ts` construye una base anterior ficticia, aplica la actualización dos veces y comprueba que permanecen versión y publicación. Se incluye en la matriz de escritorio antes del armado. Para validar el instalador, usa un perfil de prueba con una copia de la base y sus carpetas, actualiza, abre dos veces, comprueba historial y restaura una copia en un perfil distinto. Documenta el sistema, la versión y el resultado antes de declarar el soporte verificado.
