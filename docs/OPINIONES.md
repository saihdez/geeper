# «Cuéntanos»: cómo la gente ayuda a mejorar Geeper

Quien usa Geeper avisa de un fallo o pide algo sin salir de la app y sin cuenta de GitHub. Eso se ordena solo,
el dueño decide qué se hace, un agente lo implementa y la persona se entera cuando sale. Cuesta US$0. Las
decisiones están en `docs/DECISIONES.md` §58 y el plan original en `docs/PLAN-OPINIONES.md`.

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
  FreeLLMAPI (sólo kev, en la PC). `/opiniones hacer` lee sólo issues públicos aprobados.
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
