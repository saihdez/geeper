/** «Desde una carpeta»: qué se puede elegir, qué se copia y desde dónde se puede pedir. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { carpetaElegible, copiarCarpeta, listar, normalizarRuta, type Lugares } from "@/lib/carpetas";
import { decidir, nuevaClave } from "@/lib/puerta-web";
import { pedidoDeEstaPc } from "@/lib/solo-pc";

let base: string;
let l: Lugares;
const escribir = (rel: string, texto = "x") => {
  const r = path.join(base, rel);
  fs.mkdirSync(path.dirname(r), { recursive: true });
  fs.writeFileSync(r, texto);
};

beforeEach(() => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "geeper-carpetas-")));
  l = { personal: path.join(base, "casa"), discos: [path.join(base, "c")], datos: [path.join(base, "casa", "proyecto", "datos")] };
  for (const d of ["casa/proyecto/datos", "casa/.oculta", "c/Users/ana/Videos", "fuera"]) fs.mkdirSync(path.join(base, d), { recursive: true });
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

describe("carpetas elegibles", () => {
  it("entiende rutas de Windows, de WSL y con comillas", () => {
    expect(normalizarRuta('"C:\\Users\\ana\\Mis fotos"')).toBe("/mnt/c/Users/ana/Mis fotos");
    expect(normalizarRuta("\\\\wsl.localhost\\Ubuntu\\home\\ana\\web")).toBe("/home/ana/web");
    expect(normalizarRuta("~/web", "/home/ana")).toBe("/home/ana/web");
    expect(() => normalizarRuta("web")).toThrow();
  });

  it("acepta una carpeta concreta y rechaza lo amplio, oculto, ajeno o de Geeper", async () => {
    await expect(carpetaElegible(path.join(base, "casa/proyecto"), l)).resolves.toBe(path.join(base, "casa/proyecto"));
    await expect(carpetaElegible(path.join(base, "c/Users/ana/Videos"), l)).resolves.toContain("Videos");
    fs.symlinkSync(path.join(base, "fuera"), path.join(base, "casa/atajo"));
    for (const mala of ["casa", "c", "c/Users", "c/Users/ana", "casa/.oculta", "casa/proyecto/datos", "fuera", "casa/atajo", "casa/proyecto/../../fuera", "casa/nada"])
      await expect(carpetaElegible(path.join(base, mala), l), mala).rejects.toThrow();
  });

  it("el listado sólo da carpetas visibles", async () => {
    escribir("casa/nota.txt");
    const r = await listar(l.personal, l);
    expect(r.carpetas.map((c) => c.nombre)).toEqual(["proyecto"]);
    expect(r.padre).toBeNull();
    expect(r.motivo).not.toBeNull();
  });
});

describe("copia de trabajo", () => {
  it("deja fuera secretos, datos y enlaces, y no toca el original", async () => {
    const buenos = ["web/page.tsx", "foto.JPG", "clip.mp4", "README.md", "package.json"];
    const malos = [
      ".env", ".env.local", "web/.env.production", ".git/config", "node_modules/a/index.js", "dist/app.js", "supabase/seed.json",
      "datos/geeper.db", "clientes.csv", "ventas.xlsx", "volcado.sql", "llave.pem", "app.key", "cert.p12", "secrets.json",
      "credentials.json", "mi-service-account.json", "todo.zip", "datos/video.mp4",
    ];
    for (const f of [...buenos, ...malos]) escribir(`casa/proyecto/${f}`, `contenido de ${f}`);
    escribir("casa/proyecto/config.ts", `const k = "sk_live_${"a".repeat(24)}";`);
    escribir("fuera/privado.txt");
    const origen = path.join(base, "casa/proyecto");
    fs.symlinkSync(path.join(base, "fuera/privado.txt"), path.join(origen, "enlace.txt"));
    fs.symlinkSync(path.join(base, "fuera"), path.join(origen, "enlazada"));
    const antes = fs.readdirSync(origen, { recursive: true }).sort();

    const destino = path.join(base, "copia/1");
    const r = await copiarCarpeta(origen, destino, { datos: l.datos });

    const copiados = fs.readdirSync(destino, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory())
      .map((e) => path.relative(destino, path.join(e.parentPath, e.name))).sort();
    expect(copiados).toEqual([...buenos].sort());
    expect(r.archivos).toBe(buenos.length);
    expect(fs.readdirSync(origen, { recursive: true }).sort()).toEqual(antes);
  });

  it("una carpeta que no entra se recorta: primero lo más útil, sin las pruebas", async () => {
    for (const n of ["README.md", "app/pantalla.tsx", "app/logica.ts", "public/logo.png", "app/logica.test.ts", "tests/uno.ts"]) escribir(`casa/proyecto/${n}`);
    const destino = path.join(base, "copia/2");
    const r = await copiarCarpeta(path.join(base, "casa/proyecto"), destino, { datos: [], topes: { archivos: 3, bytes: 1000, porArchivo: 100 } });
    expect(r.archivos).toBe(3);
    const copiados = fs.readdirSync(destino, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
    expect(copiados.sort()).toEqual(["README.md", "logo.png", "pantalla.tsx"]);
  });
});

describe("sólo desde la PC", () => {
  beforeEach(() => void (process.env.GEEPER_DATA = base));
  afterEach(() => void delete process.env.GEEPER_DATA);

  it("la puerta de la web no deja mirar carpetas ni pedir videos", () => {
    const clave = nuevaClave();
    const hashClave = (JSON.parse(fs.readFileSync(path.join(base, "web-clave.json"), "utf8")) as { hash: string }).hash;
    const o = { puerto: 3301, origen: "https://geeper.vercel.app", hashClave };
    for (const ruta of ["/api/carpetas", "/api/carpetas?ruta=/", "/api/brag", "/api/brag/1", "/api/%63arpetas", "/api/Brag"]) {
      const d = decidir({ metodo: "GET", ruta, host: "127.0.0.1:3301", origen: o.origen, autorizacion: `Bearer ${clave}` }, o);
      expect(d.tipo, ruta).toBe("rechazo");
    }
  });

  it("tampoco un equipo de la VPN", () => {
    const con = (host: string) => pedidoDeEstaPc(new Request("http://x/api/carpetas", { headers: { host } }));
    expect(con("localhost:3300")).toBe(true);
    expect(con("127.0.0.1:3300")).toBe(true);
    expect(con("100.64.0.2:3300")).toBe(false);
  });
});
