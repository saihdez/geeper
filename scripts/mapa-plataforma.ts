/**
 * Rehace los documentos de conocimiento para los agentes: `pnpm plataforma:mapa`.
 * - docs/PLATAFORMA.md: el mapa de Geeper (src/lib/plataforma-mapa.ts y src/lib/manos.ts).
 * - docs/artcraft-tutoriales.md: los tutoriales oficiales de ArtCraft (src/lib/artcraft-tutoriales.ts).
 */
import fs from "node:fs";
import path from "node:path";
import { documentoTutorialesArtcraft } from "../src/lib/artcraft-tutoriales";
import { documentoPlataforma } from "../src/lib/conocimiento";

const docs = path.resolve(__dirname, "..", "docs");
for (const [archivo, texto] of [["PLATAFORMA.md", documentoPlataforma()], ["artcraft-tutoriales.md", documentoTutorialesArtcraft()]] as const) {
  fs.writeFileSync(path.join(docs, archivo), texto);
  console.log(`Listo: docs/${archivo}`);
}
