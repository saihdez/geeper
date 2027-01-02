/**
 * Lo que viaja entre la tele y la página que la muestra (`/tv/tele`): funciones puras que usan los dos lados. La imagen
 * (H.264) y el sonido (sin comprimir) los saca de Android el servidor de scrcpy 5.2; Geeper los junta en una sola respuesta.
 */

/** Cada trozo de la respuesta: canal (1 byte), tamaño (4) y sus bytes. */
export const CANAL = { imagen: 0, sonido: 1, otraPestana: 2 } as const;

export function envolver(canal: number, datos: Uint8Array): Uint8Array {
  const r = new Uint8Array(5 + datos.length);
  r[0] = canal;
  new DataView(r.buffer).setUint32(1, datos.length);
  r.set(datos, 5);
  return r;
}

const vista = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

/** Junta lo que va llegando hasta tener una pieza entera. */
class Cinta {
  private b = new Uint8Array(0);
  poner(d: Uint8Array): void {
    const r = new Uint8Array(this.b.length + d.length);
    r.set(this.b);
    r.set(d, this.b.length);
    this.b = r;
  }
  /** Una pieza de cabecera fija y cuerpo de tamaño `largo(cabecera)`; null si todavía no llegó entera. */
  pieza(cabecera: number, largo: (c: DataView) => number): Uint8Array | null {
    if (this.b.length < cabecera) return null;
    const total = cabecera + largo(vista(this.b));
    if (this.b.length < total) return null;
    const r = this.b.slice(0, total);
    this.b = this.b.subarray(total);
    return r;
  }
}

export class Separador {
  private cinta = new Cinta();
  leer(d: Uint8Array): { canal: number; datos: Uint8Array }[] {
    this.cinta.poner(d);
    const r = [];
    for (let p; (p = this.cinta.pieza(5, (c) => c.getUint32(1))); ) r.push({ canal: p[0]!, datos: p.subarray(5) });
    return r;
  }
}

export type Pieza =
  | { tipo: "medidas"; ancho: number; alto: number }
  | { tipo: "config"; datos: Uint8Array }
  | { tipo: "cuadro"; clave: boolean; us: number; datos: Uint8Array };

/** Un canal de scrcpy: 4 bytes con el códec y después piezas con cabecera de 12. */
export class LectorScrcpy {
  private cinta = new Cinta();
  /** El códec que anuncia el canal («h264», «raw»); vacío hasta que llega. */
  formato = "";
  leer(d: Uint8Array): Pieza[] {
    this.cinta.poner(d);
    if (!this.formato) {
      const codec = this.cinta.pieza(4, () => 0);
      if (!codec) return [];
      this.formato = String.fromCharCode(...codec).replace(/\0/g, "");
    }
    const r: Pieza[] = [];
    // El primer bit marca las medidas de la imagen, que no llevan cuerpo; si no, van las marcas, el tiempo y el tamaño.
    for (let p; (p = this.cinta.pieza(12, (c) => (c.getUint8(0) & 0x80 ? 0 : c.getUint32(8)))); ) {
      const v = vista(p);
      if (p[0]! & 0x80) r.push({ tipo: "medidas", ancho: v.getUint32(4), alto: v.getUint32(8) });
      else if (p[0]! & 0x40) r.push({ tipo: "config", datos: p.subarray(12) });
      else r.push({ tipo: "cuadro", clave: (p[0]! & 0x20) !== 0, us: (v.getUint32(0) & 0x1fffffff) * 2 ** 32 + v.getUint32(4), datos: p.subarray(12) });
    }
    return r;
  }
}

/** «avc1.640028»: el perfil y el nivel que dice el propio video (su SPS). */
export function codecH264(config: Uint8Array): string {
  for (let i = 0; i + 6 < config.length; i++) {
    if (config[i] === 0 && config[i + 1] === 0 && config[i + 2] === 1 && (config[i + 3]! & 0x1f) === 7) {
      return `avc1.${[...config.subarray(i + 4, i + 7)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return "avc1.640028";
}

/** El sonido como llega (16 bits, izquierda y derecha alternados) separado en sus dos lados, de -1 a 1. */
export function separarSonido(d: Uint8Array): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const n = d.length >> 2;
  const v = vista(d);
  const izquierda = new Float32Array(n);
  const derecha = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    izquierda[i] = v.getInt16(i * 4, true) / 0x8000;
    derecha[i] = v.getInt16(i * 4 + 2, true) / 0x8000;
  }
  return [izquierda, derecha];
}

/** Lo que multiplica el sonido según el control: hasta 1 es el original; de ahí a 2 lo refuerza hasta 3 veces. */
export const fuerza = (volumen: number) => (volumen <= 1 ? volumen ** 2 : 1 + (volumen - 1) * 2);

/** Los botones del control y su número en Android. */
export const TECLAS = { arriba: 19, abajo: 20, izquierda: 21, derecha: 22, elegir: 23, atras: 4, inicio: 3, borrar: 67, pausa: 85, siguiente: 87, anterior: 88 } as const;
export type Tecla = keyof typeof TECLAS;

interface Punto { x: number; y: number; ancho: number; alto: number }
export type Orden =
  | { tipo: "tecla"; tecla: Tecla; baja: boolean; repite: number }
  | { tipo: "texto"; texto: string }
  | ({ tipo: "toque"; fase: "baja" | "sube" | "mueve" } & Punto)
  | ({ tipo: "rueda"; pasos: number } & Punto);

/** La orden en el formato de scrcpy 5.2 (control_msg.c). */
export function codificarOrden(o: Orden): Uint8Array {
  if (o.tipo === "texto") {
    const t = new TextEncoder().encode(o.texto);
    const r = new Uint8Array(5 + t.length);
    r[0] = 1;
    vista(r).setUint32(1, t.length);
    r.set(t, 5);
    return r;
  }
  const r = new Uint8Array(o.tipo === "tecla" ? 14 : o.tipo === "toque" ? 32 : 21);
  const v = vista(r);
  if (o.tipo === "tecla") {
    v.setUint8(1, o.baja ? 0 : 1);
    v.setUint32(2, TECLAS[o.tecla]);
    v.setUint32(6, o.repite);
    return r;
  }
  const punto = (en: number) => { v.setUint32(en, o.x); v.setUint32(en + 4, o.y); v.setUint16(en + 8, o.ancho); v.setUint16(en + 10, o.alto); };
  if (o.tipo === "toque") {
    v.setUint8(0, 2);
    v.setUint8(1, { baja: 0, sube: 1, mueve: 2 }[o.fase]);
    v.setBigInt64(2, -2n); // «un dedo»
    punto(10);
    v.setUint16(22, o.fase === "sube" ? 0 : 0xffff);
    return r;
  }
  v.setUint8(0, 3);
  punto(1);
  v.setInt16(15, Math.max(-0x8000, Math.min(0x7fff, Math.round((o.pasos / 16) * 0x8000))));
  return r;
}
