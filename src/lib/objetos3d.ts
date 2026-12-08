/**
 * Las formas de «Un objeto en 3D», escritas en el lenguaje de Sculta (sculta.ts). Funciones puras: el código
 * se arma aquí y Sculta lo convierte en un GLB que Blender importa (py/blender/escena3d.py, plantilla_objeto).
 *
 * Reglas que lee Blender del GLB:
 * - Las piezas con material «principal» o «acento» toman los colores y el estilo que eligió la persona.
 * - `zona_texto` es una lámina delgada delante del lugar donde va el texto (la placa del trofeo, la cara de la
 *   moneda): Blender escribe ahí con su fuente (la de Sculta no tiene tildes ni minúsculas) y la borra.
 * - Z hacia arriba y el frente mirando a -Y, como la cámara de las escenas.
 */
import { OBJETOS_3D, type Objeto3d } from "./escenas3d-catalogo";

export const ZONA_TEXTO = "zona_texto";

/** #rrggbb → «(r,g,b)» de 0 a 1, para `mat(color=…)` (función pura). */
export function colorSculta(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return "(0.8,0.8,0.8)";
  const c = [m[1], m[2], m[3]].map((h) => Math.round((parseInt(h!, 16) / 255) * 1000) / 1000);
  return `(${c.join(",")})`;
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const puntos = (p: [number, number][]) => `[${p.map(([x, y]) => `(${r4(x)},${r4(y)})`).join(",")}]`;

function puntosEstrella(): [number, number][] {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? 5 : 2.1;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}

function puntosCorazon(): [number, number][] {
  return Array.from({ length: 72 }, (_, i) => {
    const t = (2 * Math.PI * i) / 72;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [x * 0.3, y * 0.3];
  });
}

/** El cuerpo de cada objeto (`P` y `A`: los materiales principal y de acento ya escritos). */
const FORMAS: Record<Objeto3d, (P: string, A: string) => string[]> = {
  taza: (P) => [
    "_cuerpo = revolve([(0,0),(3.9,0),(4.1,0.4),(4.1,9.2),(4.25,9.6),(3.7,9.6),(3.7,0.8),(0,0.8)], segs=64)",
    "_asa = arc_tube(center=(4.1,0,4.8), rx=2.3, rz=2.9, start=-90, end=90, r=0.55)",
    `objeto = _cuerpo | add(_asa) | ${P} | smooth()`,
  ],
  botella: (P, A) => [
    `_vidrio = revolve([(0,0),(3.0,0),(3.2,0.5),(3.2,13),(2.6,15.5),(1.3,17.5),(1.2,20),(0,20)], segs=64) | ${P}`,
    `_tapa = cyl(1.35, 2.4, segs=48, at=(0,0,21)) | bevel(top_rim, 0.2, segs=2) | ${A}`,
    `_etiqueta = pipe(3.25, 3.15, 5, at=(0,0,7)) | ${A}`,
    "objeto = _vidrio | add(_tapa) | add(_etiqueta) | smooth()",
  ],
  trofeo: (P, A) => [
    "_copa = revolve([(0,9),(1.0,9.3),(3.6,11.5),(4.4,15.5),(4.5,17),(4.2,17),(4.1,15.5),(3.3,11.8),(0,10.2)], segs=64)",
    "_tallo = revolve([(0,3),(1.3,3),(0.6,4.5),(0.55,8),(1.1,9.4),(0,9.4)], segs=48)",
    "_asa1 = arc_tube(center=(3.75,0,14.2), rx=2.0, rz=2.0, start=-90, end=90, r=0.38)",
    "_asa2 = arc_tube(center=(-3.75,0,14.2), rx=2.0, rz=2.0, start=90, end=270, r=0.38)",
    `_oro = _copa | add(_tallo) | add(_asa1) | add(_asa2) | ${P}`,
    `_base = box(9, 7, 3, at=(0,0,1.5)) | bevel(vertical, 0.4, segs=2) | ${A}`,
    "objeto = _oro | add(_base) | smooth()",
    `${ZONA_TEXTO} = box(7.4, 0.05, 2.0, at=(0,-3.55,1.5))`,
  ],
  moneda: (P) => [
    "_disco = cyl(5, 0.7, segs=96, axis=y) | bevel(sharp, 0.08, segs=2)",
    "_borde = pipe(5, 4.4, 1.0, segs=96) | rot(90,0,0)",
    `objeto = _disco | add(_borde) | ${P} | smooth()`,
    `${ZONA_TEXTO} = box(6.2, 0.05, 3.6, at=(0,-0.42,0))`,
  ],
  letrero: (P, A) => [
    `_tabla = box(24, 1.6, 12, at=(0,0,14)) | bevel(vertical, 0.8, segs=3) | ${P}`,
    `_marco = box(25, 1.2, 13, at=(0,0.3,14)) | bevel(vertical, 1.0, segs=3) | ${A}`,
    `_patas = cyl(0.6, 8.5, at=(-8,0.3,4.25)) | add(cyl(0.6, 8.5, at=(8,0.3,4.25))) | ${A}`,
    "objeto = _tabla | add(_marco) | add(_patas) | smooth()",
    `${ZONA_TEXTO} = box(21, 0.05, 9.5, at=(0,-0.85,14))`,
  ],
  estrella: (P) => [`objeto = extrude2d(${puntos(puntosEstrella())}, -0.9, 0.9) | bevel(sharp, 0.25, segs=2) | rot(90,0,0) | ${P} | smooth()`],
  corazon: (P) => [`objeto = extrude2d(${puntos(puntosCorazon())}, -1.0, 1.0) | bevel(sharp, 0.35, segs=3) | rot(90,0,0) | ${P} | smooth()`],
  engranaje: (P, A) => [
    `_rueda = gear(14, m=0.7, h=1.6, bore=1.4) | rot(90,0,0) | ${P}`,
    `_cubo = pipe(1.9, 1.4, 2.4) | rot(90,0,0) | ${A}`,
    "objeto = _rueda | add(_cubo)",
  ],
};

/**
 * El programa de Sculta del objeto (función pura). Con `zona: false` la lámina del texto no se exporta
 * (para la vista previa, donde no hay texto).
 */
export function codigoObjeto(id: Objeto3d, colores: { principal: string; acento: string }, op: { zona?: boolean } = {}): string {
  const P = `mat("principal", color=${colorSculta(colores.principal)})`;
  const A = `mat("acento", color=${colorSculta(colores.acento)})`;
  const lineas = FORMAS[id](P, A);
  const zona = op.zona ?? true;
  return ['units("cm")', ...lineas.map((l) => (!zona && l.startsWith(`${ZONA_TEXTO} =`) ? `_${l}` : l))].join("\n") + "\n";
}

/** Si el objeto tiene dónde escribir (función pura). */
export const objetoConTexto = (id: Objeto3d) => OBJETOS_3D.find((o) => o.id === id)!.conTexto;
