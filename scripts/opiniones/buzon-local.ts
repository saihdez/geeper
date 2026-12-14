/**
 * El relevo de «Cuéntanos» en esta PC, con un GitHub de mentira. Para probar la app entera sin el repo
 * privado, sin token y sin Vercel:
 *
 *   export GEEPER_DATA=/tmp/geeper-prueba
 *   pnpm tsx scripts/opiniones/buzon-local.ts            # escucha en http://127.0.0.1:3321
 *   GEEPER_BUZON_URL=http://127.0.0.1:3321 pnpm exec next dev --port 3310
 *
 * Los mensajes quedan en $GEEPER_DATA/buzon-falso.json: ábrelo y cambia una etiqueta
 * (`estado:recibida` → `estado:hecha`, más `version:0.2.0`) para ver cómo lo muestra la app.
 */
import path from "node:path";
import { servirBuzonFalso } from "./github-falso";

const datos = process.env.GEEPER_DATA;
if (!datos) {
  console.error("Falta GEEPER_DATA: el buzón de mentira no escribe en tus datos reales. Por ejemplo: export GEEPER_DATA=/tmp/geeper-prueba");
  process.exit(1);
}
const archivo = path.join(datos, "buzon-falso.json");
const puerto = Number(process.env.GEEPER_BUZON_PUERTO ?? "3321");
void servirBuzonFalso(archivo, puerto).then(() => console.log(`Buzón de mentira en http://127.0.0.1:${puerto} · los mensajes quedan en ${archivo}`));
