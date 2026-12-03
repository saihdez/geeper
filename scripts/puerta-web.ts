/**
 * Arranca la puerta de Geeper en la web (src/lib/puerta-web.ts). La lanzan `pnpm run dev:up` y la app de
 * escritorio junto al servidor y el worker. Si el puerto ya está tomado (otro Geeper abierto), avisa y sale
 * sin error: la web usa la puerta que ya está.
 */
import { abrirPuerta, puertoPuerta } from "../src/lib/puerta-web";

const motor = process.env.GEEPER_MOTOR_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3300}`;

abrirPuerta({ motor }).catch((e: NodeJS.ErrnoException) => {
  if (e.code === "EADDRINUSE") {
    console.log(`La puerta de la web ya está abierta en el puerto ${puertoPuerta()} (otro Geeper): se usa esa.`);
    process.exit(0);
  }
  console.error(e);
  process.exit(1);
});
// vigia.mjs cierra la entrada estándar al apagar Geeper: la puerta no guarda nada, sale enseguida.
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
