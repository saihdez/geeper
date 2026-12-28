import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// En WSL el curl de Windows no ve el servidor de esta prueba: se usa el de Linux.
vi.mock("@/lib/explorador", () => ({ abrirPrograma: async () => {}, LUGAR: "linux", datosLocales: async () => "/nada" }));

import { activarAvisos, avisarTelefono, conGeeper, leerRespuesta, nombreFijo, preguntarTelefono, telefonoEn } from "@/servicios/telefono";

type Pedido = { ruta: string; cuerpo: { session_id?: string; tool_input?: { questions: { question: string }[] } } };
let pedidos: Pedido[] = [];
/** Lo que toca la persona; null = la pregunta queda esperando. */
let toca: string | null = "Sí";
const servidor = http.createServer((req, res) => {
  let datos = "";
  req.on("data", (d: Buffer) => (datos += d.toString()));
  req.on("end", () => {
    const cuerpo = JSON.parse(datos || "{}") as Pedido["cuerpo"];
    pedidos.push({ ruta: req.url!, cuerpo });
    if (req.url !== "/api/hooks/claude/permission") return void res.end("{}");
    if (toca === null) return;
    const q = cuerpo.tool_input!.questions[0]!.question;
    res.end(toca === "" ? "" : JSON.stringify({ hookSpecificOutput: { decision: { updatedInput: { answers: { [q]: toca } } } } }));
  });
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-telefono-"));
const op = (signal = new AbortController().signal) => ({ si: "Sí", no: "No", segundos: 5, signal });

beforeAll(async () => {
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  vi.stubEnv("GEEPER_PHONEBOX", `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`);
  vi.stubEnv("GEEPER_DATA", dir);
});
afterAll(() => {
  servidor.closeAllConnections();
  servidor.close();
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true });
});
beforeEach(() => {
  pedidos = [];
  toca = "Sí";
  activarAvisos(true);
});

describe("reconocer el teléfono", () => {
  it("distingue un iPhone y un Android de los discos y de un teclado de Apple", () => {
    const disco = "WPD|WD_BLACK|SWD\\WPDBUSENUM\\{A888}#0000";
    expect(telefonoEn(`${disco}\r\nHIDClass|Teclado|USB\\VID_05AC&PID_0250\\1`)).toBeNull();
    expect(telefonoEn(`${disco}\r\nUSBDevice|Mobile Device USB Composite Device|USB\\VID_05AC&PID_12A8\\0000`)).toEqual({ tipo: "iphone", nombre: "iPhone" });
    expect(telefonoEn("WPD|Pixel 8|USB\\VID_18D1&PID_4EE1\\3A")).toEqual({ tipo: "android", nombre: "Pixel 8" });
  });
});

describe("configurar PhoneBox", () => {
  it("suma lo de Geeper una sola vez y respeta el resto", () => {
    const antes = { port: 8765, lan: { port: 9000 }, claude: { typedAnswers: true }, pages: [{ id: "home" }] };
    const una = conGeeper(antes);
    expect(una).toMatchObject({ port: 8765, lan: { port: 9000, enabled: true, browserPanel: true }, claude: { typedAnswers: true, waitForPhone: true, answerQuestions: true } });
    expect(una.pages.map((p) => p.id)).toEqual(["geeper", "home"]);
    expect(conGeeper(una)).toEqual(una);
  });

  it("la dirección fija va primero, una sola vez, y sin perder las otras", () => {
    const una = conGeeper({ lan: { browserHosts: ["mi-pc.local"] }, claude: {}, pages: [] }, "pc.red.ts.net");
    expect(una.lan.browserHosts).toEqual(["pc.red.ts.net", "mi-pc.local"]);
    expect(conGeeper(una, "pc.red.ts.net")).toEqual(una);
    const sirve = (puerto: number, Proxy: string) => JSON.stringify({ Web: { [`pc.red.ts.net:${puerto}`]: { Handlers: { "/": { Proxy } } } } });
    expect(nombreFijo(sirve(443, "https+insecure://127.0.0.1:8766"))).toBe("pc.red.ts.net");
    expect(nombreFijo(sirve(443, "http://127.0.0.1:5000"))).toBe("ocupado");
    expect(nombreFijo(sirve(8766, "https+insecure://127.0.0.1:8766"))).toBeNull();
    expect(nombreFijo("{}")).toBeNull();
    expect(nombreFijo("Tailscale is stopped.")).toBeNull();
  });

  it("lee la versión y el cuerpo aunque antes venga un «100 Continue»", () => {
    expect(leerRespuesta("HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 200 OK\r\nX-Config-Version: 42\r\n\r\n{\"a\":1}")).toEqual({ estado: 200, version: "42", cuerpo: "{\"a\":1}" });
  });
});

describe("avisar y preguntar", () => {
  it("sólo es sí si la persona tocó «Sí»", async () => {
    expect(await preguntarTelefono("¿Borro «Fondo»?", op())).toBe(true);
    toca = "No";
    expect(await preguntarTelefono("¿Borro?", op())).toBe(false);
    toca = "otra cosa";
    expect(await preguntarTelefono("¿Borro?", op())).toBeNull();
    toca = "";
    expect(await preguntarTelefono("¿Borro?", op())).toBeNull();
  });

  it("si se contesta en la PC, retira la misma pregunta del teléfono", async () => {
    toca = null;
    const corte = new AbortController();
    const r = preguntarTelefono("¿Borro?", op(corte.signal));
    await vi.waitFor(() => expect(pedidos).toHaveLength(1));
    corte.abort();
    expect(await r).toBeNull();
    expect(pedidos[1]).toMatchObject({ ruta: "/api/hooks/claude/continued", cuerpo: { session_id: pedidos[0]!.cuerpo.session_id } });
  });

  it("apagado, no le habla a PhoneBox", async () => {
    activarAvisos(false);
    await avisarTelefono("Terminó", "ok");
    expect(await preguntarTelefono("¿Borro?", op())).toBeNull();
    expect(pedidos).toEqual([]);
  });

  it("si PhoneBox está cerrado, avisar no falla", async () => {
    vi.stubEnv("GEEPER_PHONEBOX", "http://127.0.0.1:1");
    await expect(avisarTelefono("Terminó", "ok")).resolves.toBeUndefined();
  });
});
