/** GET /api/estado?ids=…: sólo llama a `manejar` (buzon/src/manejar.ts), que no sabe nada de Vercel. */
import { manejar } from "../src/manejar.js";

const funcion = {
  fetch: (req: Request) => manejar(req, { fetch, env: process.env, ahora: Date.now }),
};

export default funcion;
