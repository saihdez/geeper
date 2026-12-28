/**
 * Dibuja un cuadro del ensayo en memoria, sin tarjeta: triángulos con profundidad, sombra y luz, como el dibujante por
 * procesador de cpp-motion-guide (Chase AI, MIT, commit 59217c6, engine/cpu.cpp y scene.hpp), aquí en TypeScript.
 */
import { apoyo, camaraEn, MEDIA_APERTURA, posicion, type Ensayo, type Maqueta, type Punto } from "./ensayo";

type V = readonly [number, number, number];
type Color = V;
/** Lleva un punto de la figura (medida más larga = 1, mirando a +x, apoyada en y = 0) a su lugar en el mundo. */
type Marco = (p: V) => V;
type Cara = { p: V[]; color: Color; /** Sin luz: la sombra. */ plano?: boolean; sujeto?: boolean; /** Techo a cuadros, como el piso: sin eso no se nota el avance. */ cuadros?: boolean };

const SUJETO: Color = [240, 98, 45];
/** Los demás que se mueven. */
const OTRO: Color = [124, 88, 196];
const DETALLE: Color = [255, 226, 190];
const OSCURO: Color = [44, 52, 68];
const BLOQUE: Color = [104, 134, 156];
const AGUA: Color = [46, 150, 190];
const COPA: Color = [92, 142, 112];
const CIELO: Color = [92, 112, 136];
const HORIZONTE: Color = [214, 210, 196];
const SUELO: Color = [168, 166, 152];
const SOL: V = [0.5, 0.74, 0.45];

export const resta = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const punto = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitario = (a: V): V => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const mezcla = (a: V, b: V, u: number): V => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
export const deV = (p: Punto): V => [p.x, p.y, p.z];

const LADOS = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] as const;
function caja(m: Marco, c: V, t: V, color: Color): Cara[] {
  const p = Array.from({ length: 8 }, (_, i) => m([c[0] + (i & 1 ? 0.5 : -0.5) * t[0], c[1] + (i & 2 ? 0.5 : -0.5) * t[1], c[2] + (i & 4 ? 0.5 : -0.5) * t[2]]));
  return LADOS.map((l) => ({ p: l.map((i) => p[i]!), color }));
}
function bola(m: Marco, c: V, t: V, color: Color): Cara[] {
  const en = (j: number, i: number) => {
    const [a, b] = [Math.PI * (j / 6 - 0.5), (i * Math.PI) / 6];
    return m([c[0] + (Math.cos(a) * Math.cos(b) * t[0]) / 2, c[1] + (Math.sin(a) * t[1]) / 2, c[2] + (Math.cos(a) * Math.sin(b) * t[2]) / 2]);
  };
  return Array.from({ length: 72 }, (_, k) => { const [j, i] = [Math.floor(k / 12), k % 12]; return { p: [en(j, i), en(j, i + 1), en(j + 1, i + 1), en(j + 1, i)], color }; });
}
/** Una pata o un brazo que cuelga de `c` y se balancea. */
const miembro = (m: Marco, c: V, largo: number, grueso: number, giro: number, color: Color) =>
  caja(([x, y, z]) => m([c[0] + x * Math.cos(giro) - y * Math.sin(giro), c[1] + x * Math.sin(giro) + y * Math.cos(giro), c[2] + z]), [0, -largo / 2, 0], [grueso, largo, grueso], color);
const ruedas = (m: Marco, xs: number[], zs: number[], r: number) => xs.flatMap((x) => zs.flatMap((z) => bola(m, [x, r, z], [2 * r, 2 * r, r * 0.7], OSCURO)));

function figura(tipo: Maqueta["figura"], m: Marco, fase: number): Cara[] {
  const s = Math.sin(fase);
  switch (tipo) {
    case "persona": return [
      ...bola(m, [0.02, 0.9, 0], [0.17, 0.2, 0.16], DETALLE), ...caja(m, [0, 0.63, 0], [0.16, 0.34, 0.26], SUJETO),
      ...[1, -1].flatMap((l) => [...miembro(m, [0, 0.47, l * 0.07], 0.47, 0.1, l * s * 0.6, OSCURO), ...miembro(m, [0, 0.78, l * 0.17], 0.36, 0.07, -l * s * 0.7, SUJETO)]),
    ];
    case "animal": return [
      ...bola(m, [0, 0.4, 0], [0.66, 0.26, 0.24], SUJETO), ...bola(m, [0.38, 0.54, 0], [0.22, 0.2, 0.18], SUJETO), ...bola(m, [0.48, 0.51, 0], [0.1, 0.08, 0.09], DETALLE),
      ...[1, -1].flatMap((l) => [...miembro(m, [0.22, 0.36, l * 0.08], 0.36, 0.06, l * s * 0.5, OSCURO), ...miembro(m, [-0.22, 0.36, l * 0.08], 0.36, 0.06, -l * s * 0.5, OSCURO), ...caja(m, [0.36, 0.66, l * 0.06], [0.04, 0.08, 0.04], OSCURO)]),
      ...miembro(m, [-0.3, 0.48, 0], 0.3, 0.05, -2 + s * 0.2, SUJETO),
    ];
    case "ave": return [
      ...bola(m, [0, 0.15, 0], [0.5, 0.18, 0.18], SUJETO), ...bola(m, [0.27, 0.22, 0], [0.14, 0.13, 0.12], DETALLE), ...caja(m, [-0.3, 0.16, 0], [0.18, 0.02, 0.14], OSCURO),
      ...[1, -1].map((l): Cara => ({ p: [m([0.12, 0.2, l * 0.05]), m([-0.12, 0.2, l * 0.05]), m([-0.08, 0.2 + s * 0.22, l * 0.5]), m([0.02, 0.2 + s * 0.22, l * 0.5])], color: SUJETO })),
    ];
    case "auto": return [...caja(m, [0, 0.17, 0], [1, 0.16, 0.42], SUJETO), ...caja(m, [-0.05, 0.31, 0], [0.5, 0.13, 0.36], OSCURO), ...caja(m, [0.5, 0.18, 0], [0.02, 0.05, 0.34], DETALLE), ...ruedas(m, [-0.3, 0.3], [-0.2, 0.2], 0.09)];
    case "moto": return [...ruedas(m, [-0.33, 0.33], [0], 0.16), ...caja(m, [0, 0.3, 0], [0.55, 0.14, 0.12], SUJETO), ...caja(m, [-0.05, 0.55, 0], [0.16, 0.36, 0.2], OSCURO), ...bola(m, [0.02, 0.8, 0], [0.18, 0.18, 0.17], DETALLE), ...caja(m, [0.22, 0.48, 0], [0.05, 0.12, 0.34], OSCURO)];
    case "avion": return [
      ...bola(m, [0, 0.14, 0], [1, 0.14, 0.14], SUJETO), ...bola(m, [0.2, 0.2, 0], [0.24, 0.09, 0.09], OSCURO),
      ...[1, -1].flatMap((l): Cara[] => [{ p: [m([0.14, 0.13, 0]), m([-0.14, 0.13, 0]), m([-0.2, 0.15, l * 0.48]), m([-0.1, 0.15, l * 0.48])], color: SUJETO }, { p: [m([-0.36, 0.15, 0]), m([-0.48, 0.15, 0]), m([-0.5, 0.16, l * 0.18]), m([-0.43, 0.16, l * 0.18])], color: DETALLE }]),
      { p: [m([-0.34, 0.16, 0]), m([-0.48, 0.16, 0]), m([-0.5, 0.36, 0]), m([-0.44, 0.36, 0])], color: DETALLE },
    ];
    case "barco": return [...caja(m, [-0.05, 0.08, 0], [0.8, 0.16, 0.28], SUJETO), { p: [m([0.35, 0.16, -0.14]), m([0.35, 0.16, 0.14]), m([0.5, 0.18, 0])], color: SUJETO }, ...[1, -1].map((l): Cara => ({ p: [m([0.35, 0, l * 0.14]), m([0.35, 0.16, l * 0.14]), m([0.5, 0.18, 0])], color: SUJETO })), ...caja(m, [-0.15, 0.25, 0], [0.3, 0.18, 0.18], DETALLE)];
    case "objeto": return bola(m, [0, 0.5, 0], [1, 1, 1], SUJETO);
  }
}

function cosas(m: Maqueta): Cara[] {
  const mundo: Marco = (p) => p;
  return m.cosas.flatMap((c) => {
    if (c.forma === "agua") return caja(mundo, [c.x, 0.02, c.z], [c.ancho, 0.04, c.fondo], AGUA);
    // Sin altura es el mismo piso: parpadearía contra él.
    if (c.forma === "bloque" && c.alto < 0.05) return [];
    if (c.forma === "bloque") return caja(mundo, [c.x, c.alto / 2, c.z], [c.ancho, c.alto, c.fondo], BLOQUE).map((x, k) => ({ ...x, cuadros: k === 3 }));
    return [...caja(mundo, [c.x, c.alto * 0.2, c.z], [c.alto * 0.07, c.alto * 0.4, c.alto * 0.07], OSCURO), ...bola(mundo, [c.x, c.alto * 0.68, c.z], [c.ancho, c.alto * 0.64, c.fondo], COPA)];
  });
}

/** Todo lo que se ve en el momento `u` de la toma, sin el suelo. */
function caras(e: Ensayo, i: number, u: number, segundos: number): Cara[] {
  const { recorrido, otros } = e.tomas[i]!;
  return [
    ...cosas(e.maqueta), ...enMovimiento(e.maqueta, e.maqueta, recorrido, u, segundos).map((c) => ({ ...c, sujeto: !c.plano })),
    ...otros.flatMap((r, j) => enMovimiento(e.maqueta, e.maqueta.otros[j]!, r, u, segundos).map((c) => (c.color === SUJETO ? { ...c, color: OTRO } : c))),
  ];
}

/** Una figura en su lugar del recorrido, con su sombra. */
function enMovimiento(m: Maqueta, { figura: tipo, largo }: Pick<Maqueta, "figura" | "largo">, recorrido: Punto[], u: number, segundos: number): Cara[] {
  const p = posicion(recorrido, u);
  const [a, b] = [posicion(recorrido, u - 0.02), posicion(recorrido, u + 0.02)];
  const v = resta(deV(b), deV(a));
  const plano = Math.hypot(v[0], v[2]);
  // Mira hacia donde va; parado o cayendo recto, hacia donde iba la toma.
  const total = resta(deV(recorrido.at(-1)!), deV(recorrido[0]!));
  const rumbo = plano > largo * 0.002 ? Math.atan2(-v[2], v[0]) : Math.atan2(-total[2], total[0] || 1);
  const nariz = Math.max(-0.7, Math.min(0.7, Math.atan2(v[1], Math.max(plano, 1e-6)))) * (plano > largo * 0.002 ? 1 : 0) * (tipo === "persona" ? 0.4 : 1);
  let camino = 0;
  for (let k = 1; k <= 12; k++) camino += Math.hypot(...resta(deV(posicion(recorrido, (u * k) / 12)), deV(posicion(recorrido, (u * (k - 1)) / 12))));
  const quieto = Math.hypot(...total) < largo * 0.5;
  const fase = 2 * Math.PI * (quieto || tipo === "ave" ? u * segundos * 1.5 : camino / largo);
  const [cr, sr, cn, sn] = [Math.cos(rumbo), Math.sin(rumbo), Math.cos(nariz), Math.sin(nariz)];
  const marco: Marco = ([x, y, z]) => {
    const [x1, y1] = [x * cn - y * sn, x * sn + y * cn];
    return [p.x + largo * (x1 * cr + z * sr), p.y + largo * y1, p.z + largo * (-x1 * sr + z * cr)];
  };
  // La sombra cae recta: así se entiende a qué altura va.
  const piso = apoyo(m, p) + 0.05;
  const radio = largo * 0.42;
  const sombra: Cara = { p: Array.from({ length: 16 }, (_, k) => [p.x + Math.cos((k * Math.PI) / 8) * radio, piso, p.z + Math.sin((k * Math.PI) / 8) * radio * 0.5] as const), color: [66, 68, 76], plano: true };
  return [sombra, ...figura(tipo, marco, fase)];
}

export interface Lienzo { ancho: number; alto: number; rgba: Uint8ClampedArray<ArrayBuffer>; inverso: Float32Array; }
export const nuevoLienzo = (ancho: number, alto: number): Lienzo => ({ ancho, alto, rgba: new Uint8ClampedArray(ancho * alto * 4), inverso: new Float32Array(ancho * alto) });

/** La cámara en el momento `u`: dónde está, sus tres direcciones y a qué mira. */
export function ejes(e: Ensayo, i: number, u: number) {
  const { ojo, mira } = camaraEn(e, i, u);
  const o = deV(ojo);
  const frente = unitario(resta(deV(mira), o));
  const derecha = unitario(cruz(frente, [0, 1, 0]));
  return { o, derecha, arriba: cruz(derecha, frente), frente, mira: deV(mira) };
}

/** Pinta el cuadro en `l.rgba` y devuelve cuántos puntos ocupa el sujeto a la vista. */
export function dibujar(l: Lienzo, e: Ensayo, i: number, u: number, segundos: number): number {
  const { ancho: W, alto: H, rgba, inverso } = l;
  const { o, derecha, arriba, frente, mira } = ejes(e, i, u);
  const foco = Math.min(W, H) / 2 / Math.tan(MEDIA_APERTURA);
  const lejos = Math.hypot(...resta(mira, o)) * 5;
  const cerca = e.maqueta.largo * 0.05;
  const niebla = (inv: number) => { const n = 1 / (1 + lejos * inv); return n * n; };
  const celda = Math.max(0.5, e.maqueta.largo);

  /** Si ese punto de la pantalla, a esa profundidad, cae en un cuadro oscuro del piso. */
  const cuadro = (x: number, y: number, inv: number) => {
    const s = (x - W / 2) / foco;
    const t = (H / 2 - y) / foco;
    return (Math.floor((o[0] + (frente[0] + arriba[0] * t + derecha[0] * s) / inv) / celda) + Math.floor((o[2] + (frente[2] + arriba[2] * t + derecha[2] * s) / inv) / celda)) & 1;
  };

  // Cielo y suelo. La cámara no se inclina de lado: la distancia al suelo es la misma en toda la fila.
  for (let y = 0; y < H; y++) {
    const sube = frente[1] + (arriba[1] * (H / 2 - y)) / foco;
    const inv = sube < -1e-4 ? -sube / o[1] : 0;
    const [r, g, b] = inv ? mezcla(SUELO, HORIZONTE, niebla(inv)) : mezcla(HORIZONTE, CIELO, Math.min(1, sube * 1.8));
    const contraste = 13 * (1 - niebla(inv));
    inverso.fill(inv, y * W, (y + 1) * W);
    for (let x = 0, n = y * W * 4; x < W; x++, n += 4) {
      const baja = inv && cuadro(x, y, inv) ? contraste : 0;
      rgba[n] = r - baja; rgba[n + 1] = g - baja; rgba[n + 2] = b - baja; rgba[n + 3] = 255;
    }
  }

  const delSujeto = new Uint8Array(W * H);
  for (const cara of caras(e, i, u, segundos)) {
    let color = cara.color;
    if (!cara.plano) {
      const normal = unitario(cruz(resta(cara.p[1]!, cara.p[0]!), resta(cara.p[2]!, cara.p[0]!)));
      const n = punto(normal, resta(cara.p[0]!, o)) > 0 ? ([-normal[0], -normal[1], -normal[2]] as const) : normal;
      const luz = 0.56 + 0.14 * n[1] + 0.42 * Math.max(0, punto(n, SOL));
      color = [color[0] * luz, color[1] * luz, color[2] * luz];
    }
    // Se recorta lo que queda detrás de la cámara antes de proyectar.
    const vista = cara.p.map((q): V => { const d = resta(q, o); return [punto(d, derecha), punto(d, arriba), punto(d, frente)]; });
    const pantalla = vista.flatMap((q, k) => {
      const antes = vista.at(k - 1)!;
      const puntos: V[] = [];
      if (antes[2] >= cerca !== q[2] >= cerca) puntos.push(mezcla(antes, q, (cerca - antes[2]) / (q[2] - antes[2])));
      if (q[2] >= cerca) puntos.push(q);
      return puntos.map((r): V => [W / 2 + (foco * r[0]) / r[2], H / 2 - (foco * r[1]) / r[2], 1 / r[2]]);
    });
    for (let k = 2; k < pantalla.length; k++) triangulo(pantalla[0]!, pantalla[k - 1]!, pantalla[k]!, color, cara.sujeto ? 1 : 0, cara.cuadros);
  }
  return delSujeto.reduce((s, x) => s + x, 0);

  function triangulo(a: V, b: V, c: V, color: Color, sujeto: 0 | 1, cuadros?: boolean) {
    const [lleno, tenue] = [color, mezcla(color, [0, 0, 0], 0.1)];
    const [e1, e2] = [resta(b, a), resta(c, a)];
    const det = e1[0] * e2[1] - e1[1] * e2[0];
    if (Math.abs(det) < 1e-9) return;
    const [x0, x1] = [Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0])))];
    const [y0, y1] = [Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))), Math.min(H - 1, Math.floor(Math.max(a[1], b[1], c[1])))];
    const [ux, uy, vx, vy] = [e2[1] / det, -e2[0] / det, -e1[1] / det, e1[0] / det];
    for (let y = y0; y <= y1; y++) {
      let s = ux * (x0 - a[0]) + uy * (y - a[1]);
      let t = vx * (x0 - a[0]) + vy * (y - a[1]);
      for (let x = x0, n = y * W + x0; x <= x1; x++, n++, s += ux, t += vx) {
        if (s < -1e-9 || t < -1e-9 || s + t > 1.000000001) continue;
        const inv = a[2] + e1[2] * s + e2[2] * t;
        if (inv <= inverso[n]!) continue;
        inverso[n] = inv;
        delSujeto[n] = sujeto;
        const f = niebla(inv);
        if (cuadros) color = cuadro(x, y, inv) ? tenue : lleno;
        rgba[n * 4] = color[0] + (HORIZONTE[0] - color[0]) * f;
        rgba[n * 4 + 1] = color[1] + (HORIZONTE[1] - color[1]) * f;
        rgba[n * 4 + 2] = color[2] + (HORIZONTE[2] - color[2]) * f;
      }
    }
  }
}
