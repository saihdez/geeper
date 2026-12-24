// wgp.py falso para tests/wan2gp.test.ts (de Open-Generative-AI, MIT, tests/fixtures/fake-wan2gp).
// Lo corre node (la prueba usa process.execPath como «python»). El prompt elige qué hace: ok | fail | hang | terco | baja (4 s callado mientras crece ckpts/).
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const args = process.argv.slice(2);
const ajustesRuta = args[args.indexOf("--process") + 1];
const out = args.includes("--output-dir") ? args[args.indexOf("--output-dir") + 1] : null;
const ajustes = JSON.parse(fs.readFileSync(ajustesRuta, "utf-8"));

console.log(`WanGP CLI Mode - Processing settings: ${ajustesRuta}`);
console.log(`PYTHONUNBUFFERED=${process.env.PYTHONUNBUFFERED}`);

if (args.includes("--dry-run")) {
  console.log(`  Task 1: model=${ajustes.model_type}, steps=30, frames=81`);
  console.log("[DRY-RUN] Validation complete. 1/1 task(s) valid.");
  process.exit(0);
}

if (String(ajustes.model_type || "").startsWith("ace_step")) {
  // Música: un WAV de silencio de verdad (8 kHz, mono) del largo pedido; wgp.py no anuncia la ruta.
  const segundos = Number(ajustes.duration_seconds) || 1;
  const datos = Buffer.alloc(8000 * 2 * segundos);
  const cab = Buffer.alloc(44);
  cab.write("RIFF", 0); cab.writeUInt32LE(36 + datos.length, 4); cab.write("WAVE", 8); cab.write("fmt ", 12);
  cab.writeUInt32LE(16, 16); cab.writeUInt16LE(1, 20); cab.writeUInt16LE(1, 22); cab.writeUInt32LE(8000, 24);
  cab.writeUInt32LE(16000, 28); cab.writeUInt16LE(2, 32); cab.writeUInt16LE(16, 34); cab.write("data", 36); cab.writeUInt32LE(datos.length, 40);
  fs.writeFileSync(path.join(out, `seed${ajustes.seed}_musica.wav`), Buffer.concat([cab, datos]));
  console.log(`caption=${ajustes.alt_prompt} letra=${ajustes.prompt}`);
  console.log("Queue completed: 1/1 tasks in 3s");
  process.exit(0);
}

if (ajustes.prompt === "fail") {
  console.log("Loading Model Fake...");
  console.error('Traceback (most recent call last):\n  File "wgp.py", line 1\ntorch.OutOfMemoryError: CUDA out of memory.');
  process.exit(1);
}

if (ajustes.prompt === "terco") {
  // Ignora SIGTERM: sólo se va con SIGKILL.
  process.on("SIGTERM", () => {});
  console.log("  [1/30] Denoising | 1.0s");
  setInterval(() => {}, 1000);
} else if (ajustes.prompt === "hang") {
  const hijo = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  fs.writeFileSync(path.join(out, "hijo.pid"), String(hijo.pid));
  console.log("  [1/30] Denoising | 1.0s");
  setInterval(() => {}, 1000);
} else {
  for (let i = 0; ajustes.prompt === "baja" && i < 20; i++) {
    fs.appendFileSync(path.join(__dirname, "ckpts", "pesos.incomplete"), "x".repeat(1000));
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
  console.log("Loading Model Fake...");
  process.stdout.write("  [1/2] Denoising | 1.0s\r  [2/2] Denoising | 2.0s\n");
  console.log("  [1/1] VAE Decoding | 3.0s");
  const archivo = path.join(out, `seed${ajustes.seed}_${ajustes.prompt}.mp4`);
  fs.writeFileSync(archivo, "video falso");
  console.log(`  [0/1] Saving File x.mp4Video file saved to Path: ${archivo}`);
  console.log(`image_start=${ajustes.image_start || ""} tipo=${ajustes.image_prompt_type || ""}`);
  console.log("Queue completed: 1/1 tasks in 3s");
}
