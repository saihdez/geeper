import { expect, it } from "vitest";
import { compilar } from "@/lib/compilador";
import { pista } from "@/lib/esquema";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { proyectoDePrueba } from "./fixtures";

it("alarga sólo el último tramo bajo la transición y conserva el orden de las capas", () => {
  const p = proyectoDePrueba();
  p.assets["clip-01"]!.duracion = 2;
  const [primero, segundo] = pista(p, "visual").clips;
  primero!.ajuste = "contener";
  segundo!.transicion = { tipo: "luz", duracion: 0.4 };
  p.pistas.push({
    id: "extra", tipo: "video",
    clips: [{ id: "extra1", asset: "clip-03", inicio: 1, rango: { inicio: 0, duracion: 2 },
      transicion: { tipo: "luz", duracion: 0.2 }, opacidad: 0.6 }],
  });
  const { html, archivos } = compilar(p, PLANTILLAS_INICIALES[0]!.datos, "/m.wav", "/p", {}, { "clip-01": "/blur.mp4" });
  expect(archivos["assets/clip-01-fondo.mp4"]).toBe("/blur.mp4");
  for (const capa of ["b", "v"]) {
    expect(html).toContain(`id="${capa}-e01-0"`);
    expect(html).toMatch(new RegExp(`id="${capa}-e01-1"[^>]*data-start="2\\.000" data-duration="1\\.700"`));
  }
  const anims = JSON.parse(/const ANIMS = (.*);/.exec(html)![1]!) as { id: string; hasta: object }[];
  expect(anims.map((a) => a.id)).toEqual([
    "v-e02-0", "fuga-e02", "fuga-e02", "fuga-e02",
    "s-extra-0", "fuga-s-extra-0", "fuga-s-extra-0", "fuga-s-extra-0",
  ]);
  expect(anims[4]!.hasta).toEqual({ opacity: 0.6 });
});
