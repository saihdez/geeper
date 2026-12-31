# Geeper en vivo y publicar una versión

Para trabajar con varias sesiones de Claude y ver los cambios sin empaquetar ni subir nada.

## Dos Geeper en la PC

| | Geeper en vivo | Geeper (producto) |
|---|---|---|
| Código | el de `~/dev/dimerso/products/geeper`, con lo que aún no está commiteado | el último publicado |
| Se abre con | acceso «Geeper en vivo» (`scripts/escritorio/en-vivo.sh`) | acceso «Geeper» (AppImage) |
| Cambia | al guardar un archivo | sólo al publicar una versión |

Los dos usan los mismos proyectos (`~/Geeper`) y herramientas, así que **sólo uno a la vez**: abrir «Geeper»
apaga el modo en vivo, y el modo en vivo no arranca si «Geeper» está abierto.

- La web se recarga sola. El motor se reinicia solo cuando cambia su código **y** no tiene un trabajo en marcha.
- Si cambia `prisma/schema.prisma`, cierra y vuelve a abrir. Al arrancar se copia la base
  (`~/.local/share/geeper/respaldos-en-vivo`) y se crean las tablas nuevas; una columna nueva en una tabla que
  ya existe sólo se avisa en el registro.
- Apagarlo: `scripts/escritorio/en-vivo.sh parar`. Registro: `~/.local/share/geeper/en-vivo.log`.
- Los programas empaquetados (ffmpeg, uv, whisper) están en `~/.local/share/geeper/recursos`.

## En una Mac

`scripts/escritorio/en-vivo.sh acceso` pone «Geeper en vivo» en `~/Applications` y en el escritorio, con el icono de
Geeper. Enciende la carpeta desde la que se corrió: si mueves el repo o quieres ver otra copia, córrelo otra vez desde ella.
Usa los proyectos (`~/Documents/Geeper`), las herramientas y los programas empaquetados de la app instalada, así que Geeper
tiene que estar en Aplicaciones. Si está abierto, pregunta antes de cerrarlo. La ventana es la de Chrome sin barra de
direcciones o, si no está, el navegador de siempre. Lo demás (respaldos, registro, `parar`) es igual que en Linux.

## Si Inicio se recarga solo

Con la web encendida y sin editar archivos durante la prueba, ejecuta `pnpm tsx scripts/ui/recargas.ts`.
Abre un navegador temporal, escribe en el buscador y comprueba que la búsqueda siga ahí cinco segundos
después. Debe haber una sola carga de Inicio. Al borrar la búsqueda vuelven todas las herramientas.
La prueba conserva la conexión de desarrollo y simula las respuestas de datos.

Si el navegador y el servidor usan versiones distintas del código, Next puede ordenar una recarga
tras otra con el mensaje `HMR hash mismatch`. Por eso Geeper en vivo mantiene la caché de Turbopack
en memoria durante la sesión y evita reutilizarla desde el disco al reiniciar. El primer acceso tras
arrancar puede tardar más. Los cambios siguen apareciendo al guardar.

## «Actualizar Geeper»: traer lo que se subió

Cuando alguien sube cambios a la rama que sigue esta carpeta (`origin/integracion/sesiones-2026-11-19`), el menú
muestra «Actualizar Geeper» con cuántos cambios llegaron y cuáles son, y sale el aviso flotante con «Actualizar». Geeper mira la rama cada 10 min
(`src/lib/actualizar-geeper.ts`; por SSH y, sin llave, por https). Al tocar «Actualizar ahora»:

1. Junta la rama remota con lo de aquí (`git merge`; nunca reescribe commits). Si choca con commits de aquí o
   tocaría archivos sin guardar, no cambia nada y lo dice.
2. Si cambiaron `package.json` o `pnpm-lock.yaml`, corre `pnpm install --frozen-lockfile`.
3. Si cambió algo que sólo se lee al arrancar (dependencias, `prisma/schema.prisma`, `next.config`, el lanzador),
   reinicia Geeper en vivo con `en-vivo.sh` (sólo sin tareas corriendo) y la página vuelve sola. Si no, la web se
   recarga y el motor se reinicia solo al quedar libre.

Sólo aparece en una copia de git en desarrollo y sólo responde a pedidos desde esta PC (`SOLO_PC`). La app
instalada se actualiza con su propio aviso.

## Reglas para las sesiones

- Trabaja en la carpeta principal, en `integracion/sesiones-2026-11-19`: lo que esté en un worktree o en otra
  rama no se ve en vivo hasta traerlo aquí. Commitea sólo tus archivos; no cambies de rama ni uses `git stash`.
- Una sesión puede dejar la carpeta a medias un momento: si la pantalla da error, suele ser eso.
- **Sin push.** Un gancho local (`.git/hooks/pre-push`) lo rechaza.

## Publicar una versión (sólo cuando el dueño lo pida)

1. Todo commiteado; `pnpm typecheck && pnpm lint && pnpm test` y `pnpm exec next build` en verde.
   `next build` comparte la carpeta `.next` con Geeper en vivo. Haz la compilación en una copia
   separada o con Geeper en vivo apagado para evitar que interfiera con el servidor de desarrollo.
2. `GEEPER_RELEASE=1 git push origin integracion/sesiones-2026-11-19`.
3. GitHub arma los instaladores y los deja en la release `integracion`; «Geeper» (producto) se actualiza solo.
   Mira que la corrida termine bien: `gh run list --limit 1`.
4. Avisa a quienes pidieron lo que entró (`docs/OPINIONES.md`): con la versión que armó GitHub (`0.1.<número de la
   corrida>`), `pnpm tsx scripts/opiniones/cerrar-version.ts 0.1.N --ensayo` y, si la lista está bien, sin
   `--ensayo`. Cierra los issues públicos `lista-para-version` que nombran los commits (`Refs #N`) y su app
   les muestra «Lo que pediste ya está».
