/** Trae un `web.json` viejo a la versión de hoy. Cada cambio de versión suma un paso aquí, con su prueba. */
import { VERSION, Web } from "./esquema";

export function migrar(crudo: unknown): Web {
  const v = (crudo as { version?: unknown } | null)?.version;
  if (typeof v === "number" && v > VERSION) throw new Error("Esta web se hizo con un Geeper más nuevo. Actualiza Geeper para abrirla.");
  return Web.parse(crudo);
}
