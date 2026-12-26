import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";

const datos = mkdtempSync(path.join(tmpdir(), "geeper-editor-"));
process.env.GEEPER_DATA = datos;
afterAll(() => rmSync(datos, { recursive: true, force: true }));

const { editorDe } = await import("@/components/abrir-editor");
const { POST } = await import("@/app/api/biblioteca/route");
const { guardarMedio, leerMedio } = await import("@/servicios/artcraft-motor/medios");
const { anotarNegocio, leerPertenencias } = await import("@/lib/pertenencia");

const de = (clave: string, categoria: string, miniatura: string | null = "/x") => editorDe({ clave, categoria: categoria as "audio", titulo: "Mi & cosa", miniatura });

it("cada cosa de la Biblioteca se abre en el editor que le toca", () => {
  expect(de("medio:m_1", "audio")).toEqual({ programa: "SoundCraft", ruta: "/biblioteca/editar?m=m_1&n=Mi+%26+cosa" });
  expect(de("medio:m_1", "imagenes")).toMatchObject({ programa: "PhotoCraft" });
  expect(de("medio:m_1", "videos")).toMatchObject({ programa: "FilmCraft", ruta: expect.stringContaining("/biblioteca/editar") });
  expect(de("videos:p1", "videos")).toEqual({ programa: "FilmCraft", ruta: "/proyectos/p1/filmcraft" });
  expect(de("videos:p1", "videos", null)).toBeNull();
  expect(de("medio:m_1", "3d")).toMatchObject({ cuerpo: { token: "m_1" } });
  expect(de("3d:c1", "3d")).toMatchObject({ cuerpo: { corrida: "c1" } });
  expect(de("webs:w", "webs")).toMatchObject({ ruta: "/webs/w/disenar" });
  expect(de("invitaciones:i", "invitaciones")).toMatchObject({ ruta: "/invitaciones/i/a-mano" });
  expect(de("juegos:j", "juegos")).toBeNull();
});

/** Un WAV corto y en silencio. */
function wav() {
  const b = Buffer.alloc(44 + 1600);
  b.write("RIFF", 0); b.writeUInt32LE(36 + 1600, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(1600, 40);
  return b;
}
const subir = (campos: Record<string, string>) => {
  const f = new FormData();
  f.append("archivo", new File([new Uint8Array(wav())], "Mezcla.wav"));
  for (const [k, v] of Object.entries(campos)) f.append(k, v);
  return POST(new Request("http://127.0.0.1/api/biblioteca", { method: "POST", body: f }));
};

it("la copia editada de un audio queda aparte, con su nombre y en la misma marca", async () => {
  const original = await guardarMedio({ bytes: wav() }, { origen: "generado", nombre: "Voz" });
  anotarNegocio(`medio:${original.token}`, "farol");
  const r = await subir({ de: original.token, nombre: "Voz (editado)" });
  expect(r.status).toBe(201);
  const { token } = (await r.json()) as { token: string };
  expect(token).not.toBe(original.token);
  expect(await leerMedio(token)).toMatchObject({ clase: "audio", nombre: "Voz (editado)" });
  expect(leerPertenencias().get(`medio:${token}`)).toBe("farol");
});

it("sin un original de la Biblioteca, sólo se suben imágenes", async () => {
  expect((await subir({})).ok).toBe(false);
  expect((await subir({ de: "m_no-existe" })).ok).toBe(false);
});

it("cada página de «Editar» ofrece sólo lo que su app abre, y vuelve a esa página", async () => {
  const { abrirDesde } = await import("@/components/editar-a-mano");
  const e = (clave: string, categoria: string) => ({ clave, categoria: categoria as "audio", titulo: "Mi cosa", miniatura: "/x" });
  const foto = e("medio:m_1", "imagenes"), video = e("medio:m_2", "videos"), proyecto = e("videos:abc", "videos"), audio = e("medio:m_3", "audio");
  expect(abrirDesde("foto", foto)).toBe("/biblioteca/editar?m=m_1&n=Mi+cosa&desde=foto");
  expect(abrirDesde("video", video)).toContain("desde=video");
  expect(abrirDesde("video", proyecto)).toBe("/proyectos/abc/filmcraft");
  expect(abrirDesde("portada", foto)).toBe("/api/biblioteca/m_1");
  for (const x of [foto, video]) expect(abrirDesde("textos", x)).toContain("desde=textos");
  for (const [que, x] of [["foto", video], ["video", foto], ["portada", video], ["textos", proyecto], ["foto", audio], ["textos", audio]] as const) expect(abrirDesde(que, x), que).toBeNull();
});
