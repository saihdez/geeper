import { describe, expect, it } from "vitest";
import { argNivelCodex, bytesBase64, elegirPegadas, LIMITES_IMAGEN, nivelesPara, nombreArchivoImagen, pedidoConImagenes } from "@/lib/shady/imagenes";
import { argsClaude, argsCodex, Pedido } from "@/lib/shady/texto";

const MB = 1024 * 1024;
const png = (size: number, name = "image.png") => ({ name, type: "image/png", size });

describe("ShadyAI: imágenes pegadas y nivel", () => {
  it("al pegar, sólo entran imágenes; lo demás se ignora sin avisar", () => {
    const r = elegirPegadas([png(1000), { name: "a.html", type: "text/html", size: 10 }, { name: "b.jpg", type: "image/jpeg", size: 2000 }], []);
    expect(r.entran.map((a) => a.type)).toEqual(["image/png", "image/jpeg"]);
    expect(r.error).toBeNull();
  });

  it("una imagen muy grande no entra y dice el tope; las otras sí", () => {
    const r = elegirPegadas([png(LIMITES_IMAGEN.porImagen + 1, "grande.png"), png(1000, "chica.png")], []);
    expect(r.entran.map((a) => a.name)).toEqual(["chica.png"]);
    expect(r.error).toMatch(/tope es 4 MB/);
  });

  it("respeta el total y la cantidad, contando las que ya estaban", () => {
    expect(elegirPegadas([png(3 * MB)], [{ tamano: 3.5 * MB }]).error).toMatch(/juntas/);
    const llenas = Array.from({ length: LIMITES_IMAGEN.cantidad }, () => ({ tamano: 10 }));
    expect(elegirPegadas([png(10)], llenas)).toEqual({ entran: [], error: expect.stringMatching(/hasta 4 imágenes/) });
  });

  it("el pedido lleva nivel e imágenes, y el esquema rechaza lo que no es imagen", () => {
    const datos = Buffer.from("hola").toString("base64");
    const d = Pedido.parse({ modo: "cambiar", repo: "geeper", modelo: "opus", nivel: "high", pedido: "arregla el botón", imagenes: [{ nombre: "captura-1.png", tipo: "image/png", datos }] });
    expect(d.modo === "cambiar" && [d.nivel, d.imagenes.length]).toEqual(["high", 1]);
    expect(Pedido.parse({ modo: "cambiar", repo: "geeper", pedido: "sin nada" })).toMatchObject({ imagenes: [] });
    expect(() => Pedido.parse({ modo: "cambiar", repo: "geeper", pedido: "x x x", imagenes: [{ nombre: "a.svg", tipo: "image/svg+xml", datos }] })).toThrow();
    expect(() => Pedido.parse({ modo: "cambiar", repo: "geeper", pedido: "x x x", nivel: "turbo" })).toThrow();
    expect(bytesBase64(datos)).toBe(4);
  });

  it("Claude Code recibe el nivel con --effort y lee sólo la carpeta de las imágenes", () => {
    const a = argsClaude({ pedido: "x", rama: "r", modelo: "opus", sesion: "s", nueva: false, nivel: "max", carpetaImagenes: "/tmp/img/1" });
    expect(a.join(" ")).toMatch(/--add-dir \/tmp\/img\/1 --effort max --model opus --resume s$/);
    expect(argsClaude({ pedido: "x", rama: "r", modelo: "auto", nueva: true })).not.toContain("--effort");
  });

  it("Codex recibe el nivel como model_reasoning_effort (sin «max») y las imágenes sólo al empezar", () => {
    const nueva = argsCodex({ modelo: [], sinHerramientas: [], nivel: "max", imagenes: ["/a.png", "/b.png"] });
    expect(nueva.slice(0, 2)).toEqual(["exec", "--image=/a.png,/b.png"]);
    expect(nueva).toContain('model_reasoning_effort="xhigh"');
    expect(nueva.at(-1)).toBe("-");
    expect(argsCodex({ modelo: [], sinHerramientas: [], hilo: "h", imagenes: ["/a.png"] }).join(" ")).not.toContain("--image");
    expect(argNivelCodex("auto")).toEqual([]);
    expect(nivelesPara(true)).not.toContain("max");
  });

  it("nombra las imágenes sin salir de su carpeta y las menciona en el pedido", () => {
    expect(nombreArchivoImagen(0, { nombre: "../../etc/passwd.png", tipo: "image/png" })).toBe("01-etc-passwd.png");
    expect(nombreArchivoImagen(2, { nombre: "...", tipo: "image/webp" })).toBe("03-imagen.webp");
    expect(pedidoConImagenes("hazlo", [])).toBe("hazlo");
    expect(pedidoConImagenes("hazlo", ["/x/01-a.png"])).toMatch(/hazlo\n\nImágenes de contexto[\s\S]*- \/x\/01-a\.png$/);
  });
});
