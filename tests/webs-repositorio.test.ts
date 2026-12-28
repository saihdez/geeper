import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { PedidoRepo } from "@/lib/webs/contenido-repo";
import { investigar, redactar } from "@/servicios/webs/repositorio";
import { adaptarDesdeRepo, crearWeb, dirWeb, guardarDiseno, vistaPrevia } from "@/servicios/webs/disco";
import { pedirJson } from "@/servicios/llm-local";
import { unzipSync, strFromU8 } from "fflate";

vi.mock("@/servicios/llm-local", () => ({ pedirJson: vi.fn() }));
const pedido = PedidoRepo.parse({ nombre: "Booka", baseId: "base", repo: "booka" });
let tmp: string;
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "web-repo-"));
  vi.stubEnv("GEEPER_DATA", tmp);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: tmp });
  git("init", "-q");
  for (const nombre of ["reservar", "clientes", "agenda"]) {
    await fs.mkdir(path.join(tmp, "app", nombre), { recursive: true });
    await fs.writeFile(path.join(tmp, "app", nombre, "page.tsx"), "privado");
  }
  await fs.writeFile(path.join(tmp, ".env"), "privado");
  await fs.writeFile(path.join(tmp, "README.md"), "Salones\npassword: privado\ncorreo@ejemplo.com");
  await fs.mkdir(path.join(tmp, "docs"));
  await fs.symlink("../.env", path.join(tmp, "docs", "producto.md"));
  for (let i = 0; i < 125; i++) {
    const dir = path.join(tmp, "app", "(admin)", "equipos", "grupo-" + i);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "page.tsx"), "privado");
  }
  git("add", ".");
  git("-c", "user.email=test@example.org", "-c", "user.name=Test", "commit", "--no-gpg-sign", "-qm", "test");
  await fs.writeFile(path.join(tmp, "README.md"), "privado");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fs.rm(tmp, { recursive: true, force: true });
});
it("sólo toma documentación y nombres de pantallas del commit, sin enlaces ni rutas del cliente", async () => {
  expect(PedidoRepo.safeParse({ ...pedido, ruta: tmp }).success).toBe(false);
  expect(PedidoRepo.safeParse({ ...pedido, repo: "../booka" }).success).toBe(false);
  const informe = await investigar(tmp);
  expect(informe.fuentes).toHaveLength(121);
  expect(informe.fuentes.some(f => f.archivo === "app/reservar/page.tsx")).toBe(true);
  expect(informe.fuentes[0]?.texto).toBe("Salones");
  expect(JSON.stringify(informe)).not.toMatch(/privado|@|\.env/);
});
it("genera una web independiente incluso sin GPU y no publica los datos de la base", async () => {
  const base = await crearWeb({ negocio: { nombre: "Anterior", preset: "generico", correo: "anterior@example.com" }, objetivo: "escriban" });
  await guardarDiseno(base.id, { proyecto: {}, html: "<h1>Anterior</h1>", css: "" });
  const informe = await investigar(tmp);
  vi.mocked(pedirJson).mockRejectedValueOnce(new Error("gpu"));
  const { datos, ia } = await redactar({ ...pedido, enfoque: "salones de belleza" }, informe);
  expect(datos.publico).toContain("salones");
  expect(vi.mocked(pedirJson).mock.calls[0]?.[3].nube).toBeUndefined();
  expect(vi.mocked(pedirJson).mock.calls[0]?.[3].eleccion).toBeUndefined();
  expect(ia).toBe(false);
  const web = await adaptarDesdeRepo({ ...pedido, baseId: base.id }, datos, null);
  expect(web.partida).toBe("repositorio");
  const zip = unzipSync(await fs.readFile(path.join(dirWeb(web.id), "sitio.zip")));
  const html = strFromU8(zip["index.html"]!);
  expect(html).toContain("Agenda del equipo");
  expect(html).not.toMatch(/Anterior|anterior@example|README|privado|Lista de espera/);
  expect(await vistaPrevia(base.id)).toContain("Anterior");
  vi.mocked(pedirJson).mockResolvedValueOnce({datos, crudo:"", modelo:"local", duracionMs: 10});
  expect((await redactar({...pedido,repo:"otro"}, informe)).ia).toBe(true);
  vi.mocked(pedirJson).mockResolvedValueOnce({datos:{...datos,funciones:[{fuente:888}]}, crudo:"", modelo:"local", duracionMs: 10});
  await expect(redactar({...pedido,repo:"otro"}, {...informe,fuentes:informe.fuentes.slice(0,1)})).rejects.toThrow(/IA local/);
});
