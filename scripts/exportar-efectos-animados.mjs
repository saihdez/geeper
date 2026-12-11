// Exporta los efectos elegidos de PixelFX a hojas de cuadros + catalogo.json. Uso: node exportar.mjs <repo> <destino>
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, copyFileSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [repo, destino] = process.argv.slice(2).map((x) => resolve(x));
const lib = await import(pathToFileURL(join(repo, "tools/lib/fxlib.mjs")).href);
const ELEGIDOS = {
  "fire/campfire": ["Fogata", "fuego"], "fire/torch": ["Antorcha", "fuego"], "fire/fire-ring": ["Anillo de fuego", "fuego"], "fire/flame-pillar": ["Columna de fuego", "fuego"],
  "explosions/big-explosion": ["Gran explosión", "explosiones"], "explosions/small-explosion": ["Explosión chica", "explosiones"], "explosions/firework-burst": ["Fuegos artificiales", "explosiones"], "explosions/cartoon-pow": ["¡Pum!", "explosiones"],
  "arcane/portal": ["Portal", "magia"], "arcane/magic-circle-cast": ["Círculo mágico", "magia"], "arcane/mana-burst": ["Estallido de energía", "magia"], "holy/sunburst": ["Rayos de sol", "magia"],
  "lightning/lightning-strike": ["Rayo", "rayos"], "lightning/spark-arc": ["Chispas eléctricas", "rayos"], "lightning/plasma-ball": ["Bola de rayos", "rayos"],
  "weather/rain": ["Lluvia", "clima"], "weather/snow": ["Nieve", "clima"], "weather/aurora": ["Aurora", "clima"], "weather/fireflies": ["Luciérnagas", "clima"], "weather/cherry-blossoms": ["Pétalos", "clima"], "weather/falling-leaves": ["Hojas que caen", "clima"],
  "ui/confetti": ["Confeti", "celebrar"], "ui/level-up": ["Subida de nivel", "celebrar"], "pickups/coin-spin": ["Moneda", "celebrar"],
};
mkdirSync(destino, { recursive: true });
const efectos = [];
let total = 0;
for (const [id, [nombre, grupo]] of Object.entries(ELEGIDOS)) {
  const fx = await lib.loadEffect(id);
  const hoja = () => { const r = lib.renderFrames(fx, { actor: false, bg: "none", fps: 15 });
    // Menos tonos (color de 16 en 16, transparencia en 16 pasos): en pixel art no se nota y pesa menos de la mitad.
    for (const f of r.frames) {
      const p = f.clear;
      for (let i = 0; i < p.length; i += 4) {
        const alfa = Math.round(p[i + 3] / 17) * 17;
        for (let c = 0; c < 3; c++) p[i + c] = alfa ? Math.min(255, Math.round(p[i + c] / 16) * 16) : 0;
        p[i + 3] = alfa;
      }
    }
    return { r, s: lib.spriteSheet(fx, r, id.split("/")[1]) }; };
  const a = hoja(), b = hoja();
  const sha = (x) => createHash("sha256").update(x).digest("hex");
  if (sha(a.s.png) !== sha(b.s.png)) throw new Error(`${id}: dos corridas dan distinto`);
  const clave = id.split("/")[1];
  const png = join(destino, `${clave}.png`), webp = join(destino, `${clave}.webp`);
  writeFileSync(png, a.s.png);
  const w = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-c:v", "libwebp", "-lossless", "1", "-compression_level", "6", "-bitexact", webp]);
  if (w.status !== 0) throw new Error(`${id}: ${w.stderr}`);
  rmSync(png);
  const peso = statSync(webp).size;
  total += peso;
  const m = a.s.json.meta.pixelfx;
  efectos.push({ id: clave, nombre, grupo, ancho: a.r.w, alto: a.r.h, cuadros: a.r.n, columnas: m.columns, fps: a.r.fps, bucle: Boolean(fx.meta.loop), sha256: sha(readFileSync(webp)) });
  console.log(clave, `${a.r.w}x${a.r.h}`, a.r.n, "cuadros", fx.meta.loop ? "bucle" : "una vez", Math.round(peso / 1024), "KB");
}
copyFileSync(join(repo, "LICENSE"), join(destino, "LICENSE"));
writeFileSync(join(destino, "catalogo.json"), JSON.stringify({ origen: "https://github.com/patch-gg/pixelfx", licencia: "MIT", commit: process.env.COMMIT, efectos }, null, 1) + "\n");
console.log("total", Math.round(total / 1024), "KB");
