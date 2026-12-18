import { execFile } from "node:child_process";
import type { Gh } from "./triaje";

/** `gh api` con la sesión del dueño. El cuerpo va por stdin, nunca armado en los argumentos. */
export const ghReal: Gh = {
  pedir(metodo, ruta, cuerpo) {
    return new Promise((ok, mal) => {
      const hijo = execFile("gh", ["api", "--method", metodo, ruta, ...(cuerpo === undefined ? [] : ["--input", "-"])], { timeout: 30000, maxBuffer: 64 * 1024 * 1024 }, (e, salida) => {
        if (e) return mal(new Error(`gh api ${metodo} ${ruta.split("?")[0]} falló`));
        try {
          ok(salida.trim() ? JSON.parse(salida) : null);
        } catch {
          mal(new Error(`gh api ${ruta.split("?")[0]}: respuesta que no es JSON`));
        }
      });
      if (cuerpo !== undefined) hijo.stdin?.end(JSON.stringify(cuerpo));
    });
  },
};
