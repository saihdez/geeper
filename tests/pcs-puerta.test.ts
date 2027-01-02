/** La puerta de «Computadoras»: quién entra, qué recibe y qué rechaza. Sin Tailscale y sin hacer ningún trabajo. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-puerta-pcs-"));
const PUERTO = 20_000 + (process.pid % 20_000);
Object.assign(process.env, { GEEPER_DATA: path.join(raiz, "datos"), GEEPER_DB: path.join(raiz, "base.db"), GEEPER_PCS_PUERTO: String(PUERTO), GEEPER_PCS_VECINAS: `127.0.0.1:${PUERTO}`, GEEPER_PCS_NOMBRE: "Oficina" });

const { firmaMotor, sha256 } = await import("@/lib/pcs");
const { pedir, Rechazo } = await import("@/servicios/pcs/cliente");
const { crearCodigo, leerEquipo, usarCodigo } = await import("@/servicios/pcs/disco");
const { activar, ajustar, salir } = await import("@/servicios/pcs/equipo");
const { cerrarPuerta, vigilarPuerta } = await import("../worker/pcs-puerta");

const aqui = { nombre: "x", dns: "127.0.0.1", ip: "127.0.0.1", puerto: PUERTO, mia: true };
const avisos: string[] = [];
const firma = (mas: { clave?: string; id?: string; para?: string } = {}) => {
  const e = leerEquipo()!;
  return { equipo: { id: mas.id ?? "casa", clave: mas.clave ?? e.clave }, para: mas.para ?? e.id };
};
const contenido = Buffer.from("un video de mentira");
const encargo = (mas: object = {}) => ({
  id: "t1", tipo: "render.entregar", motor: firmaMotor(), nombre: "n", formato: "9:16", version: 1, proyecto: "{}", plantilla: { nombre: "p", datos: {} }, logo: null,
  archivos: [{ ruta: "assets/a.mp4", sha: sha256(contenido), bytes: contenido.length }], ...mas,
});
const mandar = (cuerpo: unknown, f = firma()) => pedir(aqui, "/pcs/v1/trabajos", { metodo: "POST", cuerpo, firma: f });
const estadoDe = (p: Promise<unknown>) => p.then(() => 200, (e: unknown) => (e instanceof Rechazo ? e.estado : String(e)));

beforeAll(async () => {
  fs.mkdirSync(process.env.GEEPER_DATA!, { recursive: true });
  execFileSync(process.execPath, [path.join("node_modules", "prisma", "build", "index.js"), "db", "push"], { env: process.env, stdio: "ignore" });
  await activar();
  await vigilarPuerta((m) => avisos.push(m));
}, 60_000);
afterAll(async () => {
  await cerrarPuerta();
  await (await import("@/lib/db")).db.$disconnect();
  fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 3 });
});

describe("puerta de las computadoras", () => {
  it("sin firma sólo dice quién es, y nunca la clave", async () => {
    const hola = await pedir(aqui, "/pcs/v1/hola");
    expect(hola).toMatchObject({ geeper: true, nombre: "Oficina" });
    expect(JSON.stringify(hola)).not.toContain(leerEquipo()!.clave);
    for (const ruta of ["/pcs/v1/ficha", "/pcs/v1/trabajos/t1", "/api/sistema", "/"]) expect(await estadoDe(pedir(aqui, ruta)), ruta).toBe(401);
  });
  it("no atiende a una página web", async () => {
    const deWeb: Record<string, string>[] = [{ origin: "https://x.com" }, { "sec-fetch-site": "none" }];
    for (const headers of deWeb) expect((await fetch(`http://127.0.0.1:${PUERTO}/pcs/v1/hola`, { headers }).catch(() => ({ status: 403 }))).status).toBe(403);
  });
  it("con la clave del equipo da su ficha; con otra, no", async () => {
    expect(await pedir(aqui, "/pcs/v1/ficha", { firma: firma() })).toMatchObject({ nombre: "Oficina", ayuda: true, ocupada: false, motor: firmaMotor() });
    // La respuesta del rechazo no va firmada: quien llama no la da por buena.
    expect(await estadoDe(pedir(aqui, "/pcs/v1/ficha", { firma: firma({ clave: "z".repeat(43) }) }))).toContain("no es de una computadora del equipo");
  });
  it("el código da la clave una sola vez, y cinco errores lo gastan", async () => {
    const unirse = (codigo: string) => pedir(aqui, "/pcs/v1/unirse", { metodo: "POST", cuerpo: { codigo } });
    const { codigo } = crearCodigo();
    expect(await unirse(codigo)).toEqual({ clave: leerEquipo()!.clave });
    expect(await estadoDe(unirse(codigo))).toBe(403);
    const otro = crearCodigo().codigo;
    const malo = otro === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) expect(await estadoDe(unirse(malo))).toBe(403);
    expect(usarCodigo(otro)).toBe(false);
  });
  it("rechaza trabajos de otra versión, de otro tipo o con rutas que se salen", async () => {
    expect(await estadoDe(mandar(encargo({ motor: "otro" })))).toBe(409);
    expect(await estadoDe(mandar(encargo({ tipo: "programa.correr" })))).toBe(400);
    for (const ruta of ["../../x", "/etc/x", "C:\\x"]) expect(await estadoDe(mandar(encargo({ archivos: [{ ruta, sha: sha256("x"), bytes: 1 }] }))), ruta).toBe(400);
    ajustar({ ayudar: false });
    expect(await estadoDe(mandar(encargo()))).toBe(409);
    ajustar({ ayudar: true });
  });
  it("recibe sólo los archivos que pidió, enteros, y de a un trabajo", async () => {
    const sha = sha256(contenido);
    const archivo = path.join(raiz, "a.mp4");
    fs.writeFileSync(archivo, contenido);
    const subir = (h: string, ruta = archivo) => pedir(aqui, `/pcs/v1/archivos/${h}`, { metodo: "PUT", subir: { archivo: ruta, sha: h, bytes: fs.statSync(ruta).size }, firma: firma() });
    expect(await mandar(encargo())).toEqual({ faltan: [sha] });
    expect(await estadoDe(mandar(encargo({ id: "t2" })))).toBe(409);
    expect(await estadoDe(pedir(aqui, "/pcs/v1/trabajos/t1/empezar", { metodo: "POST", firma: firma() }))).toBe(409);
    expect(await estadoDe(subir(sha256("nadie lo pidió")))).toBe(404);
    const otro = path.join(raiz, "b.mp4");
    fs.writeFileSync(otro, Buffer.from("UN VIDEO DE MENTIRA"));
    expect(await estadoDe(subir(sha, otro))).toBe(400);
    expect(await estadoDe(subir(sha))).toBe(200);
    // Otra PC del equipo no puede mirar ni cortar lo que no mandó.
    expect(await estadoDe(pedir(aqui, "/pcs/v1/trabajos/t1", { firma: firma({ id: "tercera" }) }))).toBe(404);
    expect(await estadoDe(pedir(aqui, "/pcs/v1/trabajos/t1", { metodo: "DELETE", firma: firma() }))).toBe(200);
    // Lo ya recibido no se vuelve a pedir.
    await expect.poll(() => estadoDe(mandar(encargo({ id: "t3" }))), { timeout: 5000 }).toBe(200);
    await pedir(aqui, "/pcs/v1/trabajos/t3", { metodo: "DELETE", firma: firma() });
  });
  it("la clave no se le da a quien la pide, ni se acepta una que nadie pidió", async () => {
    const antes = leerEquipo()!;
    const secreto = "s".repeat(36);
    const juntar = () => pedir(aqui, "/pcs/v1/juntar", { metodo: "POST", cuerpo: { id: "intrusa", nombre: "Intrusa", secreto } }).then((r) => JSON.stringify(r), (e: unknown) => `${(e as InstanceType<typeof Rechazo>).estado} ${String(e)}`);
    // Va a la dirección de Tailscale, y ahí nadie la espera.
    const dijo = await juntar();
    expect(dijo).toMatch(/^403/);
    expect(dijo).not.toContain(antes.clave);
    expect(await estadoDe(pedir(aqui, "/pcs/v1/clave", { metodo: "POST", cuerpo: { id: "intrusa", secreto, clave: "x".repeat(43) } }))).toBe(403);
    ajustar({ juntar: false });
    expect(await juntar()).toMatch(/^403/);
    ajustar({ juntar: true });
    expect(leerEquipo()).toEqual(antes);
  });
  it("al salir del equipo se cierra", async () => {
    await salir();
    await vigilarPuerta(() => undefined);
    expect(await estadoDe(pedir(aqui, "/pcs/v1/hola"))).not.toBe(200);
  });
});
