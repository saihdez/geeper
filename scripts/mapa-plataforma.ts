/** Rehace docs/PLATAFORMA.md (el mapa de Geeper para los agentes) desde src/lib/plataforma-mapa.ts: `pnpm plataforma:mapa`. */
import fs from "node:fs";
import path from "node:path";
import { documentoPlataforma } from "../src/lib/conocimiento";

const destino = path.resolve(__dirname, "..", "docs", "PLATAFORMA.md");
fs.writeFileSync(destino, documentoPlataforma());
console.log(`Listo: ${path.relative(process.cwd(), destino)}`);
