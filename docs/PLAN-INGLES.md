# Plan: Geeper en inglés (issue #9)

Estado: **I0–I6 hechas** (2026-12-16, sin push). Toda la interfaz se puede usar en inglés; lo que sigue en español está
en «Se queda en español» (I4) y en «Lo que queda» (al final).

## Cómo está hecho (I0)

- `src/i18n/idiomas.ts`: idiomas, cookie `geeper-idioma` y `conBase()` (lo que falta en inglés se ve en español).
- `src/i18n/request.ts`: el servidor lee la cookie y arma los textos. `mensajes/es.json` es la base y sus
  claves son las válidas en los tipos (`src/i18n/tipos.d.ts`).
- `src/app/layout.tsx`: `<html lang>` según el idioma y `NextIntlClientProvider` para los componentes de cliente.
- Configuración → General → Idioma (`src/components/selector-idioma.tsx`).
- `tests/idiomas.test.ts`: mismas claves y mismas variables en los dos idiomas.
- Para traducir un componente: `const t = useTranslations("seccion")` (cliente) o `await getTranslations("seccion")`
  (servidor), y la clave nueva en `es.json` **y** en `en.json`.
- **Pendiente:** en la web estática (`GEEPER_WEB=1`) no hay servidor que lea la cookie: va siempre en español y el
  selector no se muestra. Para cambiarlo hace falta elegir el idioma en el navegador; queda para cuando la web lo pida.

## Cómo está hecho (I1)

- Menú, cabecera, inicio, buscador Ctrl+K, chat del Asistente, «Cuéntanos», selector de modelo y las páginas
  de error y «no existe».
- **Los mensajes son la fuente** de los nombres de las secciones y sus palabras de búsqueda (`destinos.<id>`),
  y de las herramientas de la portada (`herramientas.<id>`). `src/lib/destinos.ts` y
  `src/lib/herramientas-inicio.ts` sólo guardan ids, rutas y grupos. `useTextoDestino()` (`src/i18n/destinos.ts`) los lee.
- El Asistente entiende también inglés sin IA (saludos, «help», stopwords y verbos en `src/lib/chat-asistente.ts`);
  una prueba comprueba que cada sugerencia que muestra lleve a algo, en los dos idiomas.
- `global-error.tsx` vive fuera del layout (sin proveedor): lleva sus textos y lee la cookie.
- En las pruebas, `tests/ayudas/idioma.ts` (cargado por `vitest.config.ts`) da los textos de `es.json`.
- **Sigue en español en estas pantallas:** lo que llega del servidor (los avisos de la campana, las
  recomendaciones del proyecto, las respuestas de la IA del chat) → I4; las acciones que registra cada página en
  Ctrl+K y en el chat («Este proyecto») → con su sección; el aviso de fallo que va al buzón del dueño, a propósito.

## Cómo está hecho (I2a)

I2 va en tres tandas: **I2a** (Nuevo video en sus tres modos, En marcha, Resultados y lo que se ve en todas las
páginas: el aviso de Geeper en pausa, el panel flotante de tareas, «Avisar de este fallo»), **I2b** (el núcleo del
editor del proyecto) e **I2c** (los paneles del editor).

- **Una librería que comparte el servidor sigue en español y da datos**; la pantalla los dice con los mensajes.
  Así quedaron `etapaDe()` (textos.ts), `datosIntentos()` (intentos.ts), `duracion()`/`minutosDeEstilo()`
  (estilos-generacion.ts), los avisos de `leerTabla()` (tabla-videos.ts: `{ clave, …datos }`), `faltaAprox()`
  (minutos) y los `falta…()` de los formularios (claves). La versión en español (`etapaSimple`, `textoIntentos`…)
  queda para el servidor y los registros.
- Las ayudas de cliente están en `src/i18n/textos.ts`: `useNombreTipo`, `useEtapaSimple`, `useExplicarError`,
  `useTextoIntentos`, `useNombreEstado`, `useTiempos` y `useFrase` (las frases de los pasos de un estilo, por
  partes, con el diccionario `frases`).
- **Nombres de cámara, grano, segunda pasada y formas** van por id en los mensajes (`camara.*`, `formas.*`); las
  claves no llevan punto, porque next-intl lo usa para separar niveles (`f/1.4` → `f1_4`; hay prueba).
- `src/lib/formato.ts` sigue el idioma de la interfaz (`fijarIdiomaFormato`: el servidor en `request.ts`, el
  cliente con `<IdiomaFormato/>` en el layout).
- El título de la pestaña de una sección: `export const generateMetadata = tituloDe("<id>")` (`src/i18n/metadatos.ts`),
  con el nombre del menú.
- La prueba de jerga (`tests/vocabulario.test.ts`) también revisa `mensajes/es.json` (menos las palabras de búsqueda).
- **Sigue en español en estas pantallas:** lo que arma el servidor (las etapas que el worker no nombra con una
  frase conocida, los errores que ya vienen explicados, las carpetas rápidas y el aviso de «Desde una carpeta», los
  nombres de los estilos y los avisos de Resultados) → I4; el cuadro de «Cuéntanos» (`textoEnviado`) → con Ayuda.

## 1. Lo que hay

- Casi todo el texto está escrito a mano dentro de los componentes: unas 32.000 líneas en
  `src/components/` (151 archivos). Las páginas de `src/app/` son delgadas y sólo arman componentes.
- Hay más texto fuera de la interfaz que también llega a la pantalla: errores de las rutas de
  `src/app/api/` (al menos 21 archivos devuelven `error: "…"` en español), mensajes del worker y de
  la cola, los títulos de `metadata` y los textos que arma `src/lib/` (Asistente, QC, «Lo siguiente»).
- `<html lang="es">` está fijo en `src/app/layout.tsx`. Hay unas 70 llamadas a `toLocale…` o `Intl.`
  con el idioma escrito a mano o sin idioma.
- La documentación en inglés empieza en `README.en.md`.

## 2. Decisiones (las aprueba el dueño)

1. **Sin rutas por idioma.** Nada de `/en/proyectos`: Geeper corre en local y en el escritorio,
   y los enlaces guardados se romperían. El idioma sale de una preferencia (Configuración → Idioma),
   guardada en una cookie y, en el escritorio, en los ajustes de Electron.
2. **Librería: `next-intl` en modo «sin enrutado»** (MIT). Sirve en componentes de servidor y de
   cliente, formatea fechas y números, y avisa en tipos de las claves que faltan. Es una dependencia
   nueva: la regla del repo pide aprobarla. La alternativa sin dependencias es un `t()` propio con
   diccionarios tipados; es más código nuestro que mantener y no trae el formato de plurales.
3. **Español sigue siendo el idioma base.** Las claves cuelgan de `mensajes/es.json`; si falta una
   clave en inglés se muestra en español, nunca la clave.
4. **Lo que hace la IA no se traduce aquí:** guiones, subtítulos y voces ya tienen su idioma propio en
   cada proyecto (`geeper.json`). Este plan es sólo la interfaz.

## 3. Fases

Cada fase es un commit chico que deja la app funcionando, con el español igual que antes.

| Fase | Qué | Cuánto |
|---|---|---|
| I0 | Instalar `next-intl`, `mensajes/es.json` y `en.json`, preferencia de idioma, `lang` del `<html>` según la preferencia | 1 sesión |
| I1 | Lo que se ve siempre: barra, cabecera, inicio, chat del Asistente, errores globales, `not-found` | 1 sesión |
| I2 | El camino principal: nuevo proyecto → proyecto → trabajos → resultados | 2–3 sesiones |
| I3 | Configuración, Sistema, Cuentas, Publicar en redes | 1–2 sesiones |
| I4 | Errores de `src/app/api/` y del worker: devolver un código (`"sin-gpu"`) y traducir en la interfaz | 1–2 sesiones |
| I5 | El resto por sección, de la más usada a la menos (Clips, Anuncios, Media, Webs, Invitaciones, Juegos…) | varias |
| I6 | Docs: completar `README.en.md`; `docs/` sigue en español | 1 sesión |

## 4. Cómo extraer sin romper nada

- Una sección por vez. Primero se pasan los textos a `es.json` sin cambiar ni una palabra; las
  capturas (`scripts/ui/capturas.ts`) en español tienen que salir idénticas.
- Después se escribe `en.json`. El inglés lo redacta un modelo (borrador) y se revisa a mano, con las
  mismas reglas de tono: palabras simples, sin nombres técnicos a la vista.
- Una prueba compara las claves de `es.json` y `en.json` y falla si a una le falta alguna.
- Capturas en inglés a 1440 px y en teléfono por fase: los textos en inglés suelen ser más cortos,
  pero los botones de una palabra en alemán u otros idiomas futuros no; vale pasar `break-ui`.
- Otra sesión suele editar estos mismos componentes: fases chicas y commits pronto.

## 5. Cuándo se cierra #9

Cuando I0–I4 estén en `main`: la app se puede usar entera en inglés en el camino principal. I5 y I6
siguen como issues aparte, uno por sección, para que la gente pueda ayudar (`good first issue`).

## Cómo está hecho (I4)

- **Una sola pieza para lo que escribe el servidor en español:** `src/lib/frases-servidor.ts`. El catálogo es
  `mensajes/{es,en}/servidor.json` → `frases` (clave → texto con `{variables}`): errores de las rutas de API y del
  worker, etapas de trabajos, motivos de «Desde una carpeta» y textos de las recomendaciones. Una frase se
  reconoce por su texto en español (exacto o con sus variables) y se dice en el idioma activo; lo que no está en el
  catálogo se queda en español. Así también se traduce lo que ya estaba guardado en la base, sin cambiar el esquema.
- **Rutas de API:** `manejar()` de `src/lib/http.ts` traduce el error con la cookie del idioma (`enIdioma`); las rutas
  que responden `json({ error }, status)` sin lanzar usan `await jsonError(texto, status)`. El contrato JSON no cambia.
  Sin cookie (worker, web estática) cae al español.
- **Campana:** `/api/avisos` arma los avisos con `servidor.avisos` y los nombres de `trabajos.tipos`; `avisoDeTrabajo`
  recibe un decidor opcional y sin él sigue en español.
- **Pantalla:** `useFraseServidor()` (`src/i18n/textos.ts`) dice cualquier frase del catálogo; `useEtapaSimple` y
  `useExplicarError` ya lo usan. Pendiente de conectar en componentes de otras áreas: lo que muestre `titulo`/`porque`
  de una recomendación, el error de una publicación o el `error` de un trabajo debe pasar por `useFraseServidor()`.
- **Para sumar una frase:** añade la clave al español y al inglés en `servidor.json` con el texto exacto del código
  (las partes variables entre llaves); `tests/frases-servidor.test.ts` comprueba que cada frase se reconoce a sí misma.
  La prueba de vocabulario no revisa `servidor.frases`: su jerga se corrige en el código que la escribe.
- **Se queda en español:** logs, prompts, los errores con partes que son otras frases (condicionales dentro del texto),
  y las redirecciones de OAuth (`volver(req, { error })`). Los mensajes de validación de Zod siguen el idioma del pedido
  (`idiomaPedido` en `src/lib/http.ts`); los nombres de los campos quedan como en el código.
- **I6:** `README.en.md` se completó con lo que ya traía `README.md` (pantallas, asistente, avatares, envío de
  «Cuéntanos», cómo está hecho, limitaciones); `docs/` sigue en español.

## Textos por área y frases por grupo

- **Un archivo por área:** `mensajes/{es,en}/<área>.json` (editor, paneles, ajustes, anuncios, media, invitaciones,
  escenas, shady, servidor, voces), unidos en `src/i18n/mensajes-es.ts` y `mensajes-en.ts` junto al núcleo
  (`mensajes/{es,en}.json`). Así varias sesiones traducen a la vez sin pisarse. Se usan con
  `useTranslations("<área>.<pantalla>")`.
- **Frases del servidor por grupo:** `mensajes/{es,en}/frases/{anuncios,catalogos,sistema,datos}.json` (claves con el
  prefijo del grupo) se suman a `servidor.frases`. Sirven para los textos que vienen de datos: recetas, catálogos,
  chequeos de Sistema, estilos, música, reglas de revisión, plantillas.
- Las recetas de Workflows muestran en inglés el título y la descripción originales de la receta.
- En inglés, las cifras con coma decimal dentro de una frase salen con punto (`conPunto` en `frases-servidor.ts`).

## Lo que queda

- Lo que escribe la persona o la IA (nombres de proyectos, chats, guiones) y los ejemplos de texto de las
  invitaciones quedan como están, a propósito.
- Frases con partes que son otras frases (por ejemplo, la lista de motores de Wan2GP en Sistema) quedan en parte en
  español. Algunos pasos del worker que no están en el catálogo, también.
- El inglés de las frases del servidor lo redactó un modelo y se revisó por muestras, no línea por línea.
- La versión web (geeper.vercel.app) es estática: sale siempre en español y no muestra el selector.
