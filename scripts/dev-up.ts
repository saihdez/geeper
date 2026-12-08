/** pnpm run dev:up — la web (:3300) y el worker en una sola terminal. Ctrl+C apaga los dos. */
import { spawn, type ChildProcess } from "node:child_process";
import { PLAZO_APAGAR_MS } from "../escritorio/reglas";

const hijos: { nombre: string; color: string; p: ChildProcess }[] = [];

function lanzar(nombre: string, color: string, args: string[]) {
  const p = spawn("pnpm", args, { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "1" } });
  const pref = `\x1b[${color}m[${nombre}]\x1b[0m `;
  for (const s of [p.stdout, p.stderr]) {
    let resto = "";
    s?.on("data", (d: Buffer) => {
      resto += d.toString();
      const lineas = resto.split("\n");
      resto = lineas.pop() ?? "";
      for (const l of lineas) process.stdout.write(pref + l + "\n");
    });
  }
  p.on("exit", (c, senal) => {
    process.stdout.write(`${pref}terminó (${c ?? senal ?? "?"})\n`);
    if (apagando) return;
    // Si el worker muere solo, se vuelve a lanzar (al arrancar marca «interrumpido» lo que corría;
    // nada de GPU se reintenta solo). Si muere la web, se apaga todo.
    const ahora = Date.now();
    reinicios.splice(0, reinicios.length, ...reinicios.filter((t) => ahora - t < 10 * 60_000));
    if (nombre === "worker" && reinicios.length < 5) {
      reinicios.push(ahora);
      process.stdout.write(`${pref}se reinicia en 3 s (${reinicios.length}/5 en 10 min)\n`);
      setTimeout(() => !apagando && lanzar(nombre, color, args), 3000);
    } else apagar();
  });
  hijos.push({ nombre, color, p });
}

const reinicios: number[] = [];

let apagando = false;
function apagar() {
  if (apagando) return;
  apagando = true;
  for (const h of hijos) h.p.kill("SIGINT");
  // El worker se toma hasta 12 s para dejar «interrumpido» lo que corría (WRK-07): se le dan 14 s.
  setTimeout(() => process.exit(0), PLAZO_APAGAR_MS).unref();
}
process.on("SIGINT", apagar);
process.on("SIGTERM", apagar);
// Cerrar la ventana de la terminal manda SIGHUP: sin atenderlo, dev:up moría al instante y dejaba al worker
// sin apagar en orden (WRK-02).
process.on("SIGHUP", apagar);

lanzar("web", "36", ["exec", "next", "dev", "--hostname", "127.0.0.1", "--port", "3300"]);
lanzar("worker", "35", ["exec", "tsx", "worker/index.ts"]);
// La puerta para Geeper en la web (docs/WEB.md): sólo atiende a la web emparejada.
lanzar("puerta", "33", ["exec", "tsx", "scripts/puerta-web.ts"]);
console.log("Geeper: http://localhost:3300  (Ctrl+C para apagar web y worker)");
