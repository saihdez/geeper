/**
 * Para quien no tiene logo: 3 propuestas con las iniciales y sus colores, hechas por código (sin IA ni
 * descargas). No son un logo registrado ni único. Pura: sirve en el navegador.
 */
import { textoSobre } from "./colores-marca";

/** «Salón de Belleza Luna» → «SL»: las dos primeras palabras con peso. */
export function iniciales(nombre: string): string {
  const palabras = nombre.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const conPeso = palabras.filter((p) => !/^(el|la|los|las|de|del|y|e|the|and|of)$/i.test(p));
  const usar = (conPeso.length ? conPeso : palabras).slice(0, 2);
  return usar.map((p) => Array.from(p)[0]!.toLocaleUpperCase("es")).join("") || "?";
}

export function propuestasLogo(nombre: string, principal: string, secundario?: string): { id: string; nombre: string; svg: string }[] {
  const t = iniciales(nombre);
  const segundo = secundario ?? "#0f172a";
  const sobre = textoSobre(principal, "#ffffff");
  const letras = (color: string) =>
    `<text x="256" y="262" fill="${color}" font-family="Arial, Helvetica, sans-serif" font-size="${t.length > 1 ? 200 : 260}" font-weight="700" text-anchor="middle" dominant-baseline="central">${t}</text>`;
  const svg = (dentro: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${dentro}</svg>`;
  return [
    { id: "circulo", nombre: "Círculo", svg: svg(`<circle cx="256" cy="256" r="248" fill="${principal}"/>${letras(sobre)}`) },
    { id: "cuadro", nombre: "Cuadro", svg: svg(`<rect x="8" y="8" width="496" height="496" rx="112" fill="${principal}"/><rect x="156" y="400" width="200" height="24" rx="12" fill="${segundo}"/>${letras(sobre)}`) },
    { id: "aro", nombre: "Aro", svg: svg(`<circle cx="256" cy="256" r="232" fill="#ffffff" stroke="${principal}" stroke-width="32"/>${letras(textoSobre("#ffffff", principal))}`) },
  ];
}
