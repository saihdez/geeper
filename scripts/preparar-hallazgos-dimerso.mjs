// Con las fuentes autorizadas de dimerso-landing en .archify/dimerso-escena:
// components/{discover,footers}, los dos DepthRail.* de home-software-development-company/dive
// en components/dive, messages/{es,en}.json, public/img/species y
// public/img/water/caustics.webp, components/common/{Icon.tsx,PageDive.module.css},
// components/other-pages/{pricing,applied/Applied.module.css}, data/{es,en}/precios.json,
// data/site.ts, data/pricing/*.json, data/{es,en}/ai.json y other-pages/ai/{DayPicker.tsx,AiPage.module.css}. No se ejecutan scripts del sitio capturado.
// También components/common/Emph.*, other-pages/{services/{DivePlan.*,profile.ts},
// ocean/{OceanHero.tsx,Ocean.module.css,motion.ts,scene/}} y data/{es,en}/{services-page,ocean}.json.
// proceduralSwim.ts y modelos/ son los mismos de preparar-escena-dimerso.mjs.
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

// La escena de /ocean sólo se carga en esa página, no en cada pestaña.
const escena = await build({
  entryPoints: [path.join(raiz, "components/other-pages/ocean/scene/createOceanScene.ts")],
  alias: { "@/components/homes/home-software-development-company/dive/scene/proceduralSwim": path.join(raiz, "proceduralSwim.ts") },
  bundle: true, minify: true, platform: "browser", format: "iife", globalName: "GeeperOcean",
  banner: { js: "/*! " + await readFile("node_modules/three/LICENSE", "utf8") + " */" },
  target: "es2020", legalComments: "inline", write: false,
});
let ocean = escena.outputFiles[0].text;
for (const id of ["dolphin", "humpback", "sailfish", "hammerhead", "olive-ridley"]) {
  const modelo = await readFile(path.join(raiz, "modelos", id + ".glb"));
  ocean = ocean.replaceAll("/models/species/" + id + ".glb", "data:model/gltf-binary;base64," + modelo.toString("base64"));
}
if (/<\/script|\/models\/species\//i.test(ocean)) throw new Error("Escena incompatible");
await writeFile(path.join(raiz, "oceano.js"), ocean);
console.error("SHA-256 oceano.js", createHash("sha256").update(ocean).digest("hex"));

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
      b.onResolve({ filter: /^next\/image$/ }, () => ({ path: "foto", namespace: "foto" }));
      b.onLoad({ filter: /.*/, namespace: "foto" }, () => ({
        loader: "jsx", resolveDir: raiz,
        contents: 'export default function Image({alt,className}) { return <img alt={alt} className={className} style={{width:"100%",height:"100%",objectFit:"cover"}} src="' + fotos.humpback + '"/> }',
      }));
      b.onLoad({ filter: /OceanHero\.tsx$/ }, async a => ({
        contents: (await readFile(a.path, "utf8"))
          .replace('import("./scene/createOceanScene")', 'Promise.resolve(globalThis.GeeperOcean)')
          .replace('`plate-${held}`', '`gw-plate-${held}`'),
        loader: "tsx",
      }));
      b.onResolve({ filter: /^next\/link$/ }, () => ({ path: path.resolve("scripts/enlaces-dimerso.jsx") }));
      // Sólo las claves locales de los componentes. La copia no lleva analítica ni el servidor.
      b.onResolve({ filter: /^(@\/schemas\/contact|@vercel\/analytics|@\/components\/analytics\/consent)$/ },
        a => ({ path: a.path, namespace: "local" }));
      b.onLoad({ filter: /.*/, namespace: "local" }, () => ({
        contents: 'export const PLAN_KEY="dimerso:plan", AI_PICK_KEY="dimerso:ai-pick", track=()=>{}, gaEvent=()=>{};',
      }));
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
