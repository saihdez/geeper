import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { BarraShady } from "@/components/shady-historial";
import { correr } from "@/lib/proceso";
import { publicar, publicaciones } from "../scripts/shady/publicar";

vi.mock("@/lib/proceso", () => ({ correr: vi.fn() }));
const inicio = "a".repeat(40);
const commit = "b".repeat(40);
const destino = "equipo/demo";
const url = "https://github.com/equipo/demo/pull/5";
const pedido = { repo: "demo", destino, inicio, commit, base: "main", rama: "trabajo", cantidad: 3 };
const tarea = { repo: "demo", rama: "shady/abc", ramaBase: "trabajo", estado: "integrada" };
const repos = { demo: "/demo" };
let abierta = false;
let fallo = "";
let remoto = inicio;
const llamadas = () => vi.mocked(correr).mock.calls.map(([cmd, args]) => [cmd, ...args].join(" "));

beforeEach(() => {
  abierta = false;
  fallo = "";
  remoto = inicio;
  vi.mocked(correr).mockReset().mockImplementation(async (cmd, args) => {
    const op = args[0]!;
    const respuestas: Record<string, string> = {
      remote: "git@github.com:equipo/demo.git", branch: "trabajo",
      "for-each-ref": `refs/remotes/origin/HEAD ${inicio} refs/remotes/origin/main\nrefs/remotes/origin/main ${inicio} \nrefs/heads/shady/abc padre \nrefs/heads/shady/def otro `,
      log: `posterior x ajeno\n${commit} anterior padre\nanterior base otro`,
      "rev-list": "3", "ls-remote": `ref: refs/heads/main\tHEAD\n${remoto}\tHEAD`,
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
  expect(cambios[1]).toMatchObject({ publicacion: { commit: "anterior", destino, url } });
  expect(llamadas().filter(l => l.startsWith("git push"))).toEqual([expect.stringContaining(commit + ":refs/heads/shady/publicar-")]);
  expect(llamadas().filter(l => l.includes("title="))).toHaveLength(1);
  expect(await publicaciones(repos, cambios)).toEqual([{ ...pedido, commit: "", cantidad: 0, url }]);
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

it("no sube si GitHub ya avanzó", async () => {
  remoto = "c".repeat(40);
  await expect(publicar("/demo", [tarea], pedido, vi.fn())).rejects.toThrow(/Actualiza/);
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

it("muestra el botón por repo incluso con tareas fijadas y luego sólo el enlace", () => {
  const pintar = (datos: typeof pedido & { url?: string }) => renderToStaticMarkup(createElement(BarraShady, {
    vista: { tipo: "nueva" }, repos: ["demo"], ir: () => {},
    historial: { charlas: [], publicaciones: [datos], marcas: { a: { fijada: true } }, recargar: async () => {},
      tareas: [{ id: "a", pedido: "Cambio", repo: "demo", estado: "integrada" }] },
  }));
  expect(pintar(pedido)).toContain("Publicar cambios");
  const html = pintar({ ...pedido, commit: "", url });
  expect(html).toContain(url);
  expect(html).not.toContain("Publicar cambios");
});
