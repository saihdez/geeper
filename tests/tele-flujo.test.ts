/** Lo que viaja entre la tele y la página: los bytes de scrcpy 5.2 y cómo se parten. */
import { describe, expect, it } from "vitest";
import { CANAL, codecH264, codificarOrden, envolver, LectorScrcpy, Separador } from "@/lib/tele-flujo";

const hex = (d: Uint8Array) => Buffer.from(d).toString("hex");
const pieza = (cabecera: string, largo: number, cuerpo = "") => Buffer.from(cabecera + largo.toString(16).padStart(8, "0") + cuerpo, "hex");

describe("lo que manda la tele", () => {
  const video = Buffer.concat([
    Buffer.from("h264"), pieza("8000000000000780", 1080), pieza("4000000000000000", 8, "0000000167640028"),
    pieza("2000000100000002", 3, "aabbcc"), pieza("0000000100000003", 1, "dd"),
  ]);
  const esperado = [
    { tipo: "medidas", ancho: 1920, alto: 1080 },
    { tipo: "config", datos: "0000000167640028" },
    { tipo: "cuadro", clave: true, us: 2 ** 32 + 2, datos: "aabbcc" },
    { tipo: "cuadro", clave: false, us: 2 ** 32 + 3, datos: "dd" },
  ];

  it("se lee igual llegue como llegue partido", () => {
    for (const paso of [1, 7, 5000]) {
      const enviado = Buffer.concat([envolver(CANAL.imagen, video.subarray(0, 9)), envolver(CANAL.imagen, video.subarray(9))]);
      const s = new Separador();
      const l = new LectorScrcpy();
      const salio = [];
      for (let i = 0; i < enviado.length; i += paso) for (const t of s.leer(enviado.subarray(i, i + paso))) salio.push(...l.leer(t.datos));
      expect(salio.map((p) => ("datos" in p ? { ...p, datos: hex(p.datos) } : p))).toEqual(esperado);
    }
  });

  it("dice en qué formato llega cada canal, aunque venga partido", () => {
    const l = new LectorScrcpy();
    l.leer(Buffer.from([0, 0x72]));
    expect(l.formato).toBe("");
    l.leer(Buffer.from("aw"));
    expect(l.formato).toBe("raw");
    const comprimido = new LectorScrcpy();
    comprimido.leer(Buffer.from("opus"));
    expect(comprimido.formato).toBe("opus");
  });

  it("el códec sale del propio video", () => {
    expect(codecH264(Buffer.from("00000001674d4029ff", "hex"))).toBe("avc1.4d4029");
  });
});

// Los mismos bytes que comprueba scrcpy en test_control_msg_serialize.c.
describe("las órdenes del control", () => {
  it("teclas y texto", () => {
    expect(hex(codificarOrden({ tipo: "tecla", tecla: "elegir", baja: false, repite: 5 }))).toBe("0001000000170000000500000000");
    expect(hex(codificarOrden({ tipo: "texto", texto: "ñ" }))).toBe("0100000002c3b1");
  });

  it("clic y rueda", () => {
    const punto = { x: 100, y: 200, ancho: 1080, alto: 1920 };
    expect(hex(codificarOrden({ tipo: "toque", fase: "baja", ...punto }))).toBe("0200fffffffffffffffe00000064000000c804380780ffff0000000000000000");
    expect(hex(codificarOrden({ tipo: "rueda", pasos: -16, ...punto }))).toBe("0300000064000000c8043807800000800000000000");
  });
});
