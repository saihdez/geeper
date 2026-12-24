// Con las fuentes autorizadas de dimerso-landing en .archify/dimerso-escena:
// components/{discover,footers}, los dos DepthRail.* de home-software-development-company/dive
// en components/dive, messages/{es,en}.json, public/img/species y
// public/img/water/caustics.webp. No se ejecutan scripts del sitio capturado.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const raiz = path.resolve(".archify/dimerso-escena");
const fotos = {};
for (const id of ["dolphin", "humpback", "sailfish", "hammerhead", "olive-ridley", "plankton", "sally-lightfoot", "puffer"]) {
  const foto = await readFile(path.join(raiz, "public/img/species", id + ".webp"));
  fotos[id] = "data:image/webp;base64," + foto.toString("base64");
}

const salida = await build({
  entryPoints: ["scripts/hallazgos-dimerso.jsx"], outdir: raiz,
  alias: { "@": raiz }, bundle: true, minify: true, jsx: "automatic",
  platform: "browser", format: "iife", globalName: "GeeperMar", target: "es2020",
  define: { "process.env.NODE_ENV": '"production"' }, legalComments: "inline",
  loader: { ".webp": "dataurl" }, write: false,
  plugins: [{
    name: "medios-locales",
    setup(b) {
      b.onResolve({ filter: /^\/img\/water\// }, a => ({ path: path.join(raiz, "public", a.path) }));
      b.onLoad({ filter: /Discoveries\.tsx$/ }, async a => {
        const src = await readFile(a.path, "utf8");
        const ruta = '`/img/species/${current.id}.webp`';
        if (!src.includes(ruta)) throw new Error("Revisar las fotos de especies");
        return { contents: src.replace(ruta, '(' + JSON.stringify(fotos) + ')[current.id]'), loader: "tsx" };
      });
    },
  }],
});
const archivo = ext => salida.outputFiles.find(f => f.path.endsWith(ext)).text;
// En el sitio de origen 1rem son 10px. No alterar el tamaño raíz de la réplica.
const css = archivo(".css").replace(/(\d*\.?\d+)rem\b/g, (_, n) => Number(n) * 10 + "px");
const js = archivo(".js") + "\nGeeperMar.iniciar(" + JSON.stringify(css) + ");";
if (/<\/script/i.test(js)) throw new Error("Paquete incompatible");
await writeFile(path.join(raiz, "hallazgos.js"), js);
console.log(createHash("sha256").update(js).digest("hex"));
