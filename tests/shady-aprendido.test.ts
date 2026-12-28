import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/shady/[...ruta]/route";
import { aprendidoEn, grupoDe, type EstadoAprendido, type Leccion } from "@/servicios/shady/aprendido";
import { pedirAShady } from "@/servicios/shady/cliente";
import { atenderAprendido, porConfirmar, proponerAprendido, reglasDe } from "../scripts/shady/aprendido";
import es from "../mensajes/es/shady-aprendido.json";
import en from "../mensajes/en/shady-aprendido.json";

vi.mock("@/servicios/shady/cliente", async (importOriginal) => ({ ...await importOriginal<typeof import("@/servicios/shady/cliente")>(), pedirAShady: vi.fn() }));

const L: Leccion = { id: "0a1b2c3d", repo: "geeper", regla: "Usa pnpm en este repo", porque: "", paso: "", senal: [], cita: "", origen: "ia", estado: "activa", creada: "2026-09-01", validada: "2026-09-01", veces: 1, usos: 0 };

describe("lo común", () => {
  it("lo que espera el sí va primero y una regla vieja se repasa", () => {
    const dia = (d: string) => Date.parse(d);
    expect(grupoDe({ ...L, estado: "propuesta" }, dia("2026-12-28"))).toBe("confirmar");
    expect(grupoDe(L, dia("2026-12-28"))).toBe("repasar");
    expect(grupoDe(L, dia("2026-10-01"))).toBe("valen");
    expect(grupoDe({ ...L, estado: "retirada" }, dia("2026-12-28"))).toBe("retiradas");
  });
  it("lee las reglas que propone una respuesta, y no una mención suelta", () => {
    expect(aprendidoEn("Listo.\n**Aprendido:** Los precios llevan impuestos\nComprobado:\n- [x] a — `b`")).toEqual(["Los precios llevan impuestos"]);
    expect(aprendidoEn("Lo que hemos aprendido: nada nuevo\nAprendido:\nAprendido: no")).toEqual([]);
  });
  it("los dos idiomas tienen los mismos textos", () => {
    const claves = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? claves(v, `${p}${k}.`) : [p + k]));
    expect(claves(en)).toEqual(claves(es));
  });
});

it("la pantalla sólo llega a las acciones que existen", async () => {
  vi.mocked(pedirAShady).mockImplementation(async () => Response.json({ ok: true }));
  const pedir = (f: typeof GET, method: string, ...ruta: string[]) => f(new Request("http://localhost/x", { method, ...(method === "POST" ? { body: "{}" } : {}) }), { params: Promise.resolve({ ruta }) });
  expect((await pedir(GET, "GET", "aprendido")).status).toBe(200);
  expect((await pedir(POST, "POST", "aprendido", L.id, "si")).status).toBe(200);
  expect((await pedir(POST, "POST", "aprendido", L.id, "borrar")).status).toBe(404);
});

// El comando vive en la PC del dueño, no en el repo: en CI no está.
describe.skipIf(!existsSync(path.join(os.homedir(), ".local/bin/aprende")))("con el comando de verdad y datos aparte", () => {
  let dir: string;
  beforeAll(() => { dir = mkdtempSync(path.join(os.tmpdir(), "aprende-")); vi.stubEnv("APRENDE_DIR", dir); });
  afterAll(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });
  const pedir = async (partes: string[], cuerpo: unknown = {}) => {
    const r = await atenderAprendido("POST", partes, ["geeper"], async () => cuerpo);
    return { estado: r![0], datos: r![1] as EstadoAprendido };
  };

  it("lo que escribe la persona vale ya; lo que propone un agente espera el sí", async () => {
    // Una regla que empieza con guion no se toma por una opción del comando.
    expect((await pedir(["aprendido"], { regla: "--nada de emojis en los botones", repo: "geeper" })).estado).toBe(200);
    await proponerAprendido("geeper", "Aprendido: Los montos van con dos decimales");
    expect(await porConfirmar()).toBe(1);
    expect(await reglasDe("geeper")).toContain("--nada de emojis");
    expect(await reglasDe("geeper")).not.toContain("decimales");
    expect(await reglasDe("farol")).toBe("");

    const { id } = (await pedir(["aprendido"], { regla: "Responde corto y sin rodeos", repo: "*" })).datos.lecciones.find((l) => l.estado === "propuesta")!;
    expect(await reglasDe("farol")).toContain("Responde corto");
    await pedir(["aprendido", id, "si"]);
    expect(await reglasDe("geeper")).toContain("decimales");
    await pedir(["aprendido", id, "editar"], { regla: "-Los montos van sin decimales" });
    expect(await reglasDe("geeper")).toContain("sin decimales");
    await pedir(["aprendido", id, "no"]);
    expect(await reglasDe("geeper")).not.toContain("decimales");
  });
  it("una lección que no existe se dice, y una ruta rara no llega al comando", async () => {
    expect((await pedir(["aprendido", "ffffffff", "si"])).estado).toBe(409);
    expect((await pedir(["aprendido", "--help", "si"])).estado).toBe(404);
  });
});
