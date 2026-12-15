# Plan: sección «Webs» (crear páginas web con lo que Geeper ya tiene) (2026-12-10)

Para el dueño y para el agente que lo implemente. Origen: pedido del dueño más un carrusel con 8 sitios
de referencia. Antes de implementar lee `CLAUDE.md`.

## Objetivo

La persona entra en «Webs», dice para qué quiere la página y en pocos minutos tiene una web de su
negocio, animada, que se ve bien en el teléfono, que puede cambiar sin saber de código y publicar gratis.

## La decisión principal

**La IA no escribe el código de la página: elige y rellena.** Geeper tiene su propio catálogo de
secciones, y un compilador convierte `web.json` en HTML, CSS y un poco de JavaScript. Es lo mismo que ya
hacen `geeper.json` con los videos y las invitaciones con su `.zip`.

- Con modelos locales, el código libre sale irregular y se rompe en el teléfono. Elegir entre variantes
  probadas y escribir textos cortos con esquema Zod (`pedirJson`) sí lo hacen bien.
- Todo queda editable («otra versión de esta sección») y se puede revisar con pruebas.
- Se ve una vista previa sin usar la tarjeta.

El costo: no salen diseños arbitrarios. Para eso está la fase 7, opcional y aparte.

## Qué se toma de cada sitio del carrusel

Son referencias para saber **qué piezas y variantes existen**. Los diseños los escribe Geeper: no se
guardan capturas, no se extrae contenido y no se usan sus servicios de pago.

| Sitio | Qué ofrece (revisado hoy) | Qué entra en Geeper |
|---|---|---|
| motionsites.ai | Prompts y código de webs animadas, de pago (desde 129 US$ por 3 meses) | Portadas con movimiento y 3D; estilos completos con nombre. Quien compre un prompt puede pegarlo (fase 3) |
| navbar.gallery | Capturas de menús | Menús: simple, centrado, flotante, pantalla completa, desplegable, franja de aviso |
| footer.design | Capturas de pies de página | Pies: mínimo, columnas, letra gigante, con llamado final, con mapa |
| cta.gallery | Capturas de llamados a la acción | WhatsApp, botón, formulario, boletín, precios, descarga, ventana emergente |
| 404s.design | Capturas de páginas de error | `404.html` propia de cada estilo |
| unsection.com | Capturas de secciones (gratis limitado, Pro 9 US$/mes) | Portada, beneficios, galería, cómo funciona, precios, opiniones, preguntas, equipo, logos, contacto |
| bentogrids.com | No se pudo leer (la página no cargó el contenido) | Sección «mosaico» con 4 o 5 distribuciones propias |
| 60fps.design | Clips de microanimaciones de apps (su MCP cuesta 29 US$/mes) | Aparecer al bajar, botones que responden, contadores, tarjetas que se levantan, cambios suaves |

Los términos que pude leer (motionsites, unsection, 60fps, 404s) dicen que los diseños son de sus dueños,
y los tres primeros prohíben la extracción automática o la copia en masa. navbar.gallery, footer.design y
cta.gallery no publican términos: se tratan igual, sólo como inspiración.

## Lo que Geeper ya tiene y se reutiliza

| Necesidad | Pieza |
|---|---|
| Datos del negocio | `negocios.ts`, `perfil.ts`, `negocio-desde-link.ts` (web o GitHub, sin IA) |
| Colores, letras y logo desde su web | `marca-web.ts`, `paleta.ts`, `colores-marca.ts` (contraste) |
| Letras sin internet | `fuentes-letra.ts` y `public/fuentes` (OFL) |
| Logo en vector | `vectorcraft.ts` |
| Escribir textos | `llm-local.ts`, `nemotron.ts`, `claude-texto.ts`, selector `modelos-ia-tareas.ts` |
| Imágenes | Z-Image y Qwen Image Edit (`imagen-escena.ts`), «Mis archivos», fotos y fondos de Poly Haven (CC0) |
| Video de portada | «Animar» (`wan2gp.ts`), Escenas 3D, videos ya hechos en Geeper |
| Objeto 3D que gira al bajar | `sculta.ts` + Blender (se hornea a imágenes) |
| Descargar `.zip` y formulario | Patrón de `src/lib/invitaciones/` (`google.ts` para Formularios) |
| Revisión automática | `navegador.ts` (Chrome sin ventana) |
| Video para promocionar la web | `demo-web.ts` |
| Créditos y licencias | `creditos.ts`, `licencias.ts` |

## Lo que ve la persona

Menú «Crear» → **Webs** (`/webs`, `destinos.ts`). Lista de sus webs y botón «Nueva web». Un paso a la vez:

1. **¿Para qué es?** Su negocio ya puesto; o pega un enlace; o lo cuenta con sus palabras. Objetivo:
   que me escriban, vender algo, mostrar trabajos, anunciar un lanzamiento, un evento.
2. **Elige un estilo.** Tres vistas previas reales con su nombre, colores y logo. Una marcada como
   recomendada.
3. **Revisa y cambia.** Vista de teléfono y computadora. En cada sección: «Otra versión», «Cambiar
   texto», «Subir», «Bajar», «Quitar». Abajo, «Agregar sección».
4. **Dale imagen.** Sus fotos, o «Crear con IA» (usa la tarjeta; sólo al pulsar).
5. **Revisa y publica.** Lista corta de lo que falta, «Descargar» y guía de 3 pasos.

## Formato y archivos

- Datos en `<datos>/webs/<id>/`: `web.json` (fuente de verdad), `historial/`, `medios/`, `sitio/`
  (compilado) y `sitio.zip`. Como juegos e invitaciones: **sin cambios en Prisma**.
- `web.json`: `{ version, negocio, objetivo, estilo: {tema, letras, movimiento}, secciones: [{ id, tipo,
  variante, datos }], seo, publicacion }`. Campos nuevos siempre opcionales; `version` es
  obligatoria y `migrar.ts` actualiza las webs viejas al abrirlas (con copia en `historial/` y prueba).
- Código en `src/lib/webs/`: `esquema.ts`, `catalogo.ts`, `compilar.ts`, `secciones/`, `textos.ts`,
  `medios.ts`, `revisar.ts`, `trabajos.ts`. Interfaz en `src/app/webs/` y `src/components/webs.tsx`; API en
  `src/app/api/webs/`.
- Trabajos nuevos en `cola.ts`: `web.textos` y `web.medios` (fila `tarjeta`), `web.revisar` (sin tarjeta).
- El sitio compilado no depende de nada externo: sin CDN, sin framework, sin rastreadores.
- Animación con CSS e `IntersectionObserver`, siempre con `prefers-reduced-motion`. **Sin GSAP en las webs
  generadas**: su licencia gratuita limita las herramientas que crean animaciones sin código, y no hace
  falta para estos efectos.

## Reglas de contenido y seguridad

- **No inventar** opiniones, cifras, premios, precios ni logos de clientes. Esas secciones sólo aparecen
  si la persona da los datos; si no, quedan fuera (nunca con texto de relleno al publicar).
- Teléfono, correo y dirección los pone el compilador; no van en el pedido a la IA.
- Todo texto se escapa al compilar. Lo leído de un enlace es dato, nunca instrucción.
- La vista previa va en un `iframe` con `sandbox`. `archivos-servibles.ts` admite sólo `webs/*/sitio` y
  `webs/*/medios`.
- Formularios sin servidor: WhatsApp, correo o Formularios de Google.
- Si la IA falla o está apagada, cada sección sale con un texto base hecho con los datos del negocio, y se
  avisa. Nunca queda una sección rota ni se bloquea el paso.

## Fases

Cada fase funciona sola y se prueba sin tarjeta (salvo lo marcado). Como se edita en «Geeper en vivo», la
sección no entra al menú hasta la fase 1.

| Fase | Qué incluye | Esfuerzo | Está lista cuando |
|---|---|---|---|
| 0. Base | Esquema, compilador, 1 estilo, 6 secciones (menú, portada, beneficios, preguntas, llamado, pie), `.zip`; más las dos piezas más difíciles (menú a pantalla completa y objeto que gira al bajar, con imágenes de muestra) para probar que el formato aguanta | Medio | Una prueba compila un `web.json` y el Chrome sin ventana no da errores a 390 y 1440 px |
| 1. La sección | `/webs`, los pasos 1 a 3 y 5, textos desde el negocio, historial | Medio | Se crea y descarga una web sin usar IA ni tarjeta |
| 2. Catálogo | Todas las secciones y variantes de la tabla, mosaico, 404, microanimaciones, 6 estilos | Alto | Cada variante tiene prueba y captura en teléfono |
| 3. Textos con IA | Tarea `web` en el selector (por sección, con Zod), «Sugiéreme», «Pídele un cambio», «Pegar un estilo o prompt» (se traduce a las opciones de `web.json`) | Medio | Con la IA apagada todo sigue funcionando |
| 4. Imagen y movimiento | Fotos propias, Z-Image, portada en video corto, tus videos, Poly Haven, objeto 3D que gira al bajar | Alto (tarjeta) | Cada medio tiene imagen fija de respaldo y crédito |
| 5. Revisar y publicar | Contraste, desbordes, enlaces, textos alternativos, peso; título, imagen para compartir, favicon, `sitemap.xml`, datos del negocio para buscadores (detalle abajo); guía de publicación; ofrecer la dirección como enlace del negocio | Medio | La web de ejemplo pasa la revisión |
| 6. Conexiones | «Haz un video de mi web» (con la web ya publicada), página para una campaña de Anuncios, Geeper en la web | Medio | Se llega desde cada lado con un botón |
| 7. Diseño libre (opcional) — **hecho a mano, no por IA: «Diseñar a mano» con GrapesJS (`DECISIONES.md` §71)**; el agente que escribe código sigue pendiente | Un agente (Claude con tu suscripción o local) escribe el código en una carpeta aislada, como en Juegos | Alto | La decide el dueño al terminar la fase 5 |

**Primera entrega útil: fases 0 y 1.** Luego 2 y 5 (calidad), después 3, 4 y 6.

Antes de la fase 2, usa las skills `unslop`, `responsive-ui` y `emil-design-eng` para fijar las reglas
visuales del catálogo (sin degradados genéricos, un elemento destacado por pantalla, poco movimiento).

La web se puede descargar siempre con imágenes fijas. El video de portada y el objeto 3D se hacen aparte,
en la cola, y entran en la página cuando terminan: nadie espera a la tarjeta para tener su web.

### Presupuestos que revisa `revisar.ts`

- Primera carga bajo 1,5 MB (sin contar video, que carga después). Video de portada de 6 s y hasta 3 MB.
- Objeto 3D: hasta 48 imágenes WebP, cargadas al acercarse; en teléfonos lentos, una sola.
- Sin desplazamiento horizontal a 390 px. Contraste AA. Se lee sin JavaScript.

### Buscadores: qué comprueba además `revisar.ts` (fase 5)

En palabras simples y sin servicios externos. No se instala `claude-seo` ni se suman dependencias.

- Un solo título principal (`h1`) y una descripción para buscadores, sin repetir textos entre la portada y
  la 404.
- El nombre del negocio y, si tiene, la ciudad en el título o en la descripción.
- `robots.txt` que no bloquee. El enlace canónico y `sitemap.xml`, sólo cuando se sepa la dirección
  publicada.
- Datos estructurados de negocio local sólo con lo que dio la persona: sin horarios, precios ni opiniones
  inventados.

### Después de publicar: el enlace del negocio

Cuando la web esté publicada, ofrece guardar su dirección como enlace del negocio. **Pregunta antes y nunca
lo cambies solo:** puede que ahí tenga su WhatsApp. Las publicaciones y los mensajes a clientes usan ese
enlace.

## Riesgos

| Riesgo | Cómo se cubre |
|---|---|
| Todas las webs se parecen | Estilos muy distintos entre sí, colores y letras del negocio, imágenes propias; capturas lado a lado en la fase 2 |
| El catálogo crece sin fin | Cada variante entra con prueba y captura; empezar con 2 o 3 por tipo |
| El modelo local escribe de más | Un pedido por sección con largos máximos en el esquema |
| La tarjeta cuelga la PC | Sólo por la cola, un trabajo a la vez, nunca se reintenta solo; la web se puede terminar sin ella |
| Otra sesión edita el repo | `git status` y `test -e` antes de crear; commits chicos y sólo lo propio |

## Fuera de este plan

Tienda con cobro, cuentas de usuarios, base de datos, blog con panel, dominios propios y hosting de Geeper.
Cualquiera necesita servidor o dinero: se propone aparte con su costo.

## Decisiones pendientes del dueño (con lo que se asume si no contesta)

1. **Una página o varias.** Se asume una página con secciones, más 404 y privacidad.
2. **Publicar.** Se asume `.zip` y guía gratis (como invitaciones). Publicar con un clic, después.
3. **Formulario que llegue al correo.** Haría falta un servicio de terceros con plan gratis limitado y una
   cuenta tuya (por ejemplo Formspree). Se asume que no: WhatsApp, correo o Formularios de Google.
4. **Diseño libre (fase 7).** Se asume que no hasta ver las fases 0 a 5.

Al implementar, anota en `docs/DECISIONES.md` la decisión principal y la de no usar GSAP.
