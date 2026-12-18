import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { BarraShady } from "@/components/shady-historial";
import { correr } from "@/lib/proceso";
import { publicar, publicaciones, publicarLote } from "../scripts/shady/publicar";

vi.mock("@/lib/proceso", () => ({ correr: vi.fn() }));
const inicio = "a".repeat(40);
const commit = "b".repeat(40);
const destino = "equipo/demo";
const url = "https://github.com/equipo/demo/pull/5";
const pedido = { repo: "demo", destino, inicio, commit, base: "main", rama: "trabajo", cantidad: 3, trabajos: 1 };
const tarea = { repo: "demo", rama: "shady/abc", ramaBase: "trabajo", estado: "integrada" };
const repos = { demo: "/demo" };
let abierta = false;
let fallo = "";
let remoto = inicio;
let local = inicio;
let cantidadActual = "3";
const llamadas = () => vi.mocked(correr).mock.calls.map(([cmd, args]) => [cmd, ...args].join(" "));

beforeEach(() => {
  abierta = false;
  fallo = "";
  remoto = local = inicio;
  cantidadActual = "3";
  vi.mocked(correr).mockReset().mockImplementation(async (cmd, args) => {
    const op = args[0]!;
    if (op === "fetch" && fallo !== "fetch") local = remoto;
    const respuestas: Record<string, string> = {
      remote: "git@github.com:equipo/demo.git", branch: "trabajo",
      "for-each-ref": `refs/remotes/origin/HEAD ${local} refs/remotes/origin/main\nrefs/remotes/origin/main ${local} \nrefs/heads/shady/abc padre \nrefs/heads/shady/def otro `,
      log: `posterior x ajeno\n${commit} anterior padre\nanterior base otro`,
      fetch: "", "merge-base": "", "rev-list": local === inicio ? "3" : cantidadActual, "ls-remote": `ref: refs/heads/main\tHEAD\n${remoto}\tHEAD`,
      push: "", api: args.includes("GET") && !abierta ? "" : url,
    };
    if (cmd === "gh" && !args.includes("GET") && fallo !== "crear") abierta = true;
    if (fallo === "crear" && args.some(a => a.startsWith("title="))) return { codigo: 1, stdout: "", stderr: "privado" };
    return { codigo: op === fallo ? 1 : 0, stdout: respuestas[op]!, stderr: "privado" };
  });
});

it("sólo ofrece integraciones de la rama actual y consulta sin red", async () => {
  expect(await publicaciones(repos, [tarea])).toEqual([pedido]);
  expect(await publicaciones(repos, [{ ...tarea, estado: "lista" }, { ...tarea, pc: true },
    { ...tarea, ramaBase: "otra" }, { ...tarea, rama: "shady/ausente" }])).toEqual([]);
  expect(llamadas().some(l => /gh |ls-remote|push /.test(l) && !l.includes("get-url"))).toBe(false);
});

it("sube hasta la última integración, guarda el enlace y no vuelve a publicar", async () => {
  const cambios = [{ ...tarea }, { ...tarea, rama: "shady/def" }];
  const guardar = vi.fn();
  expect(await publicar("/demo", cambios, pedido, guardar)).toEqual({ url });
  expect(guardar).toHaveBeenCalledTimes(2);
  expect(llamadas().some(l => l.startsWith("git fetch"))).toBe(false);
  expect(cambios[1]).toMatchObject({ publicacion: { commit: "anterior", destino, url } });
  expect(llamadas().filter(l => l.startsWith("git push"))).toEqual([expect.stringContaining(commit + ":refs/heads/shady/publicar-")]);
  expect(llamadas().filter(l => l.includes("title="))).toHaveLength(1);
  expect(await publicaciones(repos, cambios)).toEqual([{ ...pedido, commit: "", cantidad: 0, trabajos: 0, url }]);
  await expect(publicar("/demo", cambios, pedido, guardar)).rejects.toThrow();
});

it("reutiliza el PR abierto y bloquea el doble clic", async () => {
  abierta = true;
  const primero = publicar("/demo", [{ ...tarea }], pedido, vi.fn());
  await expect(publicar("/demo", [tarea], pedido, vi.fn())).rejects.toThrow(/Ya se/);
  expect(await primero).toEqual({ url });
  expect(llamadas().some(l => l.includes("title="))).toBe(false);
});

it("rechaza una confirmación vieja y permite reintentar si Git falló", async () => {
  const guardar = vi.fn();
  await expect(publicar("/demo", [tarea], { ...pedido, commit: inicio }, guardar)).rejects.toThrow();
  expect(llamadas().some(l => l.startsWith("git push"))).toBe(false);
  fallo = "push";
  await expect(publicar("/demo", [tarea], pedido, guardar)).rejects.toThrow(/subir/);
  expect(guardar).not.toHaveBeenCalled();
  expect(await publicaciones(repos, [tarea])).toEqual([pedido]);
});

it("actualiza la base si GitHub avanzó y publica los mismos commits confirmados", async () => {
  remoto = "c".repeat(40);
  await expect(publicar("/demo", [{ ...tarea }], pedido, vi.fn())).resolves.toEqual({ url });
  expect(llamadas().filter(l => l.startsWith("git fetch"))).toEqual([
    expect.stringContaining("refs/heads/main:refs/remotes/origin/main"),
  ]);
  expect(llamadas().filter(l => l.startsWith("git push"))).toHaveLength(1);
});

it("si falla la actualización conserva el pendiente y permite reintentar", async () => {
  remoto = "c".repeat(40);
  fallo = "fetch";
  const cambios = [{ ...tarea }];
  await expect(publicar("/demo", cambios, pedido, vi.fn())).rejects.toThrow(/No pude actualizar/);
  expect(llamadas().some(l => l.startsWith("git push"))).toBe(false);
  expect(await publicaciones(repos, cambios)).toEqual([pedido]);
  fallo = "";
  await expect(publicar("/demo", cambios, pedido, vi.fn())).resolves.toEqual({ url });
});

it("no sube si GitHub reescribió la base", async () => {
  remoto = "c".repeat(40);
  fallo = "merge-base";
  await expect(publicar("/demo", [tarea], pedido, vi.fn())).rejects.toThrow();
  expect(llamadas().some(l => l.startsWith("git push"))).toBe(false);
});

it("pide otra confirmación si GitHub ya incluye parte de los commits", async () => {
  cantidadActual = "2";
  remoto = "c".repeat(40);
  await expect(publicar("/demo", [tarea], pedido, vi.fn())).rejects.toThrow(/Cambió/);
  expect(await publicaciones(repos, [tarea])).toEqual([{ ...pedido, inicio: remoto, cantidad: 2 }]);
  expect(llamadas().some(l => l.startsWith("git push"))).toBe(false);
});

it("si la rama subió y el PR falló, mantiene el pendiente y permite recuperar el PR", async () => {
  const guardar = vi.fn();
  const cambios = [{ ...tarea }];
  fallo = "crear";
  await expect(publicar("/demo", cambios, pedido, guardar)).rejects.toThrow(/Se subió la rama/);
  expect(guardar).not.toHaveBeenCalled();
  expect(await publicaciones(repos, cambios)).toEqual([pedido]);
  abierta = true;
  expect(await publicar("/demo", cambios, pedido, guardar)).toEqual({ url });
  expect(llamadas().filter(l => l.includes("title="))).toHaveLength(1);
});

it("muestra el botón de publicación incluso con tareas fijadas y luego permite iniciar sesión y volver al PR", () => {
  const pintar = (datos: typeof pedido & { url?: string }) => renderToStaticMarkup(createElement(BarraShady, {
    vista: { tipo: "nueva" }, repos: ["demo"], ir: () => {},
    historial: { charlas: [], publicaciones: [datos], marcas: { a: { fijada: true } }, recargar: async () => {},
      tareas: [{ id: "a", pedido: "Cambio", repo: "demo", estado: "integrada" }] },
  }));
  expect(pintar(pedido)).toContain("Publicar cambios");
  const html = pintar({ ...pedido, commit: "", url });
  expect(html).toContain(`href="${url}"`);
  expect(html).toContain('href="https://github.com/login?return_to=%2Fequipo%2Fdemo%2Fpull%2F5"');
  expect(html).not.toContain("Publicar cambios");
  expect(html).not.toContain("Publicar solo");
});

it("agrupa el historial por repo aunque no haya repos habilitados para cambios", () => {
  const html = renderToStaticMarkup(createElement(BarraShady, {
    vista: { tipo: "nueva" }, repos: [], ir: () => {},
    historial: { charlas: [], publicaciones: [], marcas: {}, recargar: async () => {},
      tareas: [
        { id: "a", pedido: "Primera", repo: "demo", estado: "integrada", urlPr: url },
        { id: "b", pedido: "Segunda", repo: "demo", estado: "lista" },
        { id: "c", pedido: "Tercera", repo: "otro", estado: "integrada" },
      ] },
  }));
  expect(html).toContain("Cambios por repo");
  expect(html.match(/>demo</g)).toHaveLength(1);
  expect(html).toContain(">otro<");
  expect(html).toContain(`href="${url}"`);
  expect(html).not.toContain("Publicar cambios");
  expect(html).not.toContain("Publicar solo");
});

it("comprueba el lote completo antes de subir y rechaza cualquier confirmación obsoleta", async () => {
  const otro = { ...tarea, repo: "otro" };
  await expect(publicarLote({ ...repos, otro: "/otro" }, [tarea, otro],
    [pedido, { ...pedido, repo: "otro", commit: inicio }], vi.fn())).rejects.toThrow(/otro.*Cambió/);
  expect(llamadas().some(l => l.startsWith("git push"))).toBe(false);
});

it("publica juntos los trabajos integrados, conserva los éxitos y permite reintentar solo lo pendiente", async () => {
  const cambios = [{ ...tarea }, { ...tarea, rama: "shady/def" }, { ...tarea, repo: "otro" }];
  const todos = { ...repos, otro: "/otro" };
  const original = vi.mocked(correr).getMockImplementation()!;
  vi.mocked(correr).mockImplementation(async (cmd, args, opts) => {
    if (opts?.cwd === "/otro" && args[0] === "push") return { codigo: 1, stdout: "", stderr: "privado" };
    return original(cmd, args, opts);
  });
  const guardar = vi.fn();
  const res = await publicarLote(todos, cambios, [pedido, { ...pedido, repo: "otro" }], guardar);
  expect(res).toEqual([{ repo: "demo", url }, { repo: "otro", error: expect.stringContaining("subir") }]);
  expect(guardar).toHaveBeenCalledTimes(2);
  expect(llamadas().filter(l => l.startsWith("git push"))).toHaveLength(2);
  const pendientes = (await publicaciones(todos, cambios)).filter(p => p?.commit);
  expect(pendientes).toEqual([{ ...pedido, repo: "otro" }]);
});

it("detecta la integración aunque se haya eliminado la rama de la tarea", async () => {
  expect(await publicaciones(repos, [{ ...tarea, rama: "shady/borrada", commitIntegrado: "padre" }])).toEqual([pedido]);
});

it("avisa si no puede comprobar un repositorio al abrir la confirmación", async () => {
  fallo = "log";
  await expect(publicaciones(repos, [tarea], true)).rejects.toThrow(/demo/);
  expect(llamadas().some(l => l.startsWith("git push"))).toBe(false);
});

it("muestra una única acción de publicación para todos los repos pendientes", () => {
  const html = renderToStaticMarkup(createElement(BarraShady, {
    vista: { tipo: "nueva" }, repos: ["demo", "otro"], ir: () => {},
    historial: { charlas: [], tareas: [], marcas: {}, recargar: async () => {},
      publicaciones: [pedido, { ...pedido, repo: "otro", destino: "equipo/otro" }] },
  }));
  expect(html.match(/>Publicar cambios</g)).toHaveLength(1);
  expect(html).toContain('aria-label="Cambios pendientes de demo"');
  expect(html).toContain('aria-label="Publicar solo demo"');
  expect(html).toContain('aria-label="Publicar solo otro"');
});
