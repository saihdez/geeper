import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Geeper en la web se exporta como sitio estático (next.config.ts, GEEPER_WEB=1): ninguna página puede pedir el servidor. */
describe("páginas exportables para la web", () => {
  it("ninguna página usa dynamic = \"force-dynamic\"", () => {
    const raiz = path.join(__dirname, "..", "src", "app");
    const paginas = (fs.readdirSync(raiz, { recursive: true }) as string[]).filter((f) => /(^|[\\/])page\.tsx$/.test(f));
    expect(paginas.length).toBeGreaterThan(10);
    const conServidor = paginas.filter((f) => /export const dynamic\s*=\s*["']force-dynamic["']/.test(fs.readFileSync(path.join(raiz, f), "utf8")));
    expect(conServidor).toEqual([]);
  });
});
