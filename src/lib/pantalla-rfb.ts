/**
 * Ver y usar la pantalla de un programa abierto dentro de Geeper (pantalla-virtual.ts) desde el servidor: un cliente
 * mínimo de RFB, el protocolo de VNC, por el mismo socket privado que usa la vista. Sin programas ni paquetes nuevos.
 */
import net from "node:net";
import { crc32, deflateSync } from "node:zlib";

/** Píxeles de 4 bytes en el orden azul, verde, rojo, relleno. */
export interface Imagen { ancho: number; alto: number; px: Buffer }

const ESPERA_MS = 8000;
/** Lo que se pide de una vez: TigerVNC corta la conexión si junta más de 32 MB sin enviar, y la pantalla inicial pesa 44. */
const FRANJA = 8 * 1024 * 1024;

/** Un PNG de color sin transparencia. */
export function png({ ancho, alto, px }: Imagen): Buffer {
  const filas = Buffer.alloc((ancho * 3 + 1) * alto);
  let o = 0;
  for (let y = 0, i = 0; y < alto; y++) {
    o++; // Sin filtro.
    for (let x = 0; x < ancho; x++, i += 4) {
      filas[o++] = px[i + 2]!;
      filas[o++] = px[i + 1]!;
      filas[o++] = px[i]!;
    }
  }
  const trozo = (tipo: string, datos: Buffer) => {
    const cuerpo = Buffer.concat([Buffer.from(tipo, "latin1"), datos]);
    const b = Buffer.alloc(cuerpo.length + 8);
    b.writeUInt32BE(datos.length, 0);
    cuerpo.copy(b, 4);
    b.writeUInt32BE(crc32(cuerpo), cuerpo.length + 4);
    return b;
  };
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(ancho, 0);
  cab.writeUInt32BE(alto, 4);
  cab[8] = 8;
  cab[9] = 2;
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), trozo("IHDR", cab), trozo("IDAT", deflateSync(filas, { level: 4 })), trozo("IEND", Buffer.alloc(0))]);
}

/** Una parte de la imagen, reducida (promediando) para que su lado mayor no pase de `tope`. Nunca agranda. */
export function recortar(img: Imagen, r: { x: number; y: number; ancho: number; alto: number }, tope: number): Imagen {
  const k = Math.max(1, Math.max(r.ancho, r.alto) / tope);
  const ancho = Math.max(1, Math.round(r.ancho / k));
  const alto = Math.max(1, Math.round(r.alto / k));
  const px = Buffer.alloc(ancho * alto * 4);
  for (let y = 0, o = 0; y < alto; y++) {
    const y0 = r.y + Math.floor((y * r.alto) / alto);
    const y1 = Math.max(y0 + 1, r.y + Math.floor(((y + 1) * r.alto) / alto));
    for (let x = 0; x < ancho; x++, o += 4) {
      const x0 = r.x + Math.floor((x * r.ancho) / ancho);
      const x1 = Math.max(x0 + 1, r.x + Math.floor(((x + 1) * r.ancho) / ancho));
      let a = 0, v = 0, j = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let i = (yy * img.ancho + x0) * 4, fin = (yy * img.ancho + x1) * 4; i < fin; i += 4) {
          a += img.px[i]!;
          v += img.px[i + 1]!;
          j += img.px[i + 2]!;
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      px[o] = a / n;
      px[o + 1] = v / n;
      px[o + 2] = j / n;
    }
  }
  return { ancho, alto, px };
}

/** Cuántos píxeles cambiaron a simple vista entre dos capturas, en toda la pantalla o alrededor de un punto. */
export function distintos(a: Imagen, b: Imagen, cerca?: { x: number; y: number; radio: number }): number {
  if (a.ancho !== b.ancho || a.alto !== b.alto) return Infinity;
  const x0 = cerca ? Math.max(0, cerca.x - cerca.radio) : 0;
  const x1 = cerca ? Math.min(a.ancho, cerca.x + cerca.radio) : a.ancho;
  const y1 = cerca ? Math.min(a.alto, cerca.y + cerca.radio) : a.alto;
  let n = 0;
  for (let y = cerca ? Math.max(0, cerca.y - cerca.radio) : 0; y < y1; y++) {
    for (let i = (y * a.ancho + x0) * 4, fin = (y * a.ancho + x1) * 4; i < fin; i += 4) {
      if (Math.abs(a.px[i]! - b.px[i]!) > 24 || Math.abs(a.px[i + 1]! - b.px[i + 1]!) > 24 || Math.abs(a.px[i + 2]! - b.px[i + 2]!) > 24) n++;
    }
  }
  return n;
}

const TECLAS: Record<string, number> = {
  enter: 0xff0d, tab: 0xff09, escape: 0xff1b, backspace: 0xff08, delete: 0xffff, insert: 0xff63, home: 0xff50, end: 0xff57,
  pageup: 0xff55, pagedown: 0xff56, left: 0xff51, up: 0xff52, right: 0xff53, down: 0xff54, space: 0x20,
  ctrl: 0xffe3, shift: 0xffe1, alt: 0xffe9, super: 0xffeb,
};

/** El código de una letra o signo (los de fuera de Latin-1 van por su número Unicode). */
export function codigoLetra(letra: string): number {
  if (letra === "\n") return TECLAS.enter!;
  if (letra === "\t") return TECLAS.tab!;
  const c = letra.codePointAt(0)!;
  return c < 0x100 ? c : 0x01000000 + c;
}

/** «ctrl+shift+s» → los códigos en orden; null si alguna tecla no existe. */
export function codigosTecla(combinacion: string): number[] | null {
  const partes = combinacion === "+" ? ["+"] : combinacion.toLowerCase().split("+").map((p) => p.trim());
  const codigos = partes.map((p) => {
    const f = /^f([1-9]|1[0-2])$/.exec(p);
    return f ? 0xffbd + Number(f[1]) : (TECLAS[p] ?? ([...p].length === 1 ? codigoLetra(p) : null));
  });
  return codigos.includes(null) ? null : (codigos as number[]);
}

export interface Rfb {
  capturar: () => Promise<Imagen>;
  /** `botones`: 1 izquierdo, 2 medio, 4 derecho, 8/16 rueda arriba/abajo, 32/64 rueda izquierda/derecha. */
  puntero: (x: number, y: number, botones: number) => void;
  tecla: (codigo: number, abajo: boolean) => void;
  /** Cambia el tamaño de la pantalla (cuando nadie la mira y quedó en el inicial). */
  ajustar: (ancho: number, alto: number) => void;
  viva: () => boolean;
  cerrar: () => void;
}

/** Lee del socket la cantidad exacta de bytes que se pide, sin rearmar todo en cada trozo que llega. */
function lector(s: net.Socket): (n: number) => Promise<Buffer> {
  let trozos: Buffer[] = [];
  let hay = 0;
  let espera: { n: number; ok: (b: Buffer) => void; mal: (e: Error) => void } | null = null;
  let roto: Error | null = null;
  const entregar = () => {
    if (!espera || hay < espera.n) return;
    const todo = trozos.length === 1 ? trozos[0]! : Buffer.concat(trozos);
    const { n, ok } = espera;
    espera = null;
    trozos = todo.length > n ? [todo.subarray(n)] : [];
    hay = todo.length - n;
    ok(todo.subarray(0, n));
  };
  const romper = () => {
    roto ??= new Error("El programa se cerró.");
    espera?.mal(roto);
    espera = null;
  };
  s.on("data", (d) => {
    trozos.push(d);
    hay += d.length;
    entregar();
  });
  s.on("error", romper);
  s.on("close", romper);
  return (n) => new Promise((ok, mal) => {
    if (roto) return void mal(roto);
    espera = { n, ok, mal };
    entregar();
  });
}

/** Se conecta a la pantalla sin echar a la vista de la persona (sesión compartida). */
export async function conectarRfb(ruta: string): Promise<Rfb> {
  const s = net.connect(ruta);
  const leer = lector(s);
  const reloj = setTimeout(() => s.destroy(), ESPERA_MS);
  let ancho: number;
  let alto: number;
  try {
    await leer(12);
    s.write("RFB 003.008\n");
    const tipos = await leer((await leer(1))[0]!);
    if (!tipos.includes(1)) throw new Error("La pantalla pide una clave.");
    s.write(Buffer.from([1]));
    if ((await leer(4)).readUInt32BE() !== 0) throw new Error("La pantalla no aceptó la conexión.");
    s.write(Buffer.from([1]));
    const ini = await leer(24);
    ancho = ini.readUInt16BE(0);
    alto = ini.readUInt16BE(2);
    await leer(ini.readUInt32BE(20));
  } catch (e) {
    s.destroy();
    throw e;
  } finally {
    clearTimeout(reloj);
  }
  // 32 bits, color directo, azul-verde-rojo. Sin comprimir (es un socket local) y avisando si cambia de tamaño.
  s.write(Buffer.from([0, 0, 0, 0, 32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 16, 8, 0, 0, 0, 0]));
  s.write(Buffer.from([2, 0, 0, 2, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0x21]));

  let px = Buffer.alloc(ancho * alto * 4);
  let pedido: { ok: (i: Imagen) => void; mal: (e: Error) => void } | null = null;
  /** La fila donde empieza la franja pedida. */
  let fila = 0;
  const altoFranja = () => Math.min(alto - fila, Math.max(1, Math.floor(FRANJA / (ancho * 4))));
  const pedir = () => {
    const b = Buffer.alloc(10);
    b[0] = 3;
    b.writeUInt16BE(fila, 4);
    b.writeUInt16BE(ancho, 6);
    b.writeUInt16BE(altoFranja(), 8);
    s.write(b);
  };

  async function actualizar() {
    let cubierto = 0;
    for (let n = (await leer(3)).readUInt16BE(1); n > 0; n--) {
      const r = await leer(12);
      const [x, y, w, h] = [r.readUInt16BE(0), r.readUInt16BE(2), r.readUInt16BE(4), r.readUInt16BE(6)];
      if (r.readInt32BE(8) === -223) {
        [ancho, alto, cubierto, fila] = [w, h, 0, 0];
        px = Buffer.alloc(ancho * alto * 4);
        continue;
      }
      const datos = await leer(w * h * 4);
      for (let f = 0; f < h; f++) datos.copy(px, ((y + f) * ancho + x) * 4, f * w * 4, (f + 1) * w * 4);
      cubierto += w * h;
    }
    if (!pedido) return;
    if (cubierto >= ancho * altoFranja()) fila += altoFranja();
    if (fila < alto) return pedir();
    pedido.ok({ ancho, alto, px: Buffer.from(px) });
    pedido = null;
  }

  async function escuchar() {
    for (;;) {
      const tipo = (await leer(1))[0]!;
      if (tipo === 0) await actualizar();
      else if (tipo === 3) await leer((await leer(7)).readUInt32BE(3));
      else if (tipo !== 2) throw new Error("La pantalla respondió algo inesperado.");
    }
  }
  escuchar().catch((e: Error) => {
    s.destroy();
    pedido?.mal(e);
    pedido = null;
  });

  return {
    capturar: () => new Promise<Imagen>((ok, mal) => {
      if (s.destroyed) return void mal(new Error("El programa se cerró."));
      const tarde = setTimeout(() => {
        pedido = null;
        mal(new Error("La pantalla del programa no responde."));
      }, ESPERA_MS);
      pedido = { ok: (i) => (clearTimeout(tarde), ok(i)), mal: (e) => (clearTimeout(tarde), mal(e)) };
      fila = 0;
      pedir();
    }),
    puntero(x, y, botones) {
      const b = Buffer.from([5, botones, 0, 0, 0, 0]);
      b.writeUInt16BE(Math.min(Math.max(0, x), ancho - 1), 2);
      b.writeUInt16BE(Math.min(Math.max(0, y), alto - 1), 4);
      s.write(b);
    },
    tecla(codigo, abajo) {
      const b = Buffer.from([4, abajo ? 1 : 0, 0, 0, 0, 0, 0, 0]);
      b.writeUInt32BE(codigo, 4);
      s.write(b);
    },
    ajustar(w, h) {
      const b = Buffer.alloc(24);
      b[0] = 251;
      for (const i of [2, 16]) {
        b.writeUInt16BE(w, i);
        b.writeUInt16BE(h, i + 2);
      }
      b[6] = 1; // Un solo monitor.
      s.write(b);
    },
    viva: () => !s.destroyed,
    cerrar: () => void s.destroy(),
  };
}
