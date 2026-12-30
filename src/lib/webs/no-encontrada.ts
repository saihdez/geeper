/**
 * `404.html`: lo que ve quien llega por un enlace viejo o mal escrito, con el estilo de la web. Los alojamientos
 * gratis la muestran solos. Todo va dentro del archivo: puede salir en cualquier carpeta y una ruta relativa fallaría.
 */
import { esc } from "../invitaciones/compilar";
import { temaDe } from "./catalogo";
import { contactoDe } from "./contacto";
import type { Web } from "./esquema";
import { hojaEstilos } from "./estilos-css";

const TEXTOS = {
  es: { titulo: "Esta página no existe", texto: "Puede que el enlace esté mal escrito o que la hayamos cambiado de lugar.", inicio: "Ir al inicio", contacto: "Escríbenos" },
  en: { titulo: "This page doesn't exist", texto: "The link may be misspelled, or we may have moved the page.", inicio: "Go to the home page", contacto: "Contact us" },
};

export const familias404 = (web: Web): string[] => {
  const t = temaDe(web);
  return [...new Set([t.titulos, t.texto])];
};

export function noEncontrada(web: Web, letrasCss: string): string {
  const n = web.negocio;
  const idioma = n.idioma.startsWith("en") ? "en" : "es";
  const x = TEXTOS[idioma];
  const contacto = contactoDe(n);
  return `<!doctype html>
<html lang="${idioma}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(`${x.titulo} · ${n.nombre}`)}</title>
<style>${letrasCss}
${hojaEstilos(temaDe(web), n.color || undefined)}
.perdida{min-height:100svh;display:grid;align-items:center}</style>
</head>
<body>
<main><section class="sec portada portada-lateral perdida"><div class="ancho"><p class="ojo">${esc(n.nombre)}</p><h1>${x.titulo}</h1><p class="bajada">${x.texto}</p><div class="botones"><a class="boton" href="/">${x.inicio}</a>${
    contacto ? `<a class="boton hueco" href="${esc(contacto.href)}" rel="noopener">${x.contacto}</a>` : ""
  }</div></div></section></main>
</body>
</html>
`;
}
