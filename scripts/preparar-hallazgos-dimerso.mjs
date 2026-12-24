// Con las fuentes autorizadas de dimerso-landing en .archify/dimerso-escena:
// components/{discover,footers}, los dos DepthRail.* de home-software-development-company/dive
// en components/dive, messages/{es,en}.json, public/img/species y
// public/img/water/caustics.webp, components/common/{Icon.tsx,PageDive.module.css},
// components/other-pages/{pricing,applied/Applied.module.css}, data/{es,en}/precios.json,
// data/site.ts, data/pricing/*.json, data/{es,en}/ai.json y other-pages/ai/{DayPicker.tsx,AiPage.module.css}. No se ejecutan scripts del sitio capturado.
// También components/common/Emph.*, other-pages/{services/{DivePlan.*,profile.ts},
// ocean/{OceanHero.tsx,Ocean.module.css,motion.ts,scene/}} y data/{es,en}/{services-page,ocean}.json.
// Además common/BubbleThread.*, other-pages/{ai/{Reading,AiStory}.tsx,delfin,cases,applied/Sections.tsx,services} y data/{es,en}/{cases,delfin}.json.
// También common/Surfacing.*, other-pages/about, data/{es,en}/about.json y ocean/{Why,OceanMotion,OceanChapters,FieldGuide,SeaMap}.tsx y geo.ts.
// Para Contacto: other-pages/contact, public/{img/contact,sky} y data/{es,en}/contact.json.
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

// Servicios utiliza el modelo procedural de services/sub y la marca de dive/scene/mark.ts.
const sub = await build({
  entryPoints: [path.join(raiz, "components/other-pages/services/sub/createSubScene.ts")],
  alias: { "@/components/homes/home-software-development-company/dive/scene/mark": path.join(raiz, "mark.ts") },
  bundle: true, minify: true, platform: "browser", format: "iife", globalName: "GeeperSub",
  banner: { js: "/*! " + await readFile("node_modules/three/LICENSE", "utf8") + " */" },
  target: "es2020", legalComments: "inline", write: false,
});
const submarino = sub.outputFiles[0].text;
if (/<\/script/i.test(submarino)) throw new Error("Submarino incompatible");
await writeFile(path.join(raiz, "submarino.js"), submarino);
console.error("SHA-256 submarino.js", createHash("sha256").update(submarino).digest("hex"));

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

// components/common/guide y components/other-pages/ai/{WhaleStage.tsx,scene}.
// Comparten Three y el agua. Sólo se incluye este paquete en IA y Nosotros.
const fauna = await build({
  stdin: { contents: 'export {createGuideScene} from "@/components/common/guide/createGuideScene"; export {createWhaleScene} from "@/components/other-pages/ai/scene/createWhaleScene";', resolveDir: raiz },
  alias: { "@": raiz, "@/components/homes/home-software-development-company/dive/scene/proceduralSwim": path.join(raiz, "proceduralSwim.ts") },
  bundle: true, minify: true, platform: "browser", format: "iife", globalName: "GeeperFauna",
  banner: { js: "/*! " + await readFile("node_modules/three/LICENSE", "utf8") + " */" },
  target: "es2020", legalComments: "inline", write: false,
});
let animales = fauna.outputFiles[0].text;
for (const id of ["dolphin", "humpback", "olive-ridley"]) {
  const modelo = await readFile(path.join(raiz, "modelos", id + ".glb"));
  animales = animales.replaceAll("/models/species/" + id + ".glb", "data:model/gltf-binary;base64," + modelo.toString("base64"));
}
if (/<\/script|\/models\/species\//i.test(animales)) throw new Error("Fauna incompatible");
await writeFile(path.join(raiz, "fauna.js"), animales);
console.error("SHA-256 fauna.js", createHash("sha256").update(animales).digest("hex"));

// El barco, la boya y el cielo sólo se necesitan en Contacto. Las texturas y
// el catálogo de estrellas deben funcionar también sin red y desde file://.
const contacto = await build({
  entryPoints: [path.join(raiz, "components/other-pages/contact/scene/createContactScene.ts")],
  bundle: true, minify: true, platform: "browser", format: "iife", globalName: "GeeperCielo",
  banner: { js: "/*! " + await readFile("node_modules/three/LICENSE", "utf8") + " */" },
  target: "es2020", legalComments: "inline", write: false,
});
let cielo = contacto.outputFiles[0].text;
for (const medio of ["img/contact/hull-diff.webp", "img/contact/hull-arm.webp", "img/contact/hull-nor.webp", "sky/stars.bin", "sky/moon.webp", "sky/milkyway.webp"]) {
  const datos = await readFile(path.join(raiz, "public", medio));
  const tipo = medio.endsWith(".bin") ? "application/octet-stream" : "image/webp";
  if (!cielo.includes("/" + medio)) throw new Error("Revisar recurso del cielo " + medio);
  cielo = cielo.replaceAll("/" + medio, "data:" + tipo + ";base64," + datos.toString("base64"));
}
if (/<\/script/i.test(cielo)) throw new Error("Cielo incompatible");
await writeFile(path.join(raiz, "cielo.js"), cielo);
console.error("SHA-256 cielo.js", createHash("sha256").update(cielo).digest("hex"));

const salida = await build({
  entryPoints: ["scripts/hallazgos-dimerso.jsx"], outdir: raiz,
  // Evitar nombres de clase cortos como .js, que también usa el html de la vista previa.
  alias: { "@": raiz }, bundle: true, minifySyntax: true, minifyWhitespace: true, jsx: "automatic",
  platform: "browser", format: "iife", globalName: "GeeperMar", target: "es2020",
  define: { "process.env.NODE_ENV": '"production"' }, legalComments: "inline",
  loader: { ".webp": "dataurl" }, write: false,
  plugins: [{
    name: "medios-locales",
    setup(b) {
      b.onResolve({ filter: /^\/img\/(water|contact)\// }, a => ({ path: path.join(raiz, "public", a.path) }));
      b.onResolve({ filter: /^(next\/image|foto)$/ }, () => ({ path: path.resolve("scripts/fotos-dimerso.jsx") }));
      b.onResolve({ filter: /^next\/font\/google$/ }, () => ({ path: "fuente", namespace: "fuente" }));
      b.onLoad({ filter: /.*/, namespace: "fuente" }, () => ({ contents: 'export const Caveat=()=>({variable:"gw-manuscrita"})' }));
      b.onLoad({ filter: /[/\\](ocean|about)[/\\].*\.tsx$/ }, async a => ({
        contents: (await readFile(a.path, "utf8"))
          .replace('import("./scene/createOceanScene")', 'Promise.resolve(globalThis.GeeperOcean)')
          .replaceAll('`plate-${', '`gw-plate-${')
          .replace(/"(ocean-[a-z-]+-title|about-[a-z-]+)"/g, '"gw-$1"'),
        loader: "tsx",
      }));
      b.onLoad({ filter: /(PageGuide|WhaleStage)\.tsx$/ }, async a => {
        const src = await readFile(a.path, "utf8");
        const carga = a.path.endsWith("WhaleStage.tsx") ? 'import("./scene/createWhaleScene")' : 'import("./createGuideScene")';
        if (!src.includes(carga)) throw new Error("Revisar la carga de fauna");
        const contents = src.replace(carga, "Promise.resolve(globalThis.GeeperFauna)")
          .replace(/^import .* from "@\/components\/sound\/.*";$/gm, "")
          .replace(/let songTimer = 0;[\s\S]*?scene = createWhaleScene/, "const listen = () => {}; scene = createWhaleScene")
          .replace("window.clearTimeout(songTimer);", "").replace("unsubscribe();", "");
        if (/SONG_GAP_MS|subscribeSound|songTimer/.test(contents)) throw new Error("Revisar la escena sin sonido");
        return { contents, loader: "tsx" };
      });
      b.onLoad({ filter: /Submersible\.tsx$/ }, async a => {
        const src = await readFile(a.path, "utf8");
        const carga = 'import("./sub/createSubScene")';
        if (!src.includes(carga)) throw new Error("Revisar la carga del submarino");
        return { contents: src.replace(carga, "Promise.resolve(globalThis.GeeperSub)"), loader: "tsx" };
      });
      b.onLoad({ filter: /ContactStage\.tsx$/ }, async a => ({
        contents: (await readFile(a.path, "utf8"))
          .replace('import("./scene/createContactScene")', 'Promise.resolve(globalThis.GeeperCielo)')
          .replace("function detectTier(): Tier {", "function detectTier(): Tier { if (!globalThis.GeeperCielo) return 'static';")
          .replace('import { lockScheme } from "@/components/theme/useTheme";', '')
          .replace('useEffect(() => lockScheme("dark"), []);', ''),
        loader: "tsx",
      }));
      b.onResolve({ filter: /^next\/link$/ }, () => ({ path: path.resolve("scripts/enlaces-dimerso.jsx") }));
      // Sólo las claves locales de los componentes. La copia no lleva analítica ni el servidor.
      b.onResolve({ filter: /^(@\/schemas\/contact|@vercel\/analytics|@\/components\/analytics\/consent)$/ },
        a => ({ path: a.path, namespace: "local" }));
      b.onLoad({ filter: /.*/, namespace: "local" }, () => ({
        contents: 'export const PLAN_KEY="dimerso:plan", AI_PICK_KEY="dimerso:ai-pick", track=()=>{}, gaEvent=()=>{};',
      }));
      b.onLoad({ filter: /fotos-dimerso\.jsx$/ }, async a => ({
        contents: (await readFile(a.path, "utf8")) + "\nfor(const [id,src] of Object.entries(" + JSON.stringify(fotos) + ")) fotos.set('/img/species/'+id+'.webp',src);",
        loader: "jsx",
      }));
      b.onLoad({ filter: /Discoveries\.tsx$/ }, async a => {
        const src = await readFile(a.path, "utf8");
        const ruta = '`/img/species/${current.id}.webp`';
        if (!src.includes(ruta)) throw new Error("Revisar las fotos de especies");
        return { contents: 'import { fotoEspecie } from "foto";\n' + src.replace(ruta, 'fotoEspecie(current.id)'), loader: "tsx" };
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
