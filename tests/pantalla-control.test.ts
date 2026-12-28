import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ControlPantalla, esDelicada, type EventoPantalla, problemaDe, servirControl } from "@/lib/pantalla-control";
import { codigoLetra, codigosTecla, distintos, png, recortar, type Imagen } from "@/lib/pantalla-rfb";
import { esToque } from "@/lib/pantalla-virtual";

const lisa = (ancho: number, alto: number, v = 0): Imagen => ({ ancho, alto, px: Buffer.alloc(ancho * alto * 4, v) });

/** Una pantalla de mentira: contesta RFB, anota lo que recibe y al hacer clic se pinta entera (si `cambia`). */
function pantallaFalsa(ruta: string) {
  const p = { color: 10, cambia: true, clics: [] as [number, number][], teclas: [] as number[], alClic: () => {} };
  const servidor = net.createServer((s) => {
    let b = Buffer.alloc(0);
    let paso = 0;
    s.write("RFB 003.008\n");
    s.on("error", () => {});
    const comer = (n: number) => { const r = b.subarray(0, n); b = b.subarray(n); return r; };
    s.on("data", (d) => {
      b = Buffer.concat([b, d]);
      for (;;) {
        if (paso === 0) { if (b.length < 12) return; comer(12); s.write(Buffer.from([1, 1])); paso++; }
        else if (paso === 1) { if (!b.length) return; comer(1); s.write(Buffer.alloc(4)); paso++; }
        else if (paso === 2) { if (!b.length) return; comer(1); const i = Buffer.alloc(24); i.writeUInt16BE(200, 0); i.writeUInt16BE(100, 2); s.write(i); paso++; }
        else {
          const largo = { 0: 20, 2: 12, 3: 10, 4: 8, 5: 6 }[b[0]!];
          if (!largo || b.length < largo) return;
          const m = comer(largo);
          if (m[0] === 3) { const c = Buffer.alloc(16); c.writeUInt16BE(1, 2); c.writeUInt16BE(200, 8); c.writeUInt16BE(100, 10); s.write(Buffer.concat([c, Buffer.alloc(80_000, p.color)])); }
          if (m[0] === 4 && m[1]) p.teclas.push(m.readUInt32BE(4));
          if (m[0] === 5 && m[1]) { p.clics.push([m.readUInt16BE(2), m.readUInt16BE(4)]); if (p.cambia) p.color += 60; p.alClic(); }
        }
      }
    });
  });
  return new Promise<{ p: typeof p; cerrar: () => void }>((ok) => servidor.listen(ruta, () => ok({ p, cerrar: () => servidor.close() })));
}

describe("las imágenes y las teclas", () => {
  it("arma un PNG, reduce sin agrandar y cuenta lo que cambió", () => {
    expect(png(lisa(3, 2)).subarray(1, 4).toString()).toBe("PNG");
    expect(recortar(lisa(400, 200, 9), { x: 0, y: 0, ancho: 400, alto: 200 }, 100)).toMatchObject({ ancho: 100, alto: 50 });
    expect(recortar(lisa(40, 20), { x: 0, y: 0, ancho: 40, alto: 20 }, 100).ancho).toBe(40);
    expect(distintos(lisa(10, 10), lisa(10, 10, 100))).toBe(100);
    expect(distintos(lisa(10, 10), lisa(10, 10, 100), { x: 0, y: 0, radio: 2 })).toBe(4);
    expect(distintos(lisa(10, 10), lisa(9, 10))).toBe(Infinity);
  });
  it("entiende letras con tilde y combinaciones", () => {
    expect([codigoLetra("ñ"), codigoLetra("€"), codigoLetra("\n")]).toEqual([0xf1, 0x010020ac, 0xff0d]);
    expect(codigosTecla("Ctrl+Shift+S")).toEqual([0xffe3, 0xffe1, 0x73]);
    expect(codigosTecla("f12")).toEqual([0xffc9]);
    expect(codigosTecla("nada")).toBeNull();
  });
  it("distingue a la persona usando el programa del ratón de paso", () => {
    expect(esToque(Buffer.from([5, 1, 0, 0, 0, 0]))).toBe(true);
    expect(esToque(Buffer.from([5, 0, 0, 0, 0, 0]))).toBe(false);
    expect(esToque(Buffer.from([4, 1, 0, 0, 0, 0, 0, 65]))).toBe(true);
    expect(esToque(Buffer.from([4, 0, 0, 0, 0, 0, 0, 65]))).toBe(false);
    expect(esToque(Buffer.from([3, 1, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
  });
  it("rechaza lo que cae fuera, lo incompleto y lo que cierra el programa", () => {
    expect(problemaDe({ accion: "clic", x: 200, y: 5 }, 200, 100)).toMatch(/dentro/);
    expect(problemaDe({ accion: "arrastrar", x: 1, y: 1 }, 200, 100)).toMatch(/hasta_x/);
    expect(problemaDe({ accion: "tecla", teclas: "Alt+F4" }, 200, 100)).toMatch(/cierres/);
    expect(problemaDe({ accion: "tecla", teclas: "ctrl+s" }, 200, 100)).toBeNull();
  });
});

describe("lo que no se deshace", () => {
  it("pide permiso por lo que dice el paso, aunque la IA no lo marque", () => {
    for (const paso of ["Borra la hoja 2", "Elimina el título", "Envía el correo", "Publica el video", "Paga con la tarjeta", "Vacía la papelera", "Cierra el documento sin guardar", "Reemplaza el archivo que ya existe", "Delete the page", "Overwrites the file"]) expect(esDelicada(paso, []), paso).toBe(true);
  });
  it("no molesta con lo que se puede deshacer", () => {
    for (const paso of ["Comprueba el tamaño", "Comprime la imagen", "Abre la página 2", "Escribe «Borra esto» en la hoja", "Cierra el cuadro sin borrar nada", "Elige la caja vacía"]) expect(esDelicada(paso, []), paso).toBe(false);
  });
  it("mira también las teclas: cerrar un documento o borrar sin escribir encima", () => {
    const tecla = (teclas: string) => ({ accion: "tecla" as const, teclas });
    expect(esDelicada("Sigue", [tecla("ctrl+w")])).toBe(true);
    expect(esDelicada("Limpia el lienzo", [tecla("ctrl+a"), tecla("delete")])).toBe(true);
    expect(esDelicada("Corrige el número", [tecla("ctrl+a"), tecla("delete"), { accion: "escribir" as const }])).toBe(false);
    expect(esDelicada("Guarda", [tecla("ctrl+s")])).toBe(false);
  });
});

describe.runIf(process.platform !== "win32")("el asistente en la pantalla", () => {
  let dir: string;
  let f: Awaited<ReturnType<typeof pantallaFalsa>>;
  let c: ControlPantalla;
  let eventos: EventoPantalla[];
  const decir = (r: { content: { type: string; text?: string }[] }) => r.content.map((b) => b.text ?? "").join(" ");
  const usar = (o: object = {}) => c.llamar("usar", { pantalla: "p1", paso: "Toca el botón", acciones: [{ accion: "clic", x: 50, y: 40 }], ...o });
  beforeEach(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), "geeper-control-"));
    f = await pantallaFalsa(path.join(dir, "s"));
    c = new ControlPantalla(path.join(dir, "s"));
    eventos = [];
    c.empezar((e) => eventos.push(e));
  });
  afterEach(() => {
    c.cerrar();
    f.cerrar();
    rmSync(dir, { recursive: true, force: true });
  });

  it("actúa sobre lo que vio y sólo con esa captura", async () => {
    expect(decir(await usar())).toMatch(/Primero mira/);
    await c.llamar("mirar", {});
    // Las listas que llegan como texto se entienden igual.
    expect(decir(await usar({ acciones: JSON.stringify([{ accion: "clic", x: 50, y: 40 }]) }))).toMatch(/Hecho\. Captura p2/);
    expect(f.p.clics).toEqual([[50, 40]]);
    expect(eventos).toContainEqual({ tipo: "toque", x: 0.25, y: 0.4 });
    expect(decir(await usar())).toMatch(/ya no vale/);
    expect(f.p.clics).toHaveLength(1);
  });
  it("no toca si la pantalla cambió desde que la vio, y avisa si no pasó nada", async () => {
    await c.llamar("mirar", {});
    f.p.color = 200;
    expect(decir(await usar())).toMatch(/No hice nada: la pantalla cambió/);
    expect(f.p.clics).toHaveLength(0);
    f.p.cambia = false;
    expect(decir(await usar({ pantalla: "p2" }))).toMatch(/no cambió nada/);
  });
  it("lo delicado espera el sí de la persona", async () => {
    await c.llamar("mirar", {});
    const no = usar({ delicada: true });
    await expect.poll(() => eventos).toContainEqual({ tipo: "permiso", texto: "Toca el botón" });
    expect(c.responder(false)).toBe(true);
    expect(decir(await no)).toMatch(/no lo aprobó/);
    expect(f.p.clics).toHaveLength(0);
    const si = usar({ delicada: true });
    await expect.poll(() => c.responder(true)).toBe(true);
    await si;
    expect(f.p.clics).toHaveLength(1);
  });
  it("si la persona toca el programa, suelta el control", async () => {
    await c.llamar("mirar", {});
    f.p.alClic = () => c.tocado();
    expect(decir(await usar({ acciones: [{ accion: "clic", x: 5, y: 5 }, { accion: "esperar", ms: 100 }, { accion: "clic", x: 9, y: 9 }] }))).toMatch(/tomó el control: hice 1 de 3/);
    expect(f.p.clics).toHaveLength(1);
  });
  it("«terminado» pide una captura posterior a los cambios", async () => {
    await c.llamar("mirar", {});
    await usar();
    const con = (pantalla?: string) => c.llamar("terminar", { requisitos: [{ que: "El botón quedó marcado", estado: "cumplido", pantalla }] });
    expect(decir(await con())).toMatch(/Todavía no/);
    expect(decir(await con("p1"))).toMatch(/antes de tus cambios/);
    expect(decir(await con("p2"))).toMatch(/Anotado/);
    expect(eventos.at(-1)).toMatchObject({ tipo: "comprobado", requisitos: [{ estado: "cumplido", foto: expect.stringMatching(/^data:image\/png/) }] });
    expect(c.detener().sinComprobar).toBe(false);
  });
  it("avisa si usó el programa y no comprobó, y sin pedido no hace nada", async () => {
    await c.llamar("mirar", {});
    await usar();
    expect(c.detener().sinComprobar).toBe(true);
    expect((await c.llamar("mirar", {})).isError).toBe(true);
  });
  it("sirve las herramientas sólo a quien tiene la clave", async () => {
    const s = await servirControl(c);
    const pedir = (cuerpo: object, clave = s.clave) => fetch(s.url, { method: "POST", headers: { authorization: `Bearer ${clave}` }, body: JSON.stringify({ jsonrpc: "2.0", ...cuerpo }) });
    try {
      expect((await pedir({ id: 1, method: "tools/list" }, "otra")).status).toBe(401);
      expect((await pedir({ method: "notifications/initialized" })).status).toBe(202);
      const { result } = (await (await pedir({ id: 1, method: "tools/list" })).json()) as { result: { tools: { name: string }[] } };
      expect(result.tools.map((t) => t.name)).toEqual(["mirar", "usar", "terminar"]);
      const r = (await (await pedir({ id: 2, method: "tools/call", params: { name: "mirar", arguments: {} } })).json()) as { result: { content: { type: string }[] } };
      expect(r.result.content.map((b) => b.type)).toEqual(["text", "image"]);
    } finally {
      s.cerrar();
    }
  });
});
