/**
 * Un pintor por tipo de sección. Todo texto de la persona pasa por `esc`; los enlaces llegan armados
 * desde contacto.ts. Una sección sin lo necesario no se pinta (devuelve "").
 */
import { esc } from "../../invitaciones/compilar";
import { contactoDe, contactos } from "../contacto";
import type { IdTipo, Item, Seccion, Web } from "../esquema";
import { anchoNombre } from "../variantes";

export interface Ctx {
  web: Web;
  /** Dirección de un archivo de `medios/` (ruta relativa o `data:`); null si no está. */
  medio: (nombre: string) => string | null;
  /** Enlaces del menú: las secciones que sí salieron. */
  enlaces: { id: string; texto: string }[];
  /** La sección que sigue a la portada, para el botón «Conoce más». */
  siguiente?: string;
}

type Pintor = (s: Seccion, c: Ctx) => string;

const ancla = (id: string) => `s-${id}`;
const parrafo = (t: string | undefined, clase = "") => (t ? `<p${clase ? ` class="${clase}"` : ""}>${esc(t)}</p>` : "");

function boton(texto: string | undefined, c: Ctx, clase = "boton"): string {
  const destino = contactoDe(c.web.negocio);
  return texto && destino ? `<a class="${clase}" href="${esc(destino.href)}" rel="noopener">${esc(texto)}</a>` : "";
}

function marca(c: Ctx): string {
  const { logo, nombre } = c.web.negocio;
  const src = logo ? c.medio(logo) : null;
  // Un logo a lo ancho ya trae el nombre escrito.
  if (src && /^logo-ancho\./.test(logo ?? "")) return `<a class="marca marca-ancha" href="#arriba"><img src="${src}" alt="${esc(nombre)}"></a>`;
  return `<a class="marca" href="#arriba">${src ? `<img src="${src}" alt="" width="40" height="40">` : ""}<span>${esc(nombre)}</span></a>`;
}

const claseFondo = (s: Seccion) => (s.fondo && s.fondo !== "base" ? ` f-${s.fondo}` : "");
const envolver = (s: Seccion, clase: string, dentro: string, detras = "") => `<section id="${ancla(s.id)}" class="sec ${clase}${claseFondo(s)}">${detras}<div class="ancho">${dentro}</div></section>`;
const caja = (s: Seccion, clase: string, dentro: string, detras = "") => envolver(s, clase, `<div class="aparece">${dentro}</div>`, detras);

/** El encabezado de una sección: texto pequeño, título grande y bajada. */
const cabeza = ({ datos: d }: Seccion, titulo = "") =>
  `<div class="cab">${parrafo(d.sobretitulo, "ojo")}${d.titulo || titulo ? `<h2>${esc(d.titulo || titulo)}</h2>` : ""}${parrafo(d.texto, "bajada")}</div>`;

/** Puntos cortos como etiquetas; frases enteras, como lista. */
const claseCorta = (lista: string[] | undefined) => ((lista ?? []).join("").length > 30 * (lista?.length ?? 0) ? "incluye" : "etiquetas");
const puntos = (lista: string[] | undefined, clase: string) => (lista?.length ? `<ul class="${clase}">${lista.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");

function foto(nombre: string | undefined, c: Ctx, alt: string, primera = false): string {
  const src = nombre ? c.medio(nombre) : null;
  return src ? `<div class="foto"><img src="${src}" alt="${esc(alt)}"${primera ? "" : ' loading="lazy"'}></div>` : "";
}

const menu: Pintor = (s, c) => {
  const franja = parrafo(s.datos.sobretitulo, "franja");
  const centrado = s.variante === "centrado";
  // Centrado: el nombre va al medio y a su izquierda no caben más de tres.
  const lista = c.enlaces.slice(0, centrado ? 3 : undefined).map((e) => `<a href="#${ancla(e.id)}">${esc(e.texto)}</a>`).join("");
  const pantalla = s.variante === "pantalla";
  if (!pantalla) {
    const nav = lista ? `<nav id="enlaces" aria-label="Secciones">${lista}</nav>` : "";
    const abrir = lista ? `<button type="button" class="abrir" aria-expanded="false" aria-controls="enlaces">Menú</button>` : "";
    return `${franja}<header id="${ancla(s.id)}" class="menu menu-${centrado || s.variante === "flotante" ? s.variante : "simple"} menu-plegable"><div class="ancho fila">${centrado ? nav + marca(c) : marca(c) + nav}${boton(s.datos.boton, c, "boton chico")}${abrir}</div></header>`;
  }
  return `${franja}<header id="${ancla(s.id)}" class="menu menu-pantalla"><div class="ancho fila">${marca(c)}<button type="button" class="abrir" aria-expanded="false" aria-controls="enlaces">Menú</button><nav id="enlaces" aria-label="Secciones">${lista}${boton(s.datos.boton, c, "boton chico")}</nav></div></header>`;
};

const portada: Pintor = (s, c) => {
  const d = s.datos;
  const titulo = d.titulo || c.web.negocio.nombre;
  const imagen = foto(d.imagenes?.[0], c, titulo, true) || (d.dibujo && !d.telon ? `<div class="foto dibujo" data-dibujo="${d.dibujo}" aria-hidden="true"></div>` : "");
  const seguir = c.siguiente ? `<a class="boton hueco" href="#${ancla(c.siguiente)}">Conoce más</a>` : "";
  const telon = d.telon ? c.medio(d.telon) : null;
  return caja(
    s,
    `portada${telon ? " con-telon" : ""} portada-${s.variante === "lateral" ? "lateral" : "centrada"}${s.variante === "luz" && !telon ? " portada-luz" : ""}${imagen ? " con-foto" : ""}`,
    `<div class="dicho">${parrafo(d.sobretitulo, "sobretitulo ojo")}<h1${titulo.length > 48 ? ' class="largo"' : ""}>${esc(titulo)}</h1>${parrafo(d.texto, "bajada")}<div class="botones">${boton(d.boton, c)}${seguir}</div></div>${imagen}`,
    telon ? `<img class="telon" src="${telon}" alt="">` : "",
  );
};

const objeto: Pintor = (s, c) => {
  const urls = (s.datos.imagenes ?? []).map((n) => c.medio(n)).filter((u): u is string => !!u);
  if (!urls.length) return "";
  return `<section id="${ancla(s.id)}" class="objeto" data-imagenes="${esc(JSON.stringify(urls))}"><div class="fijo">${
    s.datos.titulo ? `<h2>${esc(s.datos.titulo)}</h2>` : ""
  }<img src="${urls[0]}" alt="${esc(s.datos.titulo || c.web.negocio.nombre)}">${parrafo(s.datos.texto, "bajada")}</div></section>`;
};

const beneficios: Pintor = (s) => {
  const items = s.datos.items ?? [];
  if (!items.length) return "";
  const forma = s.variante === "lista" ? "lista" : s.variante === "mosaico" ? "tarjetas mosaico" : "tarjetas";
  return caja(s, "beneficios", `${cabeza(s, "Beneficios")}<ul class="${forma}">${items.map((i) => `<li><h3>${esc(i.titulo)}</h3>${parrafo(i.texto)}</li>`).join("")}</ul>`);
};

const pasos: Pintor = (s) => {
  const items = s.datos.items ?? [];
  if (!items.length) return "";
  const forma = s.variante === "vertical" ? "vertical" : "fila";
  return caja(s, `pasos pasos-${forma}`, `${cabeza(s, "Cómo funciona")}<ol>${items.map((i) => `<li><h3>${esc(i.titulo)}</h3>${parrafo(i.texto)}</li>`).join("")}</ol>`);
};

/** Un renglón por producto o trabajo: texto a un lado e imagen al otro. Con uno solo sin nombre, el título de la sección va en él. */
const muestra: Pintor = (s, c) => {
  const items = s.datos.items ?? [];
  if (!items.length) return "";
  const sola = items.length === 1 && !items[0]!.titulo;
  const tieneFoto = (i: Item) => !!(i.imagen && c.medio(i.imagen));
  // Varios sin imagen junto a otros que sí la tienen: van en tarjetas, no en renglones vacíos de un lado.
  const sueltos = items.some(tieneFoto) && items.filter((i) => !tieneFoto(i)).length > 1 ? items.filter((i) => !tieneFoto(i)) : [];
  const filas = items.filter((i) => !sueltos.includes(i)).map((i) => {
    const imagen = foto(i.imagen, c, i.titulo || s.datos.titulo || c.web.negocio.nombre);
    const dicho = `${sola ? cabeza(s) : `${parrafo(i.etiqueta, "ojo")}<h3>${esc(i.titulo)}</h3>`}${parrafo(i.texto, sola ? "" : "bajada")}${puntos(i.puntos, claseCorta(i.puntos))}`;
    return `<article class="fila-muestra aparece${imagen ? "" : " sin-foto"}"><div class="dicho">${dicho}</div>${imagen}</article>`;
  });
  return envolver(s, "muestra", `${sola ? "" : cabeza(s)}${filas.join("")}${sueltos.length ? `<ul class="tarjetas sueltos aparece">${sueltos.map((i) => `<li>${parrafo(i.etiqueta, "ojo")}<h3>${esc(i.titulo)}</h3>${parrafo(i.texto)}${puntos(i.puntos, claseCorta(i.puntos))}</li>`).join("")}</ul>` : ""}`);
};

const detalle: Pintor = (s) => {
  const items = s.datos.items ?? [];
  if (!items.length) return "";
  const etiquetas = s.variante === "etiquetas";
  return caja(
    s,
    `detalle detalle-${etiquetas ? "etiquetas" : "columnas"}`,
    `${cabeza(s, "Todo lo que incluye")}<div class="grupos">${items.map((i) => `<div><h3>${esc(i.titulo)}</h3>${parrafo(i.texto)}${puntos(i.puntos, etiquetas ? "etiquetas" : "renglones")}</div>`).join("")}</div>`,
  );
};

/** «₡3.500 al mes»: la cifra en grande y cada cuánto, chico. */
function precio(t: string | undefined): string {
  const m = /^(\D{0,4}\d[\d.,]*)\s+(.+)$/.exec(t ?? "");
  return m ? `<p class="precio">${esc(m[1]!)} <small>${esc(m[2]!)}</small></p>` : parrafo(t, "precio");
}

const precios: Pintor = (s, c) => {
  const items = s.datos.items ?? [];
  if (!items.length) return "";
  return caja(
    s,
    "precios",
    `${cabeza(s, "Precios")}<ul class="planes">${items
      .map((i) => `<li${i.destacado ? ' class="destacado"' : ""}><h3>${esc(i.titulo)}</h3>${precio(i.etiqueta)}${parrafo(i.texto)}${boton(s.datos.boton, c, i.destacado ? "boton" : "boton hueco")}${puntos(i.puntos, "incluye")}</li>`)
      .join("")}</ul>`,
  );
};

const opiniones: Pintor = (s) => {
  const items = (s.datos.items ?? []).filter((i) => i.texto);
  if (!items.length) return "";
  return caja(s, `opiniones opiniones-${s.variante === "grande" ? "grande" : "tarjetas"}`, `${cabeza(s, "Opiniones")}<div class="dichos">${items
    .map((i) => `<figure><blockquote>${parrafo(i.texto)}</blockquote>${i.titulo ? `<figcaption>${esc(i.titulo)}${i.etiqueta ? `<small>${esc(i.etiqueta)}</small>` : ""}</figcaption>` : ""}</figure>`)
    .join("")}</div>`);
};

const equipo: Pintor = (s, c) => {
  const items = s.datos.items ?? [];
  if (!items.length) return "";
  // Si unos tienen foto y otros no, la inicial ocupa el lugar de la que falta y los nombres quedan parejos.
  const conFotos = items.some((i) => i.imagen && c.medio(i.imagen));
  const inicial = (nombre: string) => (conFotos ? `<div class="foto inicial" aria-hidden="true">${esc([...nombre.trim()][0]?.toUpperCase() ?? "")}</div>` : "");
  return caja(s, `equipo equipo-${s.variante === "renglones" ? "renglones" : "tarjetas"}`, `${cabeza(s, "Equipo")}<ul class="personas">${items
    .map((i) => `<li>${foto(i.imagen, c, i.titulo) || inicial(i.titulo)}<div><h3>${esc(i.titulo)}</h3>${parrafo(i.etiqueta)}${parrafo(i.texto)}</div></li>`)
    .join("")}</ul>`);
};

const galeria: Pintor = (s, c) => {
  const fotos = (s.datos.items ?? []).flatMap((i) => {
    const src = i.imagen ? c.medio(i.imagen) : null;
    return src ? `<img src="${src}" alt="${esc(i.titulo)}" loading="lazy">` : [];
  });
  if (!fotos.length) return "";
  const titulo = s.datos.titulo || "Fotos";
  const abre = s.variante === "desliza" ? `<div class="g-desliza g-crece" role="region" aria-label="${esc(titulo)}" tabindex="0">` : '<div class="g-fotos g-crece">';
  return caja(s, "galeria", `${cabeza(s, titulo)}${abre}${fotos.join("")}</div>`);
};

const aliados: Pintor = (s, c) => {
  const nombres = (s.datos.items ?? []).flatMap((i) => {
    const src = i.imagen ? c.medio(i.imagen) : null;
    return src ? `<li><img src="${src}" alt="${esc(i.titulo)}"></li>` : i.titulo ? `<li>${esc(i.titulo)}</li>` : [];
  }).join("");
  if (!nombres) return "";
  return caja(s, "aliados", `${cabeza(s, "Trabajamos con")}${s.variante === "cinta" ? `<div class="g-cinta"><ul>${nombres}</ul></div>` : `<ul class="nombres">${nombres}</ul>`}`);
};

/** La dirección con un enlace al mapa (sin mapa incrustado: traería rastreadores) y el horario, un renglón por punto. */
const lugar: Pintor = (s, c) => {
  const n = c.web.negocio;
  const horario = (s.datos.items ?? []).filter((i) => i.titulo);
  const donde = n.direccion?.trim() ? [n.direccion.trim(), n.ciudad].filter(Boolean).join(", ") : "";
  if (!donde && !horario.length) return "";
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${n.nombre}, ${donde}`)}`;
  return caja(s, "lugar", `${cabeza(s, "Dónde estamos")}<div class="partes">${donde ? `<div><p class="direccion">${esc(donde)}</p><a class="boton" href="${esc(mapa)}" rel="noopener">Cómo llegar</a></div>` : ""}${
    horario.length ? `<dl class="horario">${horario.map((i) => `<div><dt>${esc(i.titulo)}</dt><dd>${esc(i.texto)}</dd></div>`).join("")}</dl>` : ""
  }</div>`);
};

const preguntas: Pintor = (s) => {
  const items = s.datos.items ?? [];
  if (!items.length) return "";
  const lista = items
    .map((i) =>
      s.variante === "abiertas"
        ? `<div class="pregunta"><h3>${esc(i.titulo)}</h3>${parrafo(i.texto)}</div>`
        : `<details class="pregunta"><summary>${esc(i.titulo)}</summary>${parrafo(i.texto)}</details>`,
    )
    .join("");
  return caja(s, "preguntas", `${cabeza(s, "Preguntas")}<div>${lista}</div>`);
};

/** Cada forma de escribirle, con su nombre: quien no usa WhatsApp ve el correo sin buscarlo. */
function vias({ web: { negocio: n } }: Ctx): string {
  const nombre = (href: string) => (href.startsWith("mailto:") ? "Correo" : href.startsWith("tel:") ? "Teléfono" : "En internet");
  return `<ul class="vias">${contactos(n).map((x) => `<li><a href="${esc(x.href)}" rel="noopener"><small>${x.texto === "WhatsApp" ? "WhatsApp" : nombre(x.href)}</small>${esc(x.texto === "WhatsApp" ? n.whatsapp! : x.texto)}</a></li>`).join("")}</ul>`;
}

const llamado: Pintor = (s, c) => {
  const d = s.datos;
  if (s.variante === "contactos" && contactos(c.web.negocio).length > 1)
    return caja(s, "llamado llamado-contactos", `<div class="cuadro"><div><h2>${esc(d.titulo || "¿Hablamos?")}</h2>${parrafo(d.texto)}${boton(d.boton, c)}</div>${vias(c)}</div>`);
  return caja(
    s,
    `llamado llamado-${s.variante === "tarjeta" ? "tarjeta" : "banda"}`,
    `<div class="cuadro"><h2>${esc(s.datos.titulo || "¿Hablamos?")}</h2>${parrafo(s.datos.texto)}${boton(s.datos.boton, c)}</div>`,
  );
};

const pie: Pintor = (s, c) => {
  const n = c.web.negocio;
  const datos = contactos(n).map((x) => `<li><a href="${esc(x.href)}" rel="noopener">${esc(x.texto)}</a></li>`).join("");
  const lugar = [n.direccion, n.ciudad].filter(Boolean).join(", ");
  const columnas = s.variante === "columnas";
  const secciones = c.enlaces.map((e) => `<li><a href="#${ancla(e.id)}">${esc(e.texto)}</a></li>`).join("");
  if (s.variante === "gigante")
    return `<footer id="${ancla(s.id)}" class="pie pie-gigante"><div class="ancho"><div class="datos"><div>${parrafo(s.datos.texto)}${parrafo(lugar)}</div>${secciones ? `<ul>${secciones}</ul>` : ""}${datos ? `<ul>${datos}</ul>` : ""}</div><p class="enorme" style="--letras:${anchoNombre(n.nombre)}">${esc(n.nombre)}</p></div></footer>`;
  return `<footer id="${ancla(s.id)}" class="pie pie-${columnas ? "columnas" : "minimo"}"><div class="ancho"><div>${marca(c)}${parrafo(s.datos.texto)}</div>${
    lugar ? `<div>${parrafo(lugar)}</div>` : ""
  }${secciones ? `<ul>${secciones}</ul>` : ""}${datos ? `<ul>${datos}</ul>` : ""}</div></footer>`;
};

export const PINTORES: Record<IdTipo, Pintor> = { menu, portada, objeto, beneficios, pasos, muestra, detalle, precios, opiniones, equipo, galeria, aliados, preguntas, lugar, llamado, pie };
