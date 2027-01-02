/**
 * Plantillas de página completa para «Diseñar a mano», como las de Astra o Elementor: se eligen con una
 * vista previa y quedan editables pieza por pieza. Se arman con los datos del negocio; no inventan
 * precios, opiniones, cifras ni horarios: donde falta un dato queda un texto para escribir («Escribe…»,
 * «Tu precio»), que la revisión de antes de publicar avisa. Puro: se prueba sin disco.
 */
import { esc } from "../invitaciones/compilar";
import { contactoDe, contactos } from "./contacto";
import type { IdTipo, Seccion, Web } from "./esquema";
import { PINTORES, type Ctx } from "./secciones";
import { seccionNueva, textoBoton } from "./textos";

export const IDS_PLANTILLA = ["servicios", "restaurante", "producto", "belleza", "portafolio", "evento", "lanzamiento", "enlaces"] as const;
export type IdPlantilla = (typeof IDS_PLANTILLA)[number];

export interface Plantilla {
  id: IdPlantilla;
  nombre: string;
  descripcion: string;
}

export const PLANTILLAS: Record<IdPlantilla, Plantilla> = {
  servicios: { id: "servicios", nombre: "Servicios", descripcion: "Qué haces, cómo trabajas, preguntas y contacto" },
  restaurante: { id: "restaurante", nombre: "Restaurante o café", descripcion: "Portada con foto, la carta, fotos y dónde estás" },
  producto: { id: "producto", nombre: "Un producto", descripcion: "Para vender algo: beneficios, fotos y la oferta" },
  belleza: { id: "belleza", nombre: "Belleza y bienestar", descripcion: "Portada a toda pantalla, servicios con precio y reservas" },
  portafolio: { id: "portafolio", nombre: "Portafolio", descripcion: "Tu nombre en grande y tus trabajos en galería" },
  evento: { id: "evento", nombre: "Evento", descripcion: "Cuenta regresiva, programa, lugar y confirmar asistencia" },
  lanzamiento: { id: "lanzamiento", nombre: "Lanzamiento", descripcion: "«Muy pronto» con cuenta regresiva y aviso" },
  enlaces: { id: "enlaces", nombre: "Tarjeta de enlaces", descripcion: "Una sola pantalla con tus botones, para la bio de tus redes" },
};

/** La que mejor calza con el negocio y lo que quiere lograr. */
export function plantillaRecomendada(web: Web): IdPlantilla {
  if (web.objetivo === "evento") return "evento";
  if (web.objetivo === "lanzamiento") return "lanzamiento";
  if (web.objetivo === "mostrar") return "portafolio";
  const p = web.negocio.preset;
  if (p === "restaurante") return "restaurante";
  if (p === "belleza") return "belleza";
  if (web.objetivo === "vender" || p === "tienda") return "producto";
  if (p === "creador" || p === "personal") return "enlaces";
  if (p === "eventos") return "evento";
  return "servicios";
}

/** Textos de ejemplo que la revisión pide cambiar antes de publicar. */
export const RELLENO = /Escribe aquí|Escribe el|Tu precio|geeper-relleno/;

// Una foto de ejemplo, suave y del color del estilo. Se reconoce por «geeper-relleno».
export const FOTO_RELLENO = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><title>geeper-relleno</title><rect width="400" height="300" fill="#8884"/><circle cx="140" cy="115" r="28" fill="#fff6"/><path d="M0 300 140 170l90 80 60-50 110 100z" fill="#fff5"/></svg>`,
)}`;

/** Fecha de partida de la cuenta regresiva: en 30 días, a las 19:00 (hora de quien visita). */
export function fechaDePartida(ahora = new Date()): string {
  const d = new Date(ahora.getTime() + 30 * 864e5);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T19:00`;
}

export const CSS_CUENTA =
  ".g-cuenta{display:flex;gap:.75rem;flex-wrap:wrap;justify-content:center;margin-block:1.5rem}" +
  ".g-cuenta>div{min-width:4.75rem;padding:.9rem .6rem;background:var(--superficie);color:var(--tinta);border:1px solid var(--borde);border-radius:var(--radio);text-align:center}" +
  ".g-cuenta b{display:block;font:700 clamp(1.8rem,6vw,2.8rem)/1 var(--titulos);font-variant-numeric:tabular-nums}" +
  ".g-cuenta span{font-size:.8rem;color:var(--tenue)}" +
  ".g-cuenta-fin{font:700 clamp(1.4rem,4vw,2rem) var(--titulos)}";

/**
 * La cuenta regresiva. Los números los pone web.js (estilos-css.ts) cada segundo; el editor los pone al
 * cambiar la fecha, así la página no queda en ceros si no hay JavaScript.
 */
export function cuentaRegresiva(fecha: string, alTerminar = "¡Ya empezó!"): string {
  const caja = (u: string, nombre: string) => `<div><b data-u="${u}" data-gjs-editable="false" data-gjs-selectable="false">00</b><span>${nombre}</span></div>`;
  return `<div class="g-cuenta" role="timer" data-cuenta="${esc(fecha)}" data-fin="${esc(alTerminar)}">${caja("d", "días")}${caja("h", "horas")}${caja("m", "minutos")}${caja("s", "segundos")}</div>`;
}

const CSS_COMUN =
  ".g-sobre{color:var(--enlace);font-weight:600;margin-bottom:1rem}" +
  ".g-bajada{color:var(--tenue);font-size:1.2rem;max-width:38rem;margin-block:1.25rem 2rem}" +
  ".g-centro{text-align:center}.g-centro .g-bajada{margin-inline:auto}" +
  ".g-alterna{background:var(--superficie)}" +
  ".g-dos{display:grid;gap:2rem;align-items:center;grid-template-columns:repeat(auto-fit,minmax(min(19rem,100%),1fr))}" +
  ".g-foto{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--radio)}" +
  ".g-galeria{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fill,minmax(min(14rem,100%),1fr))}" +
  ".g-galeria img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:var(--radio)}" +
  ".g-tarjetas{display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr))}" +
  ".g-tarjetas li{background:var(--fondo);border:1px solid var(--borde);border-radius:var(--radio);padding:1.5rem}" +
  ".g-tarjetas p{color:var(--tenue)}" +
  ".g-pasos{counter-reset:paso;display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(14rem,100%),1fr))}" +
  ".g-pasos li{counter-increment:paso}.g-pasos li::before{content:counter(paso,decimal-leading-zero);display:block;font:700 2rem var(--titulos);color:var(--enlace);margin-bottom:.4rem}" +
  ".g-pasos p{color:var(--tenue)}" +
  ".g-carta{max-width:42rem}.g-carta li{display:flex;justify-content:space-between;gap:1rem;border-bottom:1px dashed var(--borde);padding-block:.9rem}" +
  ".g-carta p{color:var(--tenue);font-size:.95rem}.g-precio{font-weight:700;white-space:nowrap}" +
  ".g-portada-grande{min-height:min(88vh,52rem);display:grid;align-items:center}" +
  ".g-portada-foto{min-height:min(88vh,52rem);display:grid;align-items:end;color:#fff;background:linear-gradient(#0000 25%,#000b),var(--foto) center/cover no-repeat}" +
  ".g-portada-foto .g-bajada,.g-portada-foto .g-sobre{color:#fff}" +
  ".g-gigante{font-size:clamp(3rem,13vw,8.5rem);line-height:.95;letter-spacing:-.02em}" +
  ".g-oferta{max-width:30rem;margin-inline:auto;text-align:center;background:var(--fondo);border:1px solid var(--borde);border-radius:var(--radio);padding:clamp(2rem,6vw,3rem) 1.5rem}" +
  ".g-precio-grande{font:700 clamp(2.4rem,8vw,3.6rem) var(--titulos);margin-block:.5rem 1rem}" +
  ".g-mapa{width:100%;height:320px;border:0;border-radius:var(--radio)}" +
  ".g-enlaces{min-height:100vh;display:grid;place-items:center;text-align:center;background:var(--superficie)}" +
  ".g-enlaces .ancho{max-width:26rem}.g-enlaces .boton{display:block;margin-top:.75rem}" +
  ".g-enlaces img{width:96px;height:96px;border-radius:50%;object-fit:cover;margin:0 auto 1rem}" +
  CSS_CUENTA;

interface Datos {
  web: Web;
  ctx: Ctx;
  nombre: string;
  lugar: string;
  bajada: string;
  boton: string;
  /** Fotos de la persona (ya como dirección); si no hay, la de ejemplo. */
  foto: (i: number) => string;
}

const sec = (id: string, clase: string, dentro: string) => `<section id="s-${id}"${clase ? ` class="${clase}"` : ""}><div class="ancho aparece">${dentro}</div></section>`;
const p = (t: string | undefined, clase = "") => (t ? `<p${clase ? ` class="${clase}"` : ""}>${esc(t)}</p>` : "");
const img = (src: string, clase = "", alt = "") => `<img src="${esc(src)}" alt="${esc(alt)}"${clase ? ` class="${clase}"` : ""} loading="lazy">`;

function botonContacto(d: Datos, texto = d.boton, clase = "boton"): string {
  const c = contactoDe(d.web.negocio);
  return `<a class="${clase}" href="${esc(c?.href ?? "#")}" rel="noopener">${esc(texto)}</a>`;
}

/** La sección del tipo pedido: la de la web si ya existe, si no la de partida. */
function propia(web: Web, tipo: IdTipo): Seccion {
  return web.secciones.find((s) => s.tipo === tipo) ?? seccionNueva(tipo, web.negocio, web.objetivo);
}

function menu(d: Datos, enlaces: [string, string][]): string {
  return PINTORES.menu(propia(d.web, "menu"), { ...d.ctx, enlaces: enlaces.map(([id, texto]) => ({ id, texto })) });
}
const pie = (d: Datos) => PINTORES.pie({ ...propia(d.web, "pie"), variante: "columnas" }, d.ctx);
const preguntas = (d: Datos) => PINTORES.preguntas({ ...propia(d.web, "preguntas"), id: "preguntas" }, d.ctx);
const llamado = (d: Datos, variante: "banda" | "tarjeta" = "banda") => PINTORES.llamado({ ...propia(d.web, "llamado"), id: "contacto", variante }, d.ctx);

function mapa(d: Datos): string {
  if (!d.lugar) return "";
  return `<iframe class="g-mapa" title="Mapa de ${esc(d.nombre)}" loading="lazy" src="https://maps.google.com/maps?q=${encodeURIComponent(d.lugar)}&amp;z=15&amp;output=embed"></iframe>`;
}

function tarjetas(items: [string, string][], clase = "g-tarjetas"): string {
  return `<ul class="${clase}">${items.map(([t, x]) => `<li><h3>${esc(t)}</h3>${p(x)}</li>`).join("")}</ul>`;
}

function carta(items: [string, string][]): string {
  return `<ul class="g-carta">${items.map(([t, x]) => `<li><div><h3>${esc(t)}</h3>${p(x)}</div><span class="g-precio">Tu precio</span></li>`).join("")}</ul>`;
}

const galeria = (d: Datos, n: number) => `<div class="g-galeria g-crece">${Array.from({ length: n }, (_, i) => img(d.foto(i + 1))).join("")}</div>`;

function dondeEstamos(d: Datos, titulo = "Dónde estamos"): string {
  if (!d.lugar) return "";
  return sec("donde", "g-alterna", `<div class="g-dos"><div><h2>${esc(titulo)}</h2>${p(d.lugar)}${p("Escribe aquí tu horario de atención.")}${botonContacto(d)}</div>${mapa(d)}</div>`);
}

const ARMAR: Record<IdPlantilla, (d: Datos) => string> = {
  servicios: (d) =>
    [
      menu(d, [["servicios", "Servicios"], ["como", "Cómo trabajamos"], ["preguntas", "Preguntas"]]),
      sec("portada", "g-portada-grande g-centro", `${p(d.lugar, "g-sobre")}<h1>${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}${botonContacto(d)}`),
      sec("servicios", "g-alterna", `<h2>Lo que hacemos</h2>${tarjetas([["Escribe el primer servicio", "Escribe aquí en una o dos líneas qué incluye."], ["Escribe el segundo servicio", "Escribe aquí en una o dos líneas qué incluye."], ["Escribe el tercer servicio", "Escribe aquí en una o dos líneas qué incluye."]])}`),
      sec("como", "", `<h2>Cómo trabajamos</h2>${tarjetas(propia(d.web, "beneficios").datos.items?.map((i) => [i.titulo, i.texto] as [string, string]) ?? [], "g-pasos")}`),
      sec("nosotros", "g-alterna", `<div class="g-dos">${img(d.foto(0), "g-foto")}<div><h2>Quiénes somos</h2>${p(d.web.negocio.descripcion || "Escribe aquí quiénes son y por qué la gente los elige.")}</div></div>`),
      preguntas(d),
      llamado(d),
      pie(d),
    ].join("\n"),

  restaurante: (d) =>
    [
      menu(d, [["carta", "La carta"], ["fotos", "Fotos"], ["donde", "Dónde estamos"]]),
      sec("portada", "", `<div class="g-dos"><div>${p(d.lugar, "g-sobre")}<h1>${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}${botonContacto(d)}</div>${img(d.foto(0), "g-foto", d.nombre)}</div>`),
      sec("carta", "g-alterna", `<h2>La carta</h2>${carta([["Escribe el nombre del plato", "Escribe aquí qué lleva."], ["Escribe el nombre del plato", "Escribe aquí qué lleva."], ["Escribe el nombre del plato", "Escribe aquí qué lleva."], ["Escribe el nombre de la bebida", "Escribe aquí cómo es."]])}`),
      sec("fotos", "", `<h2>Así se ve</h2>${galeria(d, 6)}`),
      dondeEstamos(d),
      llamado(d, "tarjeta"),
      pie(d),
    ].join("\n"),

  producto: (d) =>
    [
      menu(d, [["beneficios", "Por qué"], ["fotos", "Fotos"], ["oferta", "Precio"]]),
      sec("portada", "", `<div class="g-dos"><div><h1>${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}${botonContacto(d)}</div>${img(d.foto(0), "g-foto", d.nombre)}</div>`),
      sec("beneficios", "g-alterna", `<h2>Por qué te va a gustar</h2>${tarjetas([["Escribe el primer beneficio", "Escribe aquí qué gana quien lo compra."], ["Escribe el segundo beneficio", "Escribe aquí qué gana quien lo compra."], ["Escribe el tercer beneficio", "Escribe aquí qué gana quien lo compra."]])}`),
      sec("fotos", "", `<h2>Míralo de cerca</h2>${galeria(d, 3)}`),
      sec("oferta", "g-alterna", `<div class="g-oferta"><h2>${esc(d.nombre)}</h2><p class="g-precio-grande">Tu precio</p>${p("Escribe aquí qué incluye y cómo se entrega.")}${botonContacto(d)}</div>`),
      preguntas(d),
      pie(d),
    ].join("\n"),

  belleza: (d) =>
    [
      menu(d, [["servicios", "Servicios"], ["fotos", "Fotos"], ["donde", "Dónde estamos"]]),
      `<section id="s-portada" class="g-portada-foto" style="--foto:url('${esc(d.foto(0))}')"><div class="ancho aparece">${p(d.lugar, "g-sobre")}<h1>${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}${botonContacto(d, "Reservar")}</div></section>`,
      sec("servicios", "", `<h2>Servicios</h2>${carta([["Escribe el primer servicio", "Escribe aquí cuánto dura y qué incluye."], ["Escribe el segundo servicio", "Escribe aquí cuánto dura y qué incluye."], ["Escribe el tercer servicio", "Escribe aquí cuánto dura y qué incluye."]])}`),
      sec("fotos", "g-alterna", `<h2>Nuestro trabajo</h2>${galeria(d, 6)}`),
      dondeEstamos(d, "Ven a visitarnos"),
      llamado(d),
      pie(d),
    ].join("\n"),

  portafolio: (d) =>
    [
      menu(d, [["trabajos", "Trabajos"], ["sobre-mi", "Sobre mí"], ["contacto", "Contacto"]]),
      sec("portada", "g-portada-grande", `${p(d.lugar, "g-sobre")}<h1 class="g-gigante">${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}`),
      sec("trabajos", "", `<h2>Trabajos</h2>${galeria(d, 9)}`),
      sec("sobre-mi", "g-alterna", `<div class="g-dos">${img(d.foto(10), "g-foto")}<div><h2>Sobre mí</h2>${p(d.web.negocio.descripcion || "Escribe aquí quién eres, qué haces y con quién te gusta trabajar.")}${botonContacto(d)}</div></div>`),
      llamado(d, "tarjeta"),
      pie(d),
    ].join("\n"),

  evento: (d) =>
    [
      menu(d, [["programa", "Programa"], ["lugar", "Lugar"], ["contacto", "Confirmar"]]),
      sec("portada", "g-portada-grande g-centro", `<p class="g-sobre">Te invitamos</p><h1>${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}${cuentaRegresiva(fechaDePartida())}${botonContacto(d, "Confirmar asistencia")}`),
      sec("programa", "g-alterna", `<h2>Programa</h2>${carta([["Escribe la primera actividad", "Escribe aquí de qué se trata."], ["Escribe la segunda actividad", "Escribe aquí de qué se trata."], ["Escribe la tercera actividad", "Escribe aquí de qué se trata."]]).replaceAll("Tu precio", "Escribe aquí la hora")}`),
      d.lugar ? sec("lugar", "", `<div class="g-dos"><div><h2>El lugar</h2>${p(d.lugar)}${p("Escribe aquí cómo llegar y dónde parquear.")}</div>${mapa(d)}</div>`) : "",
      llamado(d),
      pie(d),
    ].join("\n"),

  lanzamiento: (d) =>
    [
      sec("portada", "g-portada-grande g-centro", `<p class="g-sobre">Muy pronto</p><h1>${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}${cuentaRegresiva(fechaDePartida(), "¡Ya está aquí!")}${botonContacto(d, "Avísame cuando salga")}`),
      sec("novedades", "g-alterna", `<h2>Lo que viene</h2>${tarjetas([["Escribe la primera novedad", "Escribe aquí en una línea."], ["Escribe la segunda novedad", "Escribe aquí en una línea."], ["Escribe la tercera novedad", "Escribe aquí en una línea."]])}`),
      pie(d),
    ].join("\n"),

  enlaces: (d) => {
    const n = d.web.negocio;
    const logo = n.logo ? d.ctx.medio(n.logo) : null;
    const botones = contactos(n).map((c) => `<a class="boton" href="${esc(c.href)}" rel="noopener">${esc(c.texto === "WhatsApp" ? "Escríbenos por WhatsApp" : c.texto)}</a>`);
    return `<section id="s-enlaces" class="g-enlaces"><div class="ancho aparece">${img(logo ?? d.foto(0), "", n.nombre)}<h1>${esc(d.nombre)}</h1>${p(d.bajada, "g-bajada")}${
      botones.length ? botones.join("") : `<a class="boton" href="#">Escribe aquí tu primer enlace</a>`
    }</div></section>`;
  },
};

/** El HTML y el CSS de la plantilla para esta web, listos para el editor. */
export function armarPlantilla(id: IdPlantilla, web: Web, medio: Ctx["medio"], fotos: string[] = []): { html: string; css: string } {
  const n = web.negocio;
  const portada = propia(web, "portada").datos;
  const d: Datos = {
    web,
    ctx: { web, medio, enlaces: [] },
    nombre: portada.titulo || n.nombre,
    lugar: [n.direccion, n.ciudad].filter(Boolean).join(", "),
    bajada: portada.texto || n.descripcion || "Escribe aquí en una frase qué haces y para quién.",
    boton: portada.boton || textoBoton(web.objetivo, !!n.whatsapp),
    foto: (i) => fotos[i % Math.max(fotos.length, 1)] ?? FOTO_RELLENO,
  };
  return { html: `<div id="arriba"></div>\n${ARMAR[id](d)}`, css: CSS_COMUN };
}

/** Para el panel del editor: nombre, para qué sirve y cuál conviene. */
export function listaPlantillas(web: Web) {
  const rec = plantillaRecomendada(web);
  return IDS_PLANTILLA.map((id) => ({ ...PLANTILLAS[id], recomendada: id === rec }));
}
