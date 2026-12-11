/**
 * Planos de lanzamiento como capa del compilador (HTML + GSAP): lo que se ve en «En vivo» es lo que sale.
 * Los gestos (palabra que encabeza, tarjeta que se llena por partes, cursor que elige, paneles, barras en
 * cadena, logo que se asienta) vienen de las recetas de video-shotcraft (Apache-2.0), reescritas aquí.
 * Sólo se dibuja lo que la persona escribió: nada de cifras ni textos de ejemplo.
 */
import type { Anim } from "./compilador";
import type { Plano } from "./esquema";
import { ANCHO_CARACTER, type Caja, type Metricas } from "./formatos";

export interface PlanoHtml {
  html: string;
  anims: Anim[];
}

const f3 = (n: number) => n.toFixed(3);
const px = (n: number) => `${n.toFixed(1)}px`;
const e = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Letra que deja la palabra más larga dentro del ancho. */
const letra = (textos: string[], ancho: number, tope: number) =>
  Math.round(Math.min(tope, ancho / (Math.max(1, ...textos.flatMap((t) => t.split(/\s+/)).map((w) => w.length)) * ANCHO_CARACTER)));

/** Dónde va el contenido: bajo la marca y por encima de los subtítulos. */
export function cajaPlano(m: Metricas): Caja {
  const y = m.marcaTop + m.marcaFs * 2 + 40;
  return { x: m.segura.x, y, w: m.segura.w, h: Math.max(m.H * 0.3, m.subs.y - y - 24) };
}

export const CSS_PLANOS = `      .plano { position: absolute; inset: 0; z-index: 25; background: #000; }
      .plano .velo { position: absolute; inset: 0; background: var(--fondo-cierre); }
      .plano .zona { position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px; color: var(--tinta); text-align: center; }
      .plano .pl-titulo { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 0.3em; line-height: 1.1; text-transform: uppercase; }
      .plano .pl-titulo span { display: inline-block; }
      .plano .pl-linea { opacity: 0; width: 100%; line-height: 1.2; }
      .plano .pl-pieza { opacity: 0; }
      .plano .pl-tarjeta { width: 92%; display: flex; flex-direction: column; gap: 22px; padding: 34px; border-radius: 30px; background: var(--fondo-pastilla); }
      .plano .pl-tarjeta img { width: 100%; object-fit: cover; border-radius: 18px; }
      .plano .pl-fila { padding: 18px 26px; border-radius: 16px; background: rgba(255,255,255,0.12); }
      .plano .pl-opcion { position: relative; width: 82%; padding: 24px; border-radius: 999px; background: rgba(255,255,255,0.14); }
      .plano .pl-opcion b { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--acento1); color: var(--tinta-boton); font-weight: inherit; opacity: 0; }
      .plano .pl-cursor { position: absolute; width: 56px; height: 56px; opacity: 0; }
      .plano .pl-rejilla { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; width: 100%; }
      .plano .pl-rejilla img { width: 100%; height: 100%; object-fit: cover; border-radius: 20px; opacity: 0; }
      .plano .pl-barras { display: flex; align-items: flex-end; justify-content: center; gap: 28px; width: 100%; }
      .plano .pl-barra { display: flex; flex-direction: column; align-items: center; gap: 14px; flex: 1; }
      .plano .pl-barra i { width: 100%; border-radius: 16px 16px 0 0; transform-origin: 50% 100%; transform: scaleY(0); background: linear-gradient(180deg, var(--acento1), var(--acento2)); }
      .plano .pl-logo { max-width: 55%; max-height: 30%; opacity: 0; }
      .plano .pl-boton { padding: 20px 46px; border-radius: 999px; background: var(--acento1); color: var(--tinta-boton); opacity: 0; }
`;

export function planoHtml(p: Plano, n: number, m: Metricas, imagenes: string[], logo: string | null, marca: string): PlanoHtml {
  const id = `pl-${p.id}`;
  const z = cajaPlano(m);
  const anims: Anim[] = [{ id, t: p.inicio, dur: 0.25, desde: { opacity: 0 }, hasta: { opacity: 1 }, ease: "none" }];
  const t = (s: number) => p.inicio + Math.min(s, Math.max(0, p.duracion - 0.4));
  /** Aparece subiendo (`pop`: creciendo con rebote). */
  const entra = (sufijo: string, s: number, pop = false) => {
    anims.push({ id: `${id}-${sufijo}`, t: t(s), dur: 0.4, desde: pop ? { opacity: 0, scale: 0.6 } : { opacity: 0, y: 34 }, hasta: pop ? { opacity: 1, scale: 1 } : { opacity: 1, y: 0 }, ease: pop ? "back.out(1.7)" : "power3.out" });
  };
  const fsTitulo = letra([p.titulo], z.w, m.tituloFs * 0.8);
  const fs = letra(p.puntos.length ? p.puntos : [p.titulo], z.w * 0.75, m.subsFs * 0.8);
  const titulo = (sufijo = "t") => {
    entra(sufijo, 0.15);
    return `<div id="${id}-${sufijo}" class="pl-pieza" style="font-size: ${px(fsTitulo * 0.7)}; line-height: 1.1;">${e(p.titulo)}</div>`;
  };
  let cuerpo = "";

  if (p.tipo === "titulo") {
    // La primera palabra entra enorme y vuelve a su sitio; las demás llegan desde la derecha.
    const palabras = p.titulo.split(/\s+/).filter(Boolean);
    const spans = palabras.map((w, i) => {
      const wid = `${id}-w${i}`;
      anims.push(i === 0
        // Tan grande como quepa en el cuadro: una palabra larga no se corta por los lados.
        ? { id: wid, t: t(0.1), dur: 0.8, desde: { scale: Math.max(1, Math.min(2.2, z.w / (w.length * ANCHO_CARACTER * 1.15 * fsTitulo))), opacity: 1 }, hasta: { scale: 1, opacity: 1 }, ease: "expo.inOut" }
        : { id: wid, t: t(0.75 + i * 0.1), dur: 0.35, desde: { x: 60, opacity: 0 }, hasta: { x: 0, opacity: 1 }, ease: "power3.out" });
      return `<span id="${wid}"${i ? ' style="opacity: 0"' : ""}>${e(w)}</span>`;
    });
    cuerpo = `<div class="pl-titulo" style="font-size: ${px(fsTitulo)};">${spans.join("")}</div>`;
    if (p.puntos[0]) {
      entra("s", 1.2 + palabras.length * 0.1);
      cuerpo += `<div id="${id}-s" class="pl-linea" style="font-size: ${px(fs)};">${e(p.puntos[0])}</div>`;
    }
  } else if (p.tipo === "tarjeta") {
    let img = "";
    if (imagenes[0]) {
      entra("img", 0.3);
      img = `<img id="${id}-img" class="pl-pieza" src="${e(imagenes[0])}" style="height: ${px(z.h * 0.4)};" alt="" />`;
    }
    entra("n", 0.55);
    const filas = p.puntos.map((x, i) => {
      entra(`p${i}`, 1 + i * 0.45, true);
      return `<div id="${id}-p${i}" class="pl-fila pl-pieza" style="font-size: ${px(fs)};">${e(x)}</div>`;
    });
    cuerpo = `<div class="pl-tarjeta">${img}<div id="${id}-n" class="pl-pieza" style="font-size: ${px(fsTitulo * 0.6)};">${e(p.titulo)}</div>${filas.join("")}</div>`;
  } else if (p.tipo === "selector") {
    cuerpo = titulo();
    const clic = 0.9 + p.puntos.length * 0.15 + 0.7;
    cuerpo += p.puntos.map((x, i) => {
      entra(`p${i}`, 0.5 + i * 0.15);
      const elegida = i === 0;
      if (elegida) anims.push({ id: `${id}-si`, t: t(clic), dur: 0.18, desde: { opacity: 0, scale: 0.94 }, hasta: { opacity: 1, scale: 1 }, ease: "power2.out" });
      else anims.push({ id: `${id}-p${i}`, t: t(clic + 0.2), dur: 0.3, desde: { opacity: 1 }, hasta: { opacity: 0.2 }, ease: "none" });
      return `<div id="${id}-p${i}" class="pl-opcion pl-pieza" style="font-size: ${px(fs)};">${e(x)}${elegida ? `<b id="${id}-si">${e(x)}</b>` : ""}</div>`;
    }).join("");
    // El cursor llega a la primera opción justo antes del clic.
    anims.push({ id: `${id}-c`, t: t(clic - 0.8), dur: 0.8, desde: { opacity: 1, x: z.w * 0.35, y: z.h * 0.4 }, hasta: { opacity: 1, x: 0, y: 0 }, ease: "power2.inOut" });
    const arriba = fsTitulo * 0.77 + 28;
    const altoOpcion = fs * 1.2 + 48;
    const alto = arriba + p.puntos.length * altoOpcion + (p.puntos.length - 1) * 28;
    cuerpo += `<svg id="${id}-c" class="pl-cursor" viewBox="0 0 24 24" style="left: ${px(z.w * 0.68)}; top: ${px((z.h - alto) / 2 + arriba + altoOpcion * 0.5)};"><path d="M5 2l14 11-7 1-3 7z" fill="#fff" stroke="#000" stroke-width="1.2"/></svg>`;
  } else if (p.tipo === "rejilla") {
    const filas = Math.ceil(imagenes.length / 2);
    const celdas = imagenes.map((src, i) => {
      entra(`i${i}`, 0.5 + i * 0.35, true);
      return `<img id="${id}-i${i}" src="${e(src)}" style="height: ${px((z.h * 0.75 - 20 * (filas - 1)) / filas)};${imagenes.length % 2 && i === imagenes.length - 1 ? " grid-column: span 2;" : ""}" alt="" />`;
    });
    cuerpo = `${titulo()}<div class="pl-rejilla">${celdas.join("")}</div>`;
  } else if (p.tipo === "barras") {
    const datos = p.datos ?? [];
    const max = Math.max(1e-9, ...datos.map((d) => d.valor));
    const barras = datos.map((d, i) => {
      const s = 0.5 + i * 0.4;
      anims.push({ id: `${id}-b${i}`, t: t(s), dur: 0.6, desde: { scaleY: 0 }, hasta: { scaleY: 1 }, ease: "power3.out" });
      entra(`v${i}`, s + 0.4, true);
      return `<div class="pl-barra"><div id="${id}-v${i}" class="pl-pieza" style="font-size: ${px(m.subsFs * 0.8)};">${e(String(d.valor).replace(".", ","))}</div>` +
        `<i id="${id}-b${i}" style="height: ${px(Math.max(6, (d.valor / max) * z.h * 0.55))};"></i><span style="font-size: ${px(letra([d.nombre], (z.w - 28 * (datos.length - 1)) / datos.length, m.subsFs * 0.55))};">${e(d.nombre)}</span></div>`;
    });
    cuerpo = `${titulo()}<div class="pl-barras">${barras.join("")}</div>`;
  } else {
    const sello = (s: number) => anims.push({ id: `${id}-logo`, t: t(s), dur: 0.6, desde: { opacity: 0, scale: 2.4 }, hasta: { opacity: 1, scale: 1 }, ease: "back.out(1.2)" });
    sello(0.15);
    cuerpo = logo
      ? `<img id="${id}-logo" class="pl-logo" src="${e(logo)}" alt="" />`
      : `<div id="${id}-logo" class="pl-pieza" style="font-size: ${px(fsTitulo)}; color: var(--acento1);">${e(marca)}</div>`;
    entra("t", 0.8);
    cuerpo += `<div id="${id}-t" class="pl-pieza" style="font-size: ${px(fsTitulo * 0.7)}; line-height: 1.15;">${e(p.titulo)}</div>`;
    if (p.puntos[0]) {
      entra("s", 1.2, true);
      cuerpo += `<div id="${id}-s" class="pl-boton" style="font-size: ${px(fs)};">${e(p.puntos[0])}</div>`;
    }
  }

  const html =
    `      <div id="${id}" class="clip plano" data-start="${f3(p.inicio)}" data-duration="${f3(p.duracion)}" data-track-index="${70 + n}">` +
    `<div class="velo"></div><div class="zona" style="left: ${px(z.x)}; top: ${px(z.y)}; width: ${px(z.w)}; height: ${px(z.h)};">${cuerpo}</div></div>`;
  return { html, anims };
}
