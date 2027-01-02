import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CLASES, CLASES_SKILL, contar, lineaProblema, Revision, tocaRevisar } from "@/servicios/shady/seguridad";
import { atenderSeguridad } from "../scripts/shady/seguridad";
import es from "../mensajes/es/shady-seguridad.json";
import en from "../mensajes/en/shady-seguridad.json";

const F = "2026-12-24T12:00:00+00:00";
const base = { desde: F, texto: "algo", lugares: [{ archivo: "a.ts", linea: 3 }] };
const CRUDA = {
  version: 1, fecha: F, primera: F, commit: "abc", fallos: {}, arreglados: [],
  problemas: [
    { ...base, id: "clave-env", tipo: "clave", clase: "clave-env", nivel: "urgente", sigue: false, lugares: [{ archivo: ".env.local", linea: 1, sigue: false }] },
    { ...base, id: "paquete:next", tipo: "paquete", clase: "paquete", nivel: "pronto", paquete: { nombre: "next", directa: true, dev: false, versiones: [{ version: "1.0.0", arreglo: "1.0.1" }, { version: "2.0.0", arreglo: null }], avisos: [{ id: "GHSA-x", cvss: 9.5, texto: "x" }] } },
    { ...base, id: "codigo:regla", tipo: "codigo", clase: "una-clase-nueva", nivel: "menor", descartado: { motivo: "aceptado", fecha: F } },
  ],
};

describe("lo común", () => {
  const r = Revision.parse(CRUDA);
  it("cuenta sólo lo que sigue abierto y aguanta una clase que no conoce", () => {
    expect(contar(r)).toEqual({ urgente: 1, pronto: 1, menor: 0 });
    expect(contar(null)).toEqual({ urgente: 0, pronto: 0, menor: 0 });
    expect(r.problemas[2]!.clase).toBe("otro");
  });
  it("escribe cada problema en una línea para la IA", () => {
    expect(lineaProblema(r.problemas[0]!)).toBe("- [urgente] clave-env: .env.local:1 (sólo en la historia de git)");
    expect(lineaProblema(r.problemas[1]!)).toContain("next (directa): 1.0.0 → 1.0.1, 2.0.0 → sin versión arreglada · GHSA-x");
  });
  it("lo que queda a la vista al publicar tiene su clase, y dice si no había build que mirar", () => {
    const expuesto = { ...base, id: "build:mapa-publico", tipo: "codigo", clase: "mapa-publico", nivel: "pronto", texto: "Mapas", lugares: [{ archivo: ".next/static/a.js.map" }] };
    const con = Revision.parse({ ...CRUDA, publicado: null, problemas: [expuesto] });
    expect(con.publicado).toBeNull();
    expect(lineaProblema(con.problemas[0]!)).toBe("- [pronto] build:mapa-publico: .next/static/a.js.map · Mapas");
    expect(r.publicado).toBeUndefined();
  });
  it("revisa sola una vez al día, y antes sólo si el código cambió", () => {
    const horas = (n: number) => Date.parse(F) + n * 3_600_000;
    expect(tocaRevisar(null, "abc", horas(0))).toBe(true);
    expect(tocaRevisar(r, "abc", horas(23))).toBe(false);
    expect(tocaRevisar(r, "otro", horas(0.5))).toBe(false);
    expect(tocaRevisar(r, "otro", horas(2))).toBe(true);
    expect(tocaRevisar(r, "abc", horas(24))).toBe(true);
  });
  it("cada clase tiene sus textos en los dos idiomas", () => {
    for (const m of [es, en]) {
      expect(Object.keys(m.clase).sort()).toEqual([...CLASES].sort());
      expect(Object.keys(m.skills.clase).sort()).toEqual([...CLASES_SKILL].sort());
    }
  });
});

describe.skipIf(process.platform === "win32")("el servicio", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "seguridad-"));
  const repos = { geeper: dir };
  const nada = async () => ({});
  const recibido = () => readFileSync(path.join(dir, "args"), "utf8").split("\n").filter(Boolean);
  beforeAll(() => {
    const cli = path.join(dir, "cli");
    writeFileSync(cli, `#!/bin/sh\nprintf '%s\\n' "$@" > '${dir}/args'\ncase "$*" in *falla*) echo 'No encuentro ese problema.' >&2; exit 1;; esac\n`);
    chmodSync(cli, 0o755);
    vi.stubEnv("SEGURIDAD_CLI", cli);
    vi.stubEnv("SEGURIDAD_DATOS", dir);
    vi.stubEnv("SKILLS_CLI", path.join(dir, "sin-instalar"));
    vi.stubEnv("SKILLS_ESTADO", path.join(dir, "skills.json"));
    mkdirSync(path.join(dir, "geeper"));
    writeFileSync(path.join(dir, "geeper", "revision.json"), JSON.stringify(CRUDA));
  });
  afterAll(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });

  it("da el estado de cada repo y no toca los que no conoce", async () => {
    const [codigo, cuerpo] = (await atenderSeguridad("GET", ["seguridad"], repos, nada))!;
    expect(codigo).toBe(200);
    expect(cuerpo).toMatchObject({ instalado: true, repos: [{ repo: "geeper", trabajando: false, revision: { commit: "abc" } }] });
    expect((await atenderSeguridad("POST", ["seguridad", "otro"], repos, nada))![0]).toBe(404);
    expect((await atenderSeguridad("POST", ["seguridad", "constructor"], repos, nada))![0]).toBe(404);
    expect(await atenderSeguridad("GET", ["mapas"], repos, nada)).toBeNull();
  });
  it("guarda la decisión de la persona; un texto con guion no se vuelve una opción", async () => {
    const r = await atenderSeguridad("POST", ["seguridad", "geeper", "decision"], repos, async () => ({ id: "--hook", motivo: "aceptado", nota: "--nombre x" }));
    expect(r![0]).toBe(200);
    expect(recibido()).toEqual([dir, "--nombre", "geeper", "--descartar=--hook", "--motivo=aceptado", "--nota=--nombre x"]);
    await atenderSeguridad("POST", ["seguridad", "geeper", "decision"], repos, async () => ({ id: "clave-env", motivo: null }));
    expect(recibido().at(-1)).toBe("--reabrir=clave-env");
  });
  it("dice por qué no se pudo guardar", async () => {
    expect(await atenderSeguridad("POST", ["seguridad", "geeper", "decision"], repos, async () => ({ id: "falla", motivo: null }))).toEqual([409, { error: "No encuentro ese problema." }]);
  });
  it("skills: sin la herramienta no aparecen; con ella, sólo lo que falta mirar y lo que no se pudo revisar", async () => {
    const estado = async () => (await atenderSeguridad("GET", ["seguridad"], repos, nada))![1] as { skills?: unknown };
    expect((await estado()).skills).toBeUndefined();
    expect((await atenderSeguridad("POST", ["seguridad", "@skills"], repos, nada))![0]).toBe(409);
    vi.stubEnv("SKILLS_CLI", path.join(dir, "cli"));
    expect((await estado()).skills).toEqual({ resumen: null, trabajando: false });
    const s = (id: string) => ({ id, regla: "E2", nivel: "HIGH", clase: "datos", archivo: "SKILL.md", linea: 3, texto: "x" });
    writeFileSync(path.join(dir, "skills.json"), JSON.stringify({ version: 1, fecha: F, skills: {
      vista: { senales: [s("a")], vistas: ["a"] }, nueva: { senales: [s("a"), s("b")], vistas: ["a"] }, rota: { senales: [], vistas: [], fallo: "tardó demasiado" },
    } }));
    expect((await estado()).skills).toMatchObject({ resumen: { total: 3, pendientes: [{ skill: "nueva", senales: [{ id: "b" }] }], sinRevisar: ["rota"] } });
    expect((await atenderSeguridad("POST", ["seguridad", "@skills", "visto"], repos, async () => ({ skill: "nueva" })))![0]).toBe(200);
    expect(recibido()).toEqual(["--visto=nueva"]);
  });
  it("revisa a pedido", async () => {
    expect((await atenderSeguridad("POST", ["seguridad", "geeper"], repos, nada))![0]).toBe(202);
    await vi.waitFor(() => expect(recibido()).toEqual([dir, "--nombre", "geeper", "--breve"]));
  });
});
