# Auditoría: Geeper como equipo de marketing completo (2026-12-16)

> **Meta del dueño:** que desde Geeper se configuren varios negocios, cada uno con su estilo y sus objetivos, y
> que Geeper haga sus campañas promocionales para vender todos sus productos, de forma automatizada y óptima.
> Más adelante, que también atienda a clientes de Farol que pidan campañas o una web propia.
>
> Complementa `docs/PLAN-MARKETING.md` (2026-12-10), que sigue valiendo para lo que dice. En particular, las
> decisiones de §1 se mantienen: no se buscan clientes con scraping, Geeper no envía correos y no se publica en X
> ni en LinkedIn por API. Reglas del repo: `CLAUDE.md` (US$0, la GPU sólo por la cola, la IA sólo al pulsar).

## Estado (2026-12-16, misma fecha)

Hechas las fases M1 a M5 y la parte de M6 que depende sólo de Geeper (detalle en `docs/ANUNCIOS.md` §14):

| | Qué quedó |
|---|---|
| M1 | Marketing por negocio (catálogo, cuentas, web, quién); «¿De qué negocio es?» en el brief; filtro de negocio en el calendario |
| M2 | «Hazla toda» con prioridad por fecha; «Aprueba la semana»; el worker publica lo aprobado a su hora |
| M3 | UTM en cada publicación; reporte «Cómo le va» por negocio y mes |
| M4 | Plan (por semana, redes, hora, temas) y metas; «Crear la campaña del mes» |
| M5 | La web del negocio como destino; publicar en Netlify con un botón (con `GEEPER_NETLIFY_TOKEN`) |
| M6 | Datos de cliente (contacto, espacio en Farol, estado, servicios); página «Para el cliente» para aprobar sin entrar a Geeper |

Farol, Booka y Delfín quedaron creados en «Mis negocios» con su catálogo, sus temas y sus redes. Les faltan
cuentas conectadas y metas, y a Delfín su enlace. **Sigue pendiente**, porque necesita tocar otros repos o
decisiones del dueño (§5): `results/v1`, `requests/v1` (C2), cobro y alcance del servicio (C6), cuentas de
clientes con apps aprobadas (C5) y pauta pagada (N10).

## 0. Veredicto

Geeper ya hace bien el trabajo de **producir**: ideas, guiones, videos, revisión, publicar y programar en
4 redes, plantillas de campaña con su calendario, «Mis negocios» con un estilo para cada uno y webs. Lo que le
falta para ser un **equipo** son cuatro cosas:

1. **El negocio no es el eje.** Las campañas se atan a uno de tres productos fijos (Farol, Booka, Delfín) y no a
   un negocio de «Mis negocios». Por eso no hay forma de decir «todas las campañas, cuentas, webs y cifras de
   este negocio».
2. **No hay piloto automático.** Cada idea se genera, se prepara y se publica con un clic aparte, y el plan del
   calendario nunca se convierte en publicaciones programadas.
3. **La medición no cierra el ciclo.** Hay vistas y me gusta orgánicos, pero no clics, ventas ni reservas. La
   comparación de variantes se llena a mano.
4. **No existe el concepto de cliente.** No hay pedidos que lleguen desde Farol, aprobación del cliente,
   cuentas por cliente ni cobro.

## 1. Lo que ya hay, puesto como un equipo de marketing

| Puesto | Lo que hace Geeper hoy | Nivel |
|---|---|---|
| Estratega | Tu negocio (`perfil.ts`), «Antes de lanzar» (founder-skill), objetivo y público por campaña | Medio: no hay metas por negocio |
| Creativo y copy | Ideas con IA, ganchos, variantes, «Mira qué le funciona a otros», lo real del producto (content/v1) | Bueno |
| Diseño y edición | Videos, avatares, clips, 3D, workflows, invitaciones, juegos; estilo de canal por negocio (`estilo-negocio.ts`) | Muy bueno |
| Revisión y calidad | Revisión de afirmaciones, QC de sonido, color y subtítulos | Muy bueno |
| Community manager | Publicar y programar en YouTube, TikTok, Instagram y Facebook; calendario por campaña; calendario general (`/anuncios/calendario`) | Bueno, pero manual |
| Media buyer (pauta pagada) | «Exportar» para subir a mano | **No hay** |
| Analista | Cifras orgánicas cada 6 h, «Qué videos sirven», «Comparar» con números a mano | Medio |
| Web | Webs con GrapesJS e IA; se publican descargando un ZIP y arrastrándolo a Netlify Drop | Medio: fuera del ciclo |
| Jefe de proyecto | «Tu semana», asistente con «manos», tareas programadas de ShadyAI | Medio |
| Ejecutivo de cuentas (clientes) | `paquetes/clientes.ts` (tipos de negocio para plantillas) | **No hay** |

## 2. Brechas para que Geeper maneje varios negocios (lo que bloquea la meta)

**N1. La campaña pertenece a un negocio.** Hoy `brief.productoDimerso` sólo admite `farol | booka | delfin`
(`anuncios/esquema.ts`) y `brief.marca` es texto libre. Propuesta: sumar `brief.negocioId` (opcional, con
valor por defecto), que tome el estilo, la voz, las redes, el enlace y los datos de ese negocio. Farol, Booka y
Delfín pasan a ser negocios de «Mis negocios» con su slug de la consola. Así el calendario general, «Qué videos
sirven», «Tu semana» y el resumen de la consola filtran por negocio. Es un cambio de esquema que sólo suma.

**N2. Un catálogo de productos por negocio.** Hoy los «datos de tu negocio» (`memoria.ts`) son sueltos: precio,
oferta, lo que haces. Para «vender todos los productos» hace falta una lista con nombre, precio, enlace, foto,
para quién es y afirmaciones con su prueba. Con eso una campaña puede ser de un producto, de varios, o «siempre
activa», rotando los productos en el calendario. Para Farol, Booka y Delfín este catálogo ya lo trae content/v1.

**N3. Metas y plan por negocio.** No hay dónde decir «este trimestre quiero 40 reservas al mes», ni la
frecuencia, los pilares de contenido o el presupuesto. Propuesta: un «Plan de marketing» por negocio (metas,
público, pilares, cuántas publicaciones por semana y por red) del que salgan las campañas (`paquetes/` ya
arma una campaña desde una plantilla; aquí se armaría desde el plan). Las metas se miden contra N7.

**N4. Las cuentas de redes de cada negocio.** `Cuenta` tiene `plantilla` (estilo), pero no tiene negocio. Con
varios negocios hay que elegir la cuenta a mano cada vez. Propuesta: `Cuenta.negocioId` opcional (una columna
que sólo suma); al publicar desde una campaña quedan elegidas las cuentas de su negocio.

**N5. Piloto automático de campaña.** Hoy son clics sueltos por idea: generar, preparar, variantes
(`api/anuncios/[id]/accion`). El plan del calendario no crea publicaciones (`ANUNCIOS.md` §12). Propuesta, sin
romper «la IA sólo al pulsar»:

- «Hazla toda» en una campaña: con un sí de la persona, genera los videos que faltan uno tras otro por la fila
  de la GPU, los revisa y deja lista la semana.
- «Revisa y aprueba la semana»: una sola pantalla con los videos listos. Al aprobar, se crean las
  publicaciones programadas en la fecha y hora del calendario, en las cuentas del negocio (N4).
- Los trabajos que se interrumpan no se reintentan solos. Lo que falle queda en «Tu semana».
- Más adelante, una tarea programada semanal (el motor de `shady/programadas`) que proponga la semana de
  cada negocio. Propone; no genera sin el sí.

**N6. Prioridad en la fila con varios negocios.** Es una GPU y un trabajo a la vez. Con muchos negocios, la
fila tiene que ordenarse por la fecha de publicación más cercana y avisar cuándo una semana no cabe («esta
semana hay 14 videos y caben 9»).

**N7. Medición que cierra el ciclo.**

- Clics: generar enlaces con `utm_source / utm_campaign / utm_content` por pieza. `invitaciones/enlaces.ts`
  ya lo hace para las invitaciones; en Anuncios no.
- Retención y CTR por las APIs oficiales de cada red: es el D2 de `BRECHAS.md`.
- Conversiones desde los productos: un contrato nuevo `results/v1` por la consola, por el que Booka devuelve
  reservas, Farol ventas y Delfín conversaciones, contadas por `utm_campaign`. Se llenaría solo «Comparar»,
  que hoy va a mano. Siempre todo por API; ningún producto lee la base de otro.

**N8. Reporte por negocio.** «Tu semana en números» ya está planeado (`PLAN-MARKETING.md` F3). Falta un
reporte por negocio y por mes, para ver o mandar: qué se publicó, qué funcionó, cómo van las metas y qué
toca después.

**N9. La web dentro del ciclo.** Hoy la web se descarga y se sube a mano a Netlify Drop, no está atada al
negocio, la campaña no la usa como destino y no se mide. Propuesta: una web por negocio como destino de
sus campañas, con UTM, el formulario llevando a WhatsApp (o a Delfín) y publicación con un botón en un
hosting gratis del equipo (Vercel o Cloudflare Pages por API, con dominio propio opcional). El costo es
US$0 dentro del plan gratis; hay que confirmar los límites antes.

**N10. Pauta pagada (media buyer).** No hay integración con Meta Ads, TikTok Ads ni Google Ads. Usar sus APIs
no cuesta, pero lanzar anuncios gasta dinero del negocio y exige revisión de la app. Lo mínimo que se propone:
exportar un paquete listo para cada administrador de anuncios y **leer** los resultados de la pauta por API,
sólo lectura, para que entren en N7. Lanzar pauta desde Geeper lo decide el dueño.

## 3. Brechas para atender a clientes de Farol

**C1. El cliente como negocio.** Que un negocio de «Mis negocios» pueda ser de un cliente: a quién
pertenece, su espacio en Farol (id del tenant), su estado (prospecto, activo, pausado) y qué se le hace
(campañas, web). Sus campañas, cuentas, webs y reportes cuelgan de él (N1, N4, N8, N9).

**C2. Pedidos que llegan desde Farol.** El cliente pide en Farol «quiero una campaña» o «quiero una web». Ese
pedido le llega a Geeper por un contrato nuevo `requests/v1` a través de la consola, con la misma firma
`console-sig-v1`, y aparece en Geeper como encargo nuevo. Geeper no lee la base de Farol.

**C3. Lo real del cliente.** content/v1 hoy sirve para los productos de Dimerso. Habría que extenderlo a
«contenido del cliente» desde Farol (catálogo, precios, horarios), con permiso del cliente, para que sus
campañas no inventen nada (`INTEGRACIONES.md` §3).

**C4. Aprobación del cliente.** El cliente tiene que ver la vista previa de sus videos y de su web, y
aprobar o comentar, sin entrar al motor. Geeper en la web es sólo para el dueño (clave Bearer). Falta un
enlace de revisión de sólo lectura, que la consola o Farol muestren en el portal del cliente.

**C5. Las cuentas del cliente.** El cliente conecta sus redes (OAuth) y sus tokens quedan cifrados en la PC
(`redes/cifrado.ts`). Requiere que las apps de Meta y TikTok estén aprobadas para cuentas que no son de
prueba (`PUBLICAR.md`).

**C6. Alcance y cobro.** Qué incluye cada servicio y cuánto se cobra: es una decisión del dueño, y se factura
desde Farol. Geeper sólo tendría que contar el trabajo hecho por cliente (videos, horas de GPU, webs) para
el reporte y la factura.

**C7. Datos de clientes reales.** Quedan en la PC, con respaldo y con la opción de borrar todo lo de un
cliente cuando lo pida. Nunca van a IAs externas: sólo la IA local (regla vigente). Hay que revisar qué
llamadas de IA de Geeper salen de la PC cuando el negocio es de un cliente.

**C8. Capacidad.** Una PC con una GPU es el límite real. Antes de vender el servicio conviene medir cuántos
videos por semana salen de verdad y cuántos clientes caben.

## 4. Orden recomendado

| Fase | Qué | Por qué en este orden |
|---|---|---|
| M1 | N1 negocio como eje, N4 cuentas por negocio, N2 catálogo | Todo lo demás cuelga de esto; son cambios que sólo suman |
| M2 | N5 piloto («Hazla toda» y «Aprueba la semana») y N6 prioridad en la fila | Es lo que convierte a Geeper en un equipo y no en una herramienta |
| M3 | N7 UTM y `results/v1`, y N8 reporte por negocio | Sin medición, lo «óptimo» es adivinar |
| M4 | N3 plan y metas por negocio | Usa las cifras de M3 para proponer la siguiente campaña |
| M5 | N9 web en el ciclo | Destino medible para las campañas |
| M6 | C1–C8 clientes de Farol | Necesita M1–M5 funcionando con los negocios propios primero |
| Aparte | N10 pauta pagada | Cuando el dueño decida gastar en anuncios |

## 5. Decisiones que son del dueño

1. **Farol, Booka y Delfín como negocios de «Mis negocios».** ¿Se pasan, y se mantiene `productoDimerso`
   sólo como el slug que viaja a la consola?
2. **Piloto.** ¿Hasta dónde llega? La propuesta es que genere con un sí por campaña y publique sólo lo
   aprobado en «Aprueba la semana».
3. **`results/v1`.** ¿Booka, Farol y Delfín devuelven conversiones por UTM? Hay que tocar cada producto.
4. **Hosting de las webs.** ¿Vercel o Cloudflare Pages, dentro del plan gratis? ¿Dominios de los clientes?
5. **Pauta pagada.** ¿Sólo exportar y leer resultados, o también lanzar desde Geeper?
6. **Clientes de Farol.** Qué se ofrece, cuánto se cobra y desde cuándo. Y si el cliente aprueba en el portal
   de Farol o en uno propio.
