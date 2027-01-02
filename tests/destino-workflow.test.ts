import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { enlaceWorkflows, leerDestinoWorkflow } from "@/lib/destino-workflow";
import { CATEGORIAS } from "@/lib/comfyui";

describe("destino de los workflows", () => {
  it("arma la dirección con la categoría y, si viene de una escena, el video y la escena", () => {
    expect(enlaceWorkflows({})).toBe("/workflows");
    expect(enlaceWorkflows({ categoria: "Video" })).toBe("/workflows?categoria=Video");
    expect(enlaceWorkflows({ categoria: "Imágenes", proyecto: "p1", escena: "e-2" }))
      .toBe("/workflows?categoria=Im%C3%A1genes&proyecto=p1&escena=e-2");
  });

  it("no manda el video sin la escena (no sabría dónde poner el resultado)", () => {
    expect(enlaceWorkflows({ categoria: "3D", proyecto: "p1" })).toBe("/workflows?categoria=3D");
  });

  it("lee de vuelta lo que arma", () => {
    const d = { categoria: "Audio y música", proyecto: "cmx12", escena: "esc_3" };
    expect(leerDestinoWorkflow(enlaceWorkflows(d).split("?")[1] ?? "")).toEqual(d);
  });

  it("ignora lo que no tiene la forma esperada", () => {
    expect(leerDestinoWorkflow("?categoria=<script>&proyecto=../x&escena=e1")).toEqual({});
    expect(leerDestinoWorkflow("?proyecto=p1")).toEqual({});
    expect(leerDestinoWorkflow("")).toEqual({});
  });

  it("cada enlace de la app apunta a una categoría que existe en el catálogo", () => {
    const dir = path.join(process.cwd(), "src/components");
    const usadas = new Set<string>();
    const recorrer = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) recorrer(p);
        else if (e.name.endsWith(".tsx")) {
          for (const m of fs.readFileSync(p, "utf8").matchAll(/<EnlaceWorkflows[^>]*categoria="([^"]+)"/g)) usadas.add(m[1] ?? "");
        }
      }
    };
    recorrer(dir);
    expect(usadas.size).toBeGreaterThanOrEqual(6);
    const validas = new Set(Object.values(CATEGORIAS));
    expect([...usadas].filter((c) => !validas.has(c))).toEqual([]);
  });
});

describe("«Poner en mi escena» al llegar desde una escena", () => {
  it("con destino ofrece ponerlo directo; sin destino, elegir el video", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { DestinoCtx, UsarEnVideo } = await import("@/components/workflows");
    const boton = createElement(UsarEnVideo, { corrida: "c1", archivo: "salida.png" });
    const conDestino = renderToStaticMarkup(createElement(DestinoCtx.Provider, { value: { proyecto: "p1", escena: "e1" } }, boton));
    expect(conDestino).toContain("Poner en mi escena");
    expect(conDestino).toContain("En otro video");
    const sinDestino = renderToStaticMarkup(boton);
    expect(sinDestino).toContain("Usar en un video");
    expect(sinDestino).not.toContain("Poner en mi escena");
  });
});

it("los diez objetivos conservan su herramienta o su receta y la escena de origen", async () => {
  const { OBJETIVOS, abrirReceta, seccionReceta } = await import("@/lib/workflows-objetivos");
  const directos = { imagen: "/imagen", accion: "/nuevo?modo=accion", quitarFondo: "/fondo", musica: "/audio", foto3d: "/foto-a-3d" };
  const recetas = { cambiarFoto: "imagen", animarFoto: "nuevo", mejorarFoto: "imagen", mejorarVideo: "nuevo", videoFluido: "nuevo" };
  expect(OBJETIVOS.map(o => o.id).sort()).toEqual(Object.keys({ ...directos, ...recetas }).sort());
  for (const o of OBJETIVOS) {
    if (o.id in directos) {
      expect(o.enlace).toBe(directos[o.id as keyof typeof directos]);
      continue;
    }
    expect(o.recetas?.length).toBeGreaterThan(0);
    for (const id of o.recetas ?? []) {
      const destino = { proyecto: "p1", escena: "e1", categoria: "Video" };
      const url = new URL(abrirReceta({ id }, destino, o.id), "https://local.invalid");
      expect(url.pathname).toBe("/" + recetas[o.id as keyof typeof recetas]);
      expect(url.pathname).toBe("/" + seccionReceta({ id }));
      expect(Object.fromEntries(url.searchParams)).toEqual({ ...destino, receta: id, objetivo: o.id });
    }
  }
});
