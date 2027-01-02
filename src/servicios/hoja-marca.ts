/** La hoja de una marca (logo, colores y letras) en una página, para mandarla a quien le hace un diseño. PDF o imagen. */
import { existsSync } from "node:fs";
import { slugDeNegocio } from "@/lib/estilo-negocio";
import { comoDatos, conHoja, cssLetras, escHtml } from "@/lib/hoja-html";
import { leerNegocios } from "@/lib/perfil-disco";
import { obtenerPlantilla } from "@/lib/plantillas";
import { tieneNombrePropio } from "@/lib/presets";

export interface DatosHoja { nombre: string; enlace?: string; logo?: string; colores: string[]; titulos: string; texto: string }
export const TEXTOS_HOJA = {
  es: { colores: "Colores", letras: "Letras", titulos: "Títulos", texto: "Textos", muestra: "Así se lee un texto con esta letra: claro, simple y sin apuro.", logo: "Logo", sobre: "Sobre claro y sobre oscuro" },
  en: { colores: "Colors", letras: "Fonts", titulos: "Headings", texto: "Body text", muestra: "This is how a text reads in this font: clear, simple and unhurried.", logo: "Logo", sobre: "On light and on dark" },
} as const;

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** Los colores sin repetir, en #rrggbb y con su valor en rojo, verde y azul. */
export function muestrarioColores(colores: string[]): { hex: string; rgb: string; tinta: string }[] {
  const largos = colores.filter((c) => HEX.test(c)).map((c) => (c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join("")}` : c).toUpperCase());
  return [...new Set(largos)].map((hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    return { hex, rgb: `${r}, ${g}, ${b}`, tinta: r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#111111" : "#FFFFFF" };
  });
}

/** Un nombre de letra viaja dentro del CSS: sólo lo que puede tener un nombre. */
const familia = (f: string) => f.replace(/[^\p{L}\p{N} _-]/gu, "");

export async function htmlHojaMarca(d: DatosHoja, idioma: keyof typeof TEXTOS_HOJA): Promise<string> {
  const t = TEXTOS_HOJA[idioma];
  const [titulos, texto] = [familia(d.titulos), familia(d.texto)];
  const logo = d.logo && existsSync(d.logo) ? `<img src="${await comoDatos(d.logo)}" alt="">` : `<b>${escHtml(d.nombre)}</b>`;
  return `<!doctype html><html lang="${idioma}"><head><meta charset="utf-8"><title>${escHtml(d.nombre)}</title><style>${await cssLetras([titulos, texto])}
@page{size:1240px 1754px;margin:0}*{margin:0;box-sizing:border-box;-webkit-print-color-adjust:exact}
body{width:1240px;height:1754px;padding:88px;background:#fff;color:#111;font:26px/1.45 "${texto}",sans-serif;display:flex;flex-direction:column;gap:60px;overflow:hidden}
h1{padding-bottom:.14em;font:700 76px/1.08 "${titulos}",sans-serif;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}h2{font:600 30px/1.2 "${texto}",sans-serif;margin-bottom:22px}
.enlace{margin-top:10px;color:#555;overflow-wrap:anywhere}.dos{display:grid;grid-template-columns:1fr 1fr;gap:28px}
.logo{height:300px;border:1px solid #ddd;border-radius:14px;display:grid;place-items:center;padding:36px;overflow:hidden}.logo.o{background:#111;color:#fff;border-color:#111}
.logo img{max-width:100%;max-height:228px;object-fit:contain}.logo b{font:700 48px/1.1 "${titulos}",sans-serif;text-align:center;overflow-wrap:anywhere}
.colores{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}.c{height:176px;border-radius:14px;border:1px solid rgba(0,0,0,.12);padding:20px;display:flex;flex-direction:column;justify-content:flex-end;font-size:22px}.c b{font-size:28px}
.nombre{color:#555;font-size:22px}.t{font:700 62px/1.15 "${titulos}",sans-serif;margin-top:8px}.p{margin-top:12px;font-size:30px}
</style></head><body>
<header><h1>${escHtml(d.nombre)}</h1>${d.enlace ? `<p class="enlace">${escHtml(d.enlace)}</p>` : ""}</header>
<section><h2>${t.logo}</h2><div class="dos"><div class="logo">${logo}</div><div class="logo o">${logo}</div></div></section>
<section><h2>${t.colores}</h2><div class="colores">${muestrarioColores(d.colores).map((c) => `<div class="c" style="background:${c.hex};color:${c.tinta}"><b>${c.hex}</b><span>RGB ${c.rgb}</span></div>`).join("")}</div></section>
<section><h2>${t.letras}</h2><div class="dos"><div><p class="nombre">${t.titulos}: ${escHtml(titulos)}</p><p class="t">Aa Bb Cc 123</p></div><div><p class="nombre">${t.texto}: ${escHtml(texto)}</p><p class="p">${t.muestra}</p></div></div></section>
</body></html>`;
}

export async function hojaDeMarca(id: string, formato: "pdf" | "png", idioma: keyof typeof TEXTOS_HOJA): Promise<{ nombre: string; datos: Buffer }> {
  const n = leerNegocios().negocios.find((x) => x.id === id);
  if (!n) throw new Error("Esa marca ya no está.");
  if (!tieneNombrePropio(n)) throw new Error("Ponle primero un nombre a tu negocio.");
  const slug = await slugDeNegocio(id);
  const { datos: e } = await obtenerPlantilla(slug);
  const c = e.colores;
  const html = await htmlHojaMarca({
    nombre: n.nombre, enlace: n.enlace === "-" ? undefined : n.enlace, logo: e.marca.logo ?? undefined,
    colores: [c.acento1, c.acento2, c.tinta, c.activa, c.fondoPastilla, c.fondoCierre], titulos: e.tipografia.titulos, texto: e.tipografia.texto,
  }, idioma);
  const medidas = { width: 1240, height: 1754 };
  return { nombre: n.nombre, datos: await conHoja(html, medidas, (page) => (formato === "pdf" ? page.pdf({ preferCSSPageSize: true, printBackground: true, pageRanges: "1" }) : page.screenshot({ type: "png" }))) };
}
