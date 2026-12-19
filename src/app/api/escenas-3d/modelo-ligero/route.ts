import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { binBlender, entornoBlender } from "@/lib/blender";
import { correr } from "@/lib/proceso";
import { RAIZ_REPO } from "@/lib/rutas";

const MAX = 64 * 1024 * 1024;
let ocupado = false;

// No permitir referencias externas que el importador pueda leer del equipo.
function modeloEstatico(b: Buffer) {
  if (b.length < 20 || b.toString("ascii", 0, 4) !== "glTF" || b.readUInt32LE(4) !== 2 ||
      b.readUInt32LE(8) !== b.length || b.toString("ascii", 16, 20) !== "JSON") return false;
  const fin = 20 + b.readUInt32LE(12);
  if (fin > b.length || fin > 8 * 1024 * 1024) return false;
  try {
    const g = JSON.parse(b.toString("utf8", 20, fin));
    return g.buffers.length === 1 && !("uri" in g.buffers[0]) &&
      (g.images ?? []).every((i: object) => !("uri" in i) && "bufferView" in i) &&
      !g.animations?.length && !g.skins?.length && g.meshes.length > 0 &&
      g.meshes.every((m: { primitives: { targets?: unknown; mode?: number }[] }) =>
        m.primitives.every(p => !p.targets && (p.mode ?? 4) === 4));
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const perfil = new URL(req.url).searchParams.get("perfil");
  if (!perfil || !["ligero", "medio", "detalle"].includes(perfil)) return new Response(null, { status: 400 });
  if (ocupado) return new Response(null, { status: 409 });
  const lector = req.body?.getReader();
  if (!lector) return new Response(null, { status: 400 });
  ocupado = true;
  let dir;
  try {
    const partes = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      bytes += value.length;
      if (bytes > MAX) {
        await lector.cancel();
        return new Response(null, { status: 413 });
      }
      partes.push(value);
    }
    const modelo = Buffer.concat(partes);
    if (!modeloEstatico(modelo)) return new Response(null, { status: 422 });
    dir = await mkdtemp(path.join(tmpdir(), "geeper-glb-"));
    await writeFile(path.join(dir, "entrada.glb"), modelo);
    await correr(binBlender(), ["-b", "--factory-startup", "--offline-mode", "--disable-autoexec",
      "--python-exit-code", "1", "--python", path.join(RAIZ_REPO, "py/blender/modelo_ligero.py"), "--", dir, perfil],
    { env: entornoBlender(), signal: req.signal, timeout: 240_000 });
    const info = JSON.parse(await readFile(path.join(dir, "informe.json"), "utf8"));
    return new Response(new Uint8Array(await readFile(path.join(dir, "modelo.zip"))), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="modelo.zip"',
        "X-Triangulos": [info.original, ...info.niveles].join(","), "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(null, { status: 500 });
  } finally {
    ocupado = false;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
