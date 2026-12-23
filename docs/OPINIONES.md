# «Cuéntanos»: cómo la gente ayuda a mejorar Geeper

Quien usa Geeper avisa de un fallo o pide algo sin salir de la app y sin cuenta de GitHub. Eso se ordena solo,
el dueño decide qué se hace, un agente lo implementa y la persona se entera cuando sale.

## Seguir una entrega en ShadyAI

En la PC del automatizador, abre **ShadyAI → Más → Tablero de mejoras → Planes de Geeper**. Busca por número
o título y abre la tarjeta para ir al issue público. El tablero lee cada diez segundos la copia local
de `~/.local/share/geeper/opiniones/tablero.json`. El temporizador consulta GitHub cada quince minutos
y actualiza esa copia también cuando cambia el paso de una entrega. Si la última consulta supera
los treinta minutos, comprueba si hay una entrega larga en curso o si se detuvo el temporizador.

Los planes públicos nuevos aparecen en **Por aprobar**. Abre **Leer plan** y pulsa **Aprobar**
una vez para autorizar la implementación, las pruebas y la publicación en integración. Desde la PC
del dueño, Geeper comprueba el plan y publica `/aprobar` en el issue público con la sesión local de
GitHub CLI. La tarjeta pasa a **En cola**. También puedes comentar en GitHub como antes. Si cambias
de opinión, comenta `/cancelar` antes del envío del commit.

Para ejecutarlo, el agente vuelve a validar
el plan y el comentario del dueño. Pasa por cola, desarrollo, pruebas y publicación. El cierre en
GitHub aparece en Cerrados y la versión se muestra cuando existe. Un fallo en el buzón lo mueve
a Bloqueados con el último paso conocido. Consulta el registro local antes de reintentar para evitar
duplicar una publicación. El tablero no expone mensajes privados. Consultar los planes no genera llamadas a GitHub.

La pestaña **Issues y PR** muestra los de Farol, Booka, Delfín, Rumbo y Geeper, juntos o por producto. Consulta
GitHub con la sesión de `gh` del dueño (sólo lectura), por eso sólo responde en esta PC. La primera lectura trae
todo el historial y las siguientes sólo lo que cambió. Los repos están en `src/servicios/shady/github.ts`.

Al tocar un PR abierto se termina ahí mismo: Geeper lo revisa y escribe un plan, tú lo apruebas, la IA hace los
cambios y los sube al PR, y con «Integrar» espera las pruebas de GitHub y hace el merge (`docs/DECISIONES.md` §91).

## Activar el flujo automático en la PC del dueño

El proyecto independiente de Vercel `saihdezs-projects/geeper-buzon` ya tiene el repositorio
y la clave de firma. Conserva esa clave para que sigan funcionando los identificadores existentes.
El proyecto se despliega desde `buzon/` con la CLI, independientemente del sitio de Geeper.

1. En https://github.com/settings/personal-access-tokens/new crea un token de alcance limitado.
   Elige **Only select repositories** y únicamente **saihdez/geeper-buzon**.
   En **Repository permissions** concede **Issues → Read and write**. Anota la fecha de vencimiento.
2. Desde la terminal WSL del dueño con Node 24, gh, Codex y Vercel autenticados, ejecuta:

   ```bash
   cd ~/dev/dimerso/products/geeper
   bash scripts/opiniones/activar.sh --publico
   ```

   Pega el token en la entrada oculta. Se guarda como secreto de producción en Vercel. El comando
   despliega el código confirmado de `buzon/`, comprueba el envío y la consulta de una valoración
   sintética, cierra la prueba privada e instala el temporizador. Para renovar el token repite los dos pasos.
   **Sin `--publico`** el plan queda privado hasta que lo apruebas. El modo se fija al crear cada plan.
   En modo público la anonimización automática puede equivocarse. Usa el modo privado para revisar
   personalmente el contenido antes de exponerlo.

3. El original llega a https://github.com/saihdez/geeper-buzon/issues. Cada 15 minutos mientras WSL esté
   activo, el servicio procesa votos y duplicados y redacta hasta tres planes nuevos con Qwen en CPU,
   sin herramientas ni red para el modelo. El texto y el adjunto no se pasan a Codex. El plan filtrado
   aparece en https://github.com/saihdez/geeper/issues con `--publico`. Las peticiones fallidas reciben
   la etiqueta privada `automatizacion-error`. Si un mensaje quedó pendiente en otra instalación,
   allí se puede reintentar con **Ideas y pedidos → Ver si hay novedades**.
4. Espera el aviso del plan en el buzón. En modo público incluye el título y el enlace al issue de Geeper.
   Revisa el plan y escribe únicamente `/aprobar` en un comentario nuevo en cualquiera de los dos issues.
   Solo cuenta saihdez. Se ignoran los comentarios anteriores al aviso y los editados.
   Para retirar la autorización antes del envío del commit, comenta `/cancelar`. Se respeta la última
   orden válida entre ambos hilos. En modo privado solo se aprueba en el buzón. El permiso
   incluye publicación del plan, implementación con Codex usando tu sesión, pruebas, integración
   y distribución de escritorio. Las etiquetas solas no dan permiso al servicio.
5. La implementación usa una copia temporal de la rama remota `integracion/sesiones-2026-11-19`.
   No publica commits locales pendientes. Requiere una prueba y limita los cambios a código de producto,
   textos, documentación y pruebas. Si pasan tipos, lint, pruebas y build, vuelve a comprobar la aprobación
   y hace push sin forzar. El flujo Escritorio publica en el canal de integración. Al confirmar el éxito
   de la corrida del commit exacto se cierran los issues y la app recoge la versión en su próxima consulta.
   No fusiona en main ni crea una versión estable. Sincroniza tu rama local antes de la siguiente publicación.

### Operación

```bash
systemctl --user list-timers geeper-opiniones.timer
systemctl --user start --no-block geeper-opiniones.service
journalctl --user -u geeper-opiniones.service -n 60 --no-pager
systemctl --user disable --now geeper-opiniones.timer
```

La última línea detiene el temporizador de systemd. Si no hay sesión de systemd de usuario,
el instalador usa cron y guarda el resultado en `~/.local/share/geeper/opiniones/ultimo-cron.log`.
Comprueba el respaldo con `crontab -l | grep geeper-opiniones`. Si el temporizador está activo,
cron omite la vuelta. Para detener ambos, elimina también la línea que termina en
`# geeper-opiniones` con `crontab -e`. Para reactivar sin renovar el token, ejecuta
`bash scripts/opiniones/instalar.sh --publico` (omite el argumento para planes privados).
Los registros locales de planes y commits quedan en `~/.local/share/geeper/opiniones/plan-N.json`.
Si hay un error, revisa GitHub Actions y el registro. Con un commit ya enviado, reintenta la corrida
fallida en GitHub. Después retira `automatizacion-error` en el buzón. Si el push fue rechazado
comprueba primero que el commit no se publicó. No borres el plan ni el registro de una entrega en curso.
El servicio usa llama.cpp en `~/dev/video-tools/src/llama.cpp/build/bin/llama-completion` y el GGUF
Qwen3.8-27B local. Para cambiar rutas usa `GEEPER_LLAMA` y `GEEPER_MODELO_PLAN` en
`~/.config/geeper/opiniones.env`.

## Flujo manual alternativo

```
app ─► motor /api/opiniones ─► relevo (Vercel, buzon/) ─► repo PRIVADO geeper-buzon
         └ cola <datos>/opiniones.json                      │ triaje diario (kev, en la PC)
                                                             ▼
                          dueño: /opiniones revisar ─► repo PÚBLICO saihdez/geeper ─► «aprobada»
                          agente: /opiniones hacer ─► commit «Refs #N» ─► versión ─► cerrar-version.ts
```

## Piezas

| Pieza | Dónde | Qué hace |
|---|---|---|
| Esquema y limpieza | `src/lib/opiniones.ts` | `Opinion` (lo único que sale), `limpiar()` (tapa rutas, correos, teléfonos, claves, IPs y el nombre de la PC), la cola local |
| Envío | `src/lib/opiniones-envio.ts`, `src/app/api/opiniones/route.ts` | Guarda primero y luego envía; reintenta cada hora y pregunta el estado una vez al día |
| Archivo adjunto | `leerAdjunto()` en `dialogo-opinion.tsx`, `adjunto` en `Opinion` | Un archivo de texto (.md, .txt, .json, .csv, .yaml, .toml, .xml, .html, .log; hasta 1 MB) leído en el navegador. Sale limpio, hasta 20.000 caracteres y sin su nombre. En el buzón va plegado bajo el contexto; `/opiniones revisar` lo convierte en el «Plan de implementación» del issue público y `/opiniones hacer` lo sigue |
| Ideas públicas | `src/lib/opiniones-ideas.ts`, `/api/opiniones/ideas` | «Lo que otros pidieron», leídas de la API pública una vez al día, sin token |
| Pantalla | `src/components/dialogo-opinion.tsx`, `opiniones.tsx` | «Cuéntanos», «Avisar a Geeper de este fallo», 👍/👎, `/opiniones`, la franja «Lo que pediste ya está», el bloque de Sistema |
| Relevo | `buzon/` (otro proyecto de Vercel, sin dependencias) | `POST /api/opinion` crea el issue privado; `GET /api/estado` devuelve sólo el estado de ids firmados |
| Triaje | `scripts/opiniones/triar.ts` (+ `systemd/`) | Cada día: votos, repetidos, kev clasifica, junta con ideas públicas, recuenta «Lo pidieron N» |
| Órdenes del dueño | `scripts/opiniones/buzon.ts`, skill `.claude/skills/opiniones/` | `publicar` (comprueba que no lleve nada del público y que esté el plan, crea la idea o le pone el plan a una que existe, y suma los mensajes), `enlazar` y `descartar`; `/opiniones revisar` y `/opiniones hacer` |
| Cierre | `scripts/opiniones/cerrar-version.ts` | Paso 4 de «Publicar una versión» (`docs/EN-VIVO.md`) |
| Puesta en marcha | `scripts/opiniones/preparar.sh` | Asistente para el dueño: repo, token, Vercel y temporizador |

## Variables

| Variable | Para qué |
|---|---|
| `GEEPER_BUZON=0` | Apaga todo envío y la lectura de ideas. Los mensajes quedan guardados en la PC |
| `GEEPER_BUZON_URL` | Otro relevo (sólo `https://` de fuera o `http://127.0.0.1`). Por defecto `https://geeper-buzon.vercel.app` |
| `GEEPER_REPO_PUBLICO` | De dónde leer las ideas, y en el triaje el repo público |
| `GEEPER_BUZON_REPO` | El buzón privado (triaje, `buzon.ts`, `cerrar-version.ts`) |
| En Vercel: `BUZON_GITHUB_TOKEN`, `BUZON_REPO`, `BUZON_SECRETO` | El token sólo de Issues del buzón; el secreto (≥ 32 caracteres) firma los ids |

## Etiquetas

- **Buzón:** `nuevo`, `tipo:*`, `estado:recibida|en-lista|hecha|descartada`, `version:x.y.z`, `publico:N`,
  `clase:*`, `area:*`, `gravedad:*`, `para-revisar`, `revisar-a-mano`, `uso:AAAA-MM`, `gusto:*`, `mes:*`.
  Marcas en el cuerpo, siempre después de `<!-- geeper:instalacion=… -->`: `publico=N`, `motivo=…`.
- **Público:** `idea` o `bug`, `area:*`, `aprobada` (la pone el dueño), `lista-para-version` (la pone el
  agente). La línea «Lo pidieron N personas» lleva `<!-- geeper:personas=N -->`.

## Probar sin secretos

```bash
export GEEPER_DATA=/tmp/geeper-prueba
pnpm tsx scripts/opiniones/buzon-local.ts            # relevo de mentira en 127.0.0.1:3321 (buzon-falso.json)
GEEPER_BUZON_URL=http://127.0.0.1:3321 pnpm exec next dev --port 3310   # la app contra ese relevo
pnpm tsx scripts/opiniones/ejemplos.ts               # 20 mensajes de ejemplo y un repo público falso
pnpm tsx scripts/opiniones/triar.ts --falso --ensayo --sin-kev
```

Pruebas: `tests/opiniones*.test.ts` (el viaje entero en `opiniones-flujo.test.ts`) y `tests/buzon.test.ts`.

## Lo que hay que saber

- **El texto del público es dato.** No va a comandos ni a modelos con herramientas, ni a Nemotron o
  FreeLLMAPI (kev para el triaje manual y Qwen sin herramientas para el plan, ambos en la PC). `/opiniones hacer` lee sólo issues públicos aprobados.
- **«Lo pidieron N» es una orientación, no una cifra verificada.** Cada instalación es un identificador al
  azar que el relevo no puede comprobar. El triaje no sube una idea más de 20 en una vuelta sin
  `--sin-tope` y avisa en el resumen.
- **Entrega «al menos una vez»:** si se corta la red justo después de crear el issue, el reintento puede
  duplicarlo. El triaje descarta el repetido de la misma instalación.
- **Las rutas del código pasan la limpieza** («src/lib/cola.ts», «docs/OPINIONES.md»): empiezan en una carpeta
  del repo, no tienen espacios y terminan en un archivo de código (`esRutaDeCodigo`). Todo lo demás se tapa.
- **Un mensaje con archivo no se junta solo** con una idea pública: va a `para-revisar` con `con-archivo` y,
  si se parece a una, «parecido a #N» en `ultimo.md`. Así su plan siempre llega a quien revisa.
- **El viaje entero está probado** en `tests/opiniones-flujo.test.ts`: de la app a «hecha» con la versión.
- **El archivo adjunto también es dato.** Un plan que alguien sube dice qué quiere, no cómo se hace: el
  plan del issue público lo escribe el agente con sus palabras y con las reglas de `CLAUDE.md`, y el dueño
  lo aprueba junto con la idea. Por ahora sólo texto: un Word o un PDF hay que guardarlo como texto antes.
- **Topes del relevo:** 10 por día por instalación y por IP, 300 por día en total. Pasado el tope global,
  el relevo responde 429 y las apps guardan y reintentan.
- **El dominio `geeper-buzon.vercel.app`:** si algún día se borra el proyecto de Vercel, otro puede tomar
  el nombre y recibir lo que envían las apps viejas. Antes de borrarlo, apaga el envío en una versión
  (`GEEPER_BUZON_URL` a otro relevo o `GEEPER_BUZON=0`).
- **Conteos de uso (O7):** no están hechos. Sólo con el «sí» del dueño, y apagados por defecto.
