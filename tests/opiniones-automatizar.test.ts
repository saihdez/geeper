import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aprobarDesdeTablero, vistaTablero } from "../scripts/opiniones/aprobar-tablero";
import { POST } from "@/app/api/opiniones/tablero/aprobar/route";
import { describe, expect, it, vi } from "vitest";
import { aprobado, procesar } from "../scripts/opiniones/automatizar";
import { propuesta } from "../scripts/opiniones/plan-local";
import { rama, validarArchivos, versionPublicada } from "../scripts/opiniones/entrega";
import { leerMensaje, type Gh } from "../scripts/opiniones/triaje";
import { almacenEnMemoria, githubFalso, type IssueFalso } from "../scripts/opiniones/github-falso";

const dueno = { id: 106780190 };
const comentario = (id: number, body: string) => ({ id, body, user: dueno, created_at: "2026-12-17", updated_at: "2026-12-17" });
const origen: IssueFalso = {
  number: 1,
  title: "Privado",
  body: "> Quiero más colores\n\n**Contacto** persona@example.com\n<!-- geeper:instalacion=" + "a".repeat(64) + " -->",
  labels: ["nuevo", "tipo:idea", "estado:recibida"],
  state: "open",
  created_at: "2026-12-16",
};
const datos = {
  titulo: "Ajustar colores en la vista previa",
  area: "editar",
  resumen: "Permitir escoger el color del texto antes de exportar.",
  pasos: ["Abrir el panel de propiedades", "Elegir un color para el título", "Actualizar la previsualización"],
  pruebas: "Verificar que la exportación conserva el color.",
};

describe("automatización del buzón", () => {
  it("solo admite una orden del dueño posterior al aviso vigente", () => {
    const a = comentario(2, "aviso"),
      b = comentario(3, "/aprobar");
    const ok = (...cs: (typeof a)[]) => aprobado([{ comentarios: [a, ...cs], aviso: 2, texto: "aviso" }]);
    expect(ok(b)).toBe(true);
    expect(ok(comentario(3, "/aprobar con texto"))).toBe(false);
    expect(aprobado([{ comentarios: [{ ...a, updated_at: "2026-12-18" }, b], aviso: 2, texto: "aviso" }])).toBe(false);
    expect(ok({ ...b, id: 1 })).toBe(false);
    expect(ok({ ...b, user: { id: 1 } })).toBe(false);
    expect(ok({ ...b, updated_at: "2026-12-18" })).toBe(false);
    expect(ok(b, comentario(4, "/cancelar"))).toBe(false);
    expect(ok(comentario(3, "/aprobar abcd"))).toBe(false);
    expect(aprobado([{ comentarios: [a, b], aviso: 2, texto: "cambio" }])).toBe(false);
  });
  it("respeta la última orden entre ambos hilos aunque se cancele en el otro", () => {
    const a = { aviso: 2, texto: "plan", comentarios: [comentario(2, "plan"), comentario(5, "/aprobar")] };
    const b = {
      aviso: 4,
      texto: "enlace",
      comentarios: [comentario(3, "/aprobar"), comentario(4, "enlace"), comentario(6, "/cancelar")],
    };
    expect(aprobado([b, a])).toBe(false);
    a.comentarios.push(comentario(7, "/aprobar"));
    expect(aprobado([a, b])).toBe(true);
    expect(aprobado([a, { ...b, texto: "otro plan" }])).toBe(false);
  });
  it("rechaza datos personales y cambios fuera de alcance", () => {
    expect(() => propuesta(leerMensaje(origen), { ...datos, titulo: "Enviar a persona@example.com" })).toThrow();
    expect(() => validarArchivos([])).toThrow("sin cambios");
    expect(() => validarArchivos([".github/workflows/escritorio.yml", "tests/a.test.ts"])).toThrow();
    expect(() => validarArchivos(["src/lib/color.ts"])).toThrow();
    validarArchivos(["src/lib/color.ts", "tests/color.test.ts"]);
  });
  it("no confunde otro commit o una compilación fallida con una publicación", async () => {
    const sha = "a".repeat(40);
    const gh = (head_sha: string, conclusion: string) => ({
      pedir: async () => ({ workflow_runs: [{ head_sha, head_branch: rama, status: "completed", conclusion, run_number: 10 }] }),
    });
    expect(await versionPublicada(gh("b".repeat(40), "success"), sha)).toBeNull();
    await expect(versionPublicada(gh(sha, "failure"), sha)).rejects.toThrow();
  });
  it.each(["privado", "buzon", "publico", "tablero"])("del plan a la entrega, aprobación en %s", async (modo) => {
    const abierto = modo !== "privado";
    const privado = almacenEnMemoria([structuredClone(origen)]),
      publico = almacenEnMemoria();
    const avisosPrivados = [comentario(1, "/aprobar")];
    const avisosPublicos: ReturnType<typeof comentario>[] = [];
    let id = 1;
    const sha = "1".repeat(40);
    const gh: Gh = {
      async pedir(metodo, ruta, cuerpo) {
        if (ruta === "/user") return dueno;
        if (ruta.includes("/actions/"))
          return {
            workflow_runs: [{ head_sha: sha, head_branch: rama, status: "completed", conclusion: "success", run_number: 123 }],
          };
        const almacen = ruta.includes("geeper-buzon") ? privado : publico;
        if (ruta.includes("/comments")) {
          const comentarios = almacen === privado ? avisosPrivados : avisosPublicos;
          if (metodo === "GET") return comentarios;
          const c = comentario(++id, (cuerpo as { body: string }).body);
          comentarios.push(c);
          return c;
        }
        if (ruta.endsWith("/labels")) return almacen.leer()[0]!.labels.push(...(cuerpo as { labels: string[] }).labels);
        const r = await githubFalso(almacen).fetch("https://api.github.com" + ruta, {
          method: metodo,
          body: JSON.stringify(cuerpo),
        });
        expect(r.ok).toBe(true);
        const resp = await r.json();
        return Array.isArray(resp) ? resp : { ...resp, user: dueno };
      },
    };
    const leer = () => leerMensaje(privado.leer()[0]!);
    const t = { plan: propuesta(leer(), datos), abierto };
    const ejecutar = vi.fn<Parameters<typeof procesar>[4] & object>(async (_n, _p, verificar, registrar, avanzar) => {
      avanzar?.("implementar");
      avanzar?.("test");
      avanzar?.("integrar");
      await verificar();
      registrar(sha);
    });
    const notificar = vi.fn();
    const vuelta = (cola = false) => procesar(gh, leer(), t, () => {}, ejecutar, notificar, cola);
    await vuelta();
    await vuelta();
    expect(avisosPrivados).toHaveLength(2);
    expect(avisosPublicos).toHaveLength(abierto ? 1 : 0);
    expect(avisosPrivados[1]!.body).toContain("`/aprobar`");
    if (abierto) {
      expect(avisosPrivados[1]!.body).toContain("https://github.com/saihdez/geeper/issues/1");
      expect(avisosPublicos[0]!.body).not.toContain("geeper-buzon");
    }
    expect(publico.leer()).toHaveLength(abierto ? 1 : 0);
    expect(ejecutar).not.toHaveBeenCalled();
    if (modo === "tablero") {
      const dir = mkdtempSync(join(tmpdir(), "geeper-aprobacion-"));
      try {
        const pendiente = notificar.mock.calls.at(-1)![2];
        expect(pendiente.fase).toBe("pendiente");
        const ticket = { numero: 1, titulo: t.plan.titulo, actualizado: 1, ...pendiente };
        writeFileSync(join(dir, "tablero.json"), JSON.stringify({ sincronizado: 1, tickets: [ticket] }));
        writeFileSync(join(dir, "plan-1.json"), JSON.stringify(t));
        const revision = pendiente.propuesta.revision;
        const aprobar = (api: Gh = gh) => aprobarDesdeTablero(api, dir, 1, revision);
        expect((await vistaTablero(dir, false)).tickets[0]?.propuesta).toBeUndefined();
        expect((await vistaTablero(dir, true)).tickets[0]?.propuesta).toEqual({ revision, plan: t.plan.cuerpo });
        expect(await aprobar({ pedir: async () => ({ id: 123 }) })).toBe(403);
        expect(await aprobarDesdeTablero(gh, dir, 2, revision)).toBe(409);
        expect(await aprobarDesdeTablero(gh, dir, 1, "a".repeat(64))).toBe(409);
        const idea = publico.leer()[0]!;
        const cuerpo = idea.body;
        idea.body = "plan editado";
        expect(await aprobar()).toBe(409);
        idea.body = cuerpo;
        avisosPrivados.push(comentario(++id, "/cancelar"));
        expect(await aprobar()).toBe(409);
        avisosPrivados.pop();
        expect(avisosPublicos).toHaveLength(1);
        expect(await Promise.all([aprobar(), aprobar()])).toContain(200);
        expect(await aprobar()).toBe(200);
        expect(avisosPublicos.map(c => c.body)).toEqual([avisosPublicos[0]!.body, "/aprobar"]);
        expect((await vistaTablero(dir, true)).tickets[0]?.fase).toBe("cola");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    } else (modo === "publico" ? avisosPublicos : avisosPrivados).push(comentario(++id, "/aprobar"));
    if (abierto) {
      const idea = publico.leer()[0]!;
      const cuerpo = idea.body;
      idea.body = "cambio sin revisar";
      await vuelta();
      expect(ejecutar).not.toHaveBeenCalled();
      idea.body = cuerpo;
    }
    await vuelta(true);
    expect(notificar).toHaveBeenLastCalledWith(1, datos.titulo, { fase: "cola" });
    expect(ejecutar).not.toHaveBeenCalled();
    notificar.mockClear();
    await vuelta();
    expect(notificar.mock.calls.map(c => c[2].fase)).toEqual(["desarrollo", "desarrollo", "pruebas", "publicacion", "publicacion"]);
    expect(publico.leer()).toHaveLength(1);
    expect(JSON.stringify(publico.leer())).not.toContain("persona@example.com");
    await vuelta();
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(publico.leer()[0]!.state).toBe("closed");
    expect(notificar).toHaveBeenLastCalledWith(1, datos.titulo, { fase: "cerrada", version: "0.1.123", sha });
    expect(leer().etiquetas).toContain("estado:hecha");
    expect(leer().etiquetas).toContain("version:0.1.123");
  });
});

it("la ruta solo acepta pedidos de esta PC y no permite elegir el comentario", async () => {
  const pedido = (origin: string) => POST(new Request("http://localhost:3300/api/opiniones/tablero/aprobar", {
    method: "POST",
    headers: { host: "localhost:3300", origin, "sec-fetch-site": "same-origin", "content-type": "application/json" },
    body: JSON.stringify({ numero: 1, revision: "a".repeat(64), body: "otro comentario" }),
  }));
  expect((await pedido("https://otro.example")).status).toBe(403);
  expect((await pedido("http://localhost:3300")).status).toBe(400);
});
