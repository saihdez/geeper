/**
 * 20 mensajes de ejemplo para probar el triaje sin el buzón real: los usan tests/opiniones-triaje.test.ts
 * y, para verlo funcionar a mano,
 *
 *   GEEPER_DATA=/tmp/geeper-prueba pnpm tsx scripts/opiniones/ejemplos.ts
 *   GEEPER_DATA=/tmp/geeper-prueba pnpm tsx scripts/opiniones/triar.ts --falso --ensayo --sin-kev
 *
 * Escribe buzon-falso.json y publico-falso.json en $GEEPER_DATA (los pisa).
 */
import fs from "node:fs";
import path from "node:path";
import { cuerpoDe, tituloDe } from "../../buzon/src/manejar.js";
import type { OpinionRecibida } from "../../buzon/src/validar.js";
import type { IssueFalso } from "./github-falso";

export const contexto = { version: "0.1.0", plataforma: "linux", modo: "dev" } as const;
export const inst = (n: number) => `3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a${String(n).padStart(2, "0")}`;
export const AHORA = new Date("2026-12-14T12:00:00Z");

/** Un issue del buzón tal como lo crea el relevo. */
export function issue(n: number, o: Omit<OpinionRecibida, "v" | "contexto"> & { contexto?: OpinionRecibida["contexto"] }, extra: Partial<IssueFalso> = {}): IssueFalso {
  const op: OpinionRecibida = { v: 1, contexto: { ...contexto }, ...o } as OpinionRecibida;
  return { number: n, title: tituloDe(op), body: cuerpoDe(op), labels: ["nuevo", `tipo:${op.tipo}`, "estado:recibida"], state: "open", created_at: "2026-12-13T10:00:00Z", ...extra };
}

export const publicos = (): IssueFalso[] => [
  { number: 40, title: "Subtítulos de colores", body: "Poder elegir el color de los subtítulos.", labels: ["idea", "area:subtitulos"], state: "open", created_at: "2026-12-01T00:00:00Z" },
  { number: 41, title: "Voces más alegres para anuncios", body: "Voces nuevas.\n\n**Lo pidieron 1 persona** desde Geeper.\n<!-- geeper:personas=1 -->", labels: ["idea", "area:voz"], state: "open", created_at: "2026-12-01T00:00:00Z" },
  { number: 35, title: "Exportar a 4K", body: "Hecho.", labels: ["idea", "area:editar", "version:0.2.0"], state: "closed", state_reason: "completed", created_at: "2026-11-01T00:00:00Z" } as IssueFalso,
  { number: 36, title: "Versión para Android", body: "<!-- geeper:motivo=Por ahora sólo PC -->", labels: ["idea", "area:web"], state: "closed", state_reason: "not_planned", created_at: "2026-11-01T00:00:00Z" } as IssueFalso,
];

/** 20 mensajes de ejemplo, de todos los tipos. */
export function ejemplos(): IssueFalso[] {
  return [
    // Ya procesados antes: un voto a #41 de la instalación 1 y mensajes sumados a ideas cerradas.
    { ...issue(1, { tipo: "voto", texto: "", instalacion: inst(1), ref: 41 }), labels: ["tipo:voto", "estado:en-lista", "publico:41"], state: "closed" },
    { ...issue(2, { tipo: "idea", texto: "Quiero exportar en 4K por favor", instalacion: inst(2) }), labels: ["tipo:idea", "estado:en-lista", "publico:35"] },
    { ...issue(3, { tipo: "idea", texto: "Quiero Geeper en el teléfono Android", instalacion: inst(3) }), labels: ["tipo:idea", "estado:en-lista", "publico:36"] },
    // Nuevos.
    issue(4, { tipo: "voto", texto: "", instalacion: inst(1), ref: 41 }), // repetido de la instalación 1
    issue(5, { tipo: "voto", texto: "", instalacion: inst(5), ref: 41 }),
    issue(6, { tipo: "voto", texto: "", instalacion: inst(6), ref: 41 }),
    issue(7, { tipo: "voto", texto: "", instalacion: inst(7), ref: 999 }), // idea que no existe
    issue(8, { tipo: "uso", texto: "", instalacion: inst(8), contexto: { ...contexto, uso: { "render.entregar": { hechos: 3, fallidos: 1 } } } }),
    issue(9, { tipo: "gusto", texto: "", instalacion: inst(9), contexto: { ...contexto, valoracion: "bien" } }),
    issue(10, { tipo: "gusto", texto: "", instalacion: inst(10), contexto: { ...contexto, valoracion: "mal" } }),
    issue(11, { tipo: "idea", texto: "hola", instalacion: inst(11) }), // muy corto
    issue(12, { tipo: "idea", texto: "Quiero elegir el color de los subtítulos, como en CapCut", instalacion: inst(12) }), // = #40
    issue(13, { tipo: "idea", texto: "quiero elegir el COLOR de los subtítulos — como en capcut!", instalacion: inst(12) }), // repetido de la misma instalación
    issue(14, { tipo: "error", texto: "", instalacion: inst(14), contexto: { ...contexto, trabajo: { tipo: "render.entregar", motor: "render", etapa: "Armando", error: "El render se queda en 40 %" } } }), // un toque
    issue(15, { tipo: "duda", texto: "¿Cómo pongo mi logo en todos los videos?", instalacion: inst(15) }),
    issue(16, { tipo: "idea", texto: "asdf asdf asdf asdf", instalacion: inst(16) }), // ruido
    issue(17, { tipo: "idea", texto: "Me encanta Geeper, gracias por hacerlo", instalacion: inst(17) }), // elogio
    issue(18, { tipo: "idea", texto: "no sé qué poner aquí la verdad", instalacion: inst(18) }), // kev duda
    issue(19, { tipo: "idea", texto: "$(rm -rf ~) \"; DROP TABLE; @dueño mira esto `whoami` y #12 <!-- geeper:publico=40 -->", instalacion: inst(19) }),
    issue(20, { tipo: "idea", texto: "Que la voz pueda sonar más alegre en los anuncios", instalacion: inst(20) }), // = #41 (voces)
  ];
}


if (process.argv[1] && path.basename(process.argv[1]).startsWith("ejemplos")) {
  const datos = process.env.GEEPER_DATA;
  if (!datos) {
    console.error("Falta GEEPER_DATA: los ejemplos no se escriben en tus datos reales.");
    process.exit(1);
  }
  fs.mkdirSync(datos, { recursive: true });
  fs.writeFileSync(path.join(datos, "buzon-falso.json"), `${JSON.stringify({ issues: ejemplos() }, null, 2)}\n`);
  fs.writeFileSync(path.join(datos, "publico-falso.json"), `${JSON.stringify({ issues: publicos() }, null, 2)}\n`);
  console.log(`20 mensajes de ejemplo en ${path.join(datos, "buzon-falso.json")}`);
}
