// wgp.py falso para el post-proceso (tests/wan2gp.test.ts). Lo corre node, igual que wgp.py del mismo directorio.
// Valida como lo hace wgp.py real: la fuente tiene que existir, su extensión tiene que ser conocida y hay que
// elegir al menos un método. Escribe en «--output-dir», igual que wgp.py real, y si no viene cae al «out»
// de su propia carpeta.
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const ajustesRuta = args[args.indexOf("--process") + 1];
const ajustes = JSON.parse(fs.readFileSync(ajustesRuta, "utf8"));

console.log(`WanGP CLI Mode - Processing settings: ${ajustesRuta}`);
console.log(`PYTHONUNBUFFERED=${process.env.PYTHONUNBUFFERED}`);

if (args.includes("--dry-run")) {
  console.log("[DRY-RUN] Validation complete. 1/1 task(s) valid.");
  process.exit(0);
}

const fuente = String(ajustes.video_source || "");
if (!fs.existsSync(fuente)) {
  console.error(`Selected media file is missing: ${fuente}`);
  process.exit(1);
}
const ext = path.extname(fuente).toLowerCase();
if (![".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".mp4", ".mkv", ".mov", ".webm"].includes(ext)) {
  console.error("Post processing is only available with Videos, Images or 3D Meshes.");
  process.exit(1);
}
const spatial = String(ajustes.spatial_upsampling || "");
const temporal = String(ajustes.temporal_upsampling || "");
if (!spatial && !temporal) {
  console.error("You must choose at least one Post Processing Method");
  process.exit(1);
}
// Los refinadores de cara son sólo para video (media: ("video",)).
const refiner = /facerefine|taomate/i.test(spatial);
if (refiner && Number(ajustes.image_mode) === 1) {
  console.error("H3 Face Refiner does not process images");
  process.exit(1);
}

const imagen = Number(ajustes.image_mode) === 1;
const dirSalida = args.indexOf("--output-dir") >= 0 ? args[args.indexOf("--output-dir") + 1] : null;
const out = dirSalida || path.join(__dirname, "out");
fs.mkdirSync(out, { recursive: true });
const archivo = path.join(out, `seed${ajustes.seed}_mejorado${imagen ? ".png" : ".mp4"}`);
fs.writeFileSync(archivo, refiner ? `rostro ${JSON.stringify(ajustes.spatial_postprocessing_parameters || {})} ${spatial}` : `ampliado ${spatial}`);
console.log(`  [1/1] Post processing: ${spatial}${temporal ? ` + ${temporal}` : ""}`);
if (imagen) console.log("Queue completed: 1/1 tasks in 3s");
else {
  console.log(`Video file saved to Path: ${archivo}`);
  console.log("Queue completed: 1/1 tasks in 3s");
}
