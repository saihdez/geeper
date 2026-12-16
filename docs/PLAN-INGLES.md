# Plan: Geeper en inglés (issue #9)

Estado: **aprobado** (2026-12-16). **I0 hecha**; sigue I1.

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
