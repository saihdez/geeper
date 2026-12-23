/**
 * Un pintor por tipo de sección. Todo texto de la persona pasa por `esc`; los enlaces llegan armados
 * desde contacto.ts. Una sección sin lo necesario no se pinta (devuelve "").
 */
import { esc } from "../../invitaciones/compilar";
import { contactoDe, contactos } from "../contacto";
import type { IdTipo, Seccion, Web } from "../esquema";

export interface Ctx {
  web: Web;
  /** Dirección de un archivo de `medios/` (ruta relativa o `data:`); null si no está. */
  medio: (nombre: string) => string | null;
  /** Enlaces del menú: las secciones que sí salieron. */
  enlaces: { id: string; texto: string }[];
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

const caja = (s: Seccion, clase: string, dentro: string) => `<section id="${ancla(s.id)}" class="${clase}"><div class="ancho aparece">${dentro}</div></section>`;

const menu: Pintor = (s, c) => {
  const lista = c.enlaces.map((e) => `<a href="#${ancla(e.id)}">${esc(e.texto)}</a>`).join("");
  const pantalla = s.variante === "pantalla";
  return `<header id="${ancla(s.id)}" class="menu menu-${pantalla ? "pantalla" : "simple"}"><div class="ancho fila">${marca(c)}${
    pantalla ? `<button type="button" class="abrir" aria-expanded="false" aria-controls="enlaces">Menú</button>` : ""
  }<nav id="enlaces" aria-label="Secciones">${lista}${boton(s.datos.boton, c, "boton chico")}</nav></div></header>`;
};

const portada: Pintor = (s, c) => {
  const d = s.datos;
  return caja(
    s,
    `portada portada-${s.variante === "lateral" ? "lateral" : "centrada"}`,
    `${parrafo(d.sobretitulo, "sobretitulo")}<h1>${esc(d.titulo || c.web.negocio.nombre)}</h1>${parrafo(d.texto, "bajada")}${boton(d.boton, c)}`,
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
  const forma = s.variante === "lista" ? "lista" : "tarjetas";
  return caja(
    s,
    "beneficios",
    `<h2>${esc(s.datos.titulo || "Beneficios")}</h2><ul class="${forma}">${items.map((i) => `<li><h3>${esc(i.titulo)}</h3>${parrafo(i.texto)}</li>`).join("")}</ul>`,
  );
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
  return caja(s, "preguntas", `<h2>${esc(s.datos.titulo || "Preguntas")}</h2>${lista}`);
};

const llamado: Pintor = (s, c) =>
  caja(
    s,
    `llamado llamado-${s.variante === "tarjeta" ? "tarjeta" : "banda"}`,
    `<div class="cuadro"><h2>${esc(s.datos.titulo || "¿Hablamos?")}</h2>${parrafo(s.datos.texto)}${boton(s.datos.boton, c)}</div>`,
  );

const pie: Pintor = (s, c) => {
  const n = c.web.negocio;
  const datos = contactos(n).map((x) => `<li><a href="${esc(x.href)}" rel="noopener">${esc(x.texto)}</a></li>`).join("");
  const lugar = [n.direccion, n.ciudad].filter(Boolean).join(", ");
  const columnas = s.variante === "columnas";
  return `<footer id="${ancla(s.id)}" class="pie pie-${columnas ? "columnas" : "minimo"}"><div class="ancho"><div>${marca(c)}${parrafo(s.datos.texto)}</div>${
    lugar ? `<div>${parrafo(lugar)}</div>` : ""
  }${datos ? `<ul>${datos}</ul>` : ""}</div></footer>`;
};

export const PINTORES: Record<IdTipo, Pintor> = { menu, portada, objeto, beneficios, preguntas, llamado, pie };
