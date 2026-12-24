import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** Un .exe de 64 bits mínimo, con una sola sección y la tabla de importaciones que se pida. */
function exeFalso(imports: Record<string, string[]>): Buffer {
  const b = Buffer.alloc(0x400 + 0x2000);
  const pe = 0x80, opcional = pe + 24, RVA = 0x1000, POS = 0x400;
  b.writeUInt16LE(0x5a4d, 0);
  b.writeUInt32LE(pe, 0x3c);
  b.writeUInt32LE(0x4550, pe);
  b.writeUInt16LE(0x8664, pe + 4);
  b.writeUInt16LE(1, pe + 6);
  b.writeUInt16LE(240, pe + 20);
  b.writeUInt16LE(0x20b, opcional);
  b.writeUInt32LE(RVA, opcional + 112 + 8);
  const s = opcional + 240;
  b.write(".rdata", s);
  b.writeUInt32LE(0x2000, s + 8);
  b.writeUInt32LE(RVA, s + 12);
  b.writeUInt32LE(0x2000, s + 16);
  b.writeUInt32LE(POS, s + 20);
  const dlls = Object.entries(imports);
  let libre = (dlls.length + 1) * 20;
  const poner = (texto: string, antes = 0) => {
    const en = libre;
    b.write(texto, POS + en + antes, "latin1");
    libre += antes + texto.length + 1 + (8 - ((antes + texto.length + 1) % 8));
    return RVA + en;
  };
  dlls.forEach(([dll, funciones], i) => {
    const nombres = funciones.map((f) => poner(f, 2));
    const tabla = libre;
    nombres.forEach((rva, k) => b.writeBigUInt64LE(BigInt(rva), POS + tabla + k * 8));
    libre += (nombres.length + 1) * 8;
    b.writeUInt32LE(RVA + tabla, POS + i * 20);
    b.writeUInt32LE(poner(dll), POS + i * 20 + 12);
    b.writeUInt32LE(RVA + tabla, POS + i * 20 + 16);
  });
  return b;
}

const SL = ["slInit", "slSetConstants", "slSetTag", "slEvaluateFeature"];
let raiz: string;
let lib: typeof import("@/servicios/juegos-pc");

async function juego(nombre: string, archivos: Record<string, Buffer | string>) {
  for (const [ruta, datos] of Object.entries(archivos)) {
    const destino = path.join(raiz, "juegos", nombre, ruta);
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await fs.writeFile(destino, datos);
  }
  return path.join(raiz, "juegos", nombre);
}

beforeAll(async () => {
  raiz = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-juegos-pc-"));
  process.env.GEEPER_JUEGOS_PC = path.join(raiz, "juegos");
  process.env.GEEPER_FRAMEWARP = path.join(raiz, "piezas");
  process.env.GEEPER_FICHAS_EPIC = path.join(raiz, "fichas-epic");
  lib = await import("@/servicios/juegos-pc");
  // Piezas de mentira con huellas de mentira: la prueba no baja nada.
  await fs.mkdir(process.env.GEEPER_FRAMEWARP, { recursive: true });
  const { createHash } = await import("node:crypto");
  for (const nombre of Object.keys(lib.HUELLAS)) {
    const datos = Buffer.from(`pieza ${nombre}`);
    lib.HUELLAS[nombre] = createHash("sha256").update(datos).digest("hex");
    if (nombre !== "nvngx_latewarp.dll") await fs.writeFile(path.join(process.env.GEEPER_FRAMEWARP, nombre), datos);
  }
});
afterAll(() => fs.rm(raiz, { recursive: true, force: true }));

describe("juegos de la computadora: leer el ejecutable", () => {
  it("saca las bibliotecas y las funciones que importa", async () => {
    const exe = path.join(raiz, "uno.exe");
    await fs.writeFile(exe, exeFalso({ "sl.interposer.dll": SL, "USER32.dll": ["GetRawInputData"], "KERNEL32.dll": ["Sleep"] }));
    const imp = await lib.importsDeExe(exe);
    expect(imp?.dlls).toEqual(["sl.interposer.dll", "user32.dll", "kernel32.dll"]);
    expect(imp?.funciones["sl.interposer.dll"]).toEqual(SL);
    expect(imp?.funciones["user32.dll"]).toEqual(["GetRawInputData"]);
    expect(imp?.funciones["kernel32.dll"]).toBeUndefined();
  });

  it("lo que no es un ejecutable de 64 bits da null, sin romperse", async () => {
    const otro = path.join(raiz, "texto.exe");
    await fs.writeFile(otro, "hola");
    expect(await lib.importsDeExe(otro)).toBeNull();
    expect(await lib.importsDeExe(path.join(raiz, "no-existe.exe"))).toBeNull();
  });
});

describe("juegos de la computadora: a cuáles se les puede poner", () => {
  const relleno = Buffer.alloc(1_100_000);
  const exeBueno = () => Buffer.concat([exeFalso({ "sl.interposer.dll": SL, "USER32.dll": ["GetRawInputData"] }), relleno]);

  it("el que llama directo a la capa de DLSS queda listo, y el ejecutable elegido es el del juego", async () => {
    const c = await juego("Mi Juego", {
      "bin/MiJuego.exe": exeBueno(), "bin/sl.interposer.dll": "x",
      "tools/redmod/bin/editor.exe": Buffer.concat([exeBueno(), relleno]), "tools/redmod/bin/sl.interposer.dll": "x",
    });
    const j = await lib.revisarJuego(c);
    expect(j.veredicto).toBe("listo");
    expect(j.dirExe).toBe(path.join(await fs.realpath(c), "bin"));
  });

  it("con protección contra trampas no se toca, aunque use DLSS", async () => {
    const c = await juego("En Linea", { "Juego.exe": exeBueno(), "sl.interposer.dll": "x", "EasyAntiCheat/eac.dll": "x" });
    expect((await lib.revisarJuego(c)).veredicto).toBe("en-linea");
  });

  it("si carga DLSS por otro lado (sin importarlo), todavía no sirve; sin DLSS, no se puede", async () => {
    const otro = Buffer.concat([exeFalso({ "USER32.dll": ["GetRawInputData"] }), relleno]);
    const unreal = await juego("Unreal", { "Bin/Unreal.exe": otro, "Engine/Plugins/sl.interposer.dll": "x" });
    const viejo = await juego("Viejo", { "Viejo.exe": otro });
    expect((await lib.revisarJuego(unreal)).veredicto).toBe("no-sirve");
    expect((await lib.revisarJuego(viejo)).veredicto).toBe("sin-dlss");
  });

  it("el de Unreal cuyo ejecutable importa dxgi.dll queda listo y en pruebas, y recibe la versión propia del complemento", async () => {
    const exe = Buffer.concat([exeFalso({ "dxgi.dll": ["CreateDXGIFactory1"], "USER32.dll": ["GetRawInputData"] }), relleno]);
    const c = await juego("De Unreal", { "Juego/Binaries/Win64/DeUnreal-Win64-Shipping.exe": exe, "Juego/Plugins/StreamlineCore/Win64/sl.interposer.dll": "x" });
    const j = await lib.revisarJuego(c);
    expect([j.veredicto, j.enPruebas]).toEqual(["listo", true]);
    const id = (await lib.juegosPc(true)).find((x) => x.nombre === "De Unreal")!.id;
    await lib.ponerEnJuego(id);
    const bin = path.join(c, "Juego", "Binaries", "Win64");
    expect(await fs.readFile(path.join(bin, "FrameWarp.addon64"), "utf8")).toBe("pieza FrameWarp-universal.addon64");
    expect(JSON.parse(await fs.readFile(path.join(bin, "FrameWarp.setup.json"), "utf8"))["FrameWarp.addon64"]).toBe(lib.HUELLAS["FrameWarp-universal.addon64"]);
    await lib.quitarDeJuego(id);
    expect((await fs.readdir(bin)).sort()).toEqual(["DeUnreal-Win64-Shipping.exe", "ReShade.ini"]);
  });

  it("los de la tienda de Xbox y los que ya traen otro dxgi.dll no se tocan", async () => {
    const xbox = await juego("De Xbox", { "Content/Juego.exe": exeBueno(), "Content/sl.interposer.dll": "x", "Content/appxmanifest.xml": "x" });
    const otro = await juego("Con Mod", { "ConMod.exe": exeBueno(), "sl.interposer.dll": "x", "dxgi.dll": "otro mod" });
    expect((await lib.revisarJuego(xbox)).veredicto).toBe("tienda");
    expect((await lib.revisarJuego(otro)).veredicto).toBe("otro-cambio");
  });
});

describe("juegos de la computadora: poner y quitar", () => {
  it("pone las piezas, deja el registro y los ajustes, avisa que falta NVIDIA y al quitar no deja nada suyo", async () => {
    const c = await juego("Para Poner", { "x64/ParaPoner.exe": Buffer.concat([exeFalso({ "sl.interposer.dll": SL, "USER32.dll": ["GetRawInputData"] }), Buffer.alloc(1_100_000)]), "x64/sl.interposer.dll": "x" });
    const bin = path.join(c, "x64");
    const id = (await lib.juegosPc(true)).find((j) => j.nombre === "Para Poner")!.id;
    const r = await lib.ponerEnJuego(id);
    expect(r.faltaNvidia).toBe(true);
    expect(r.juego.veredicto).toBe("puesto");
    expect(r.juego).not.toHaveProperty("carpeta");
    const puestos = (await fs.readdir(bin)).sort();
    expect(puestos).toEqual(["FrameWarp.addon64", "FrameWarp.setup.json", "ParaPoner.exe", "ReShade.ini", "dxcompiler.dll", "dxgi.dll", "dxil.dll", "sl.interposer.dll"]);
    expect(Object.keys(JSON.parse(await fs.readFile(path.join(bin, "FrameWarp.setup.json"), "utf8"))).sort()).toEqual(["FrameWarp.addon64", "dxcompiler.dll", "dxgi.dll", "dxil.dll"]);
    expect(await fs.readFile(path.join(bin, "ReShade.ini"), "utf8")).toContain("BaseFpsLimit=80");

    // Cuando el archivo de NVIDIA aparece en un juego, sirve para los demás.
    await fs.writeFile(path.join(bin, "nvngx_latewarp.dll"), "pieza nvngx_latewarp.dll");
    expect((await lib.ponerEnJuego(id)).faltaNvidia).toBe(false);
    expect((await lib.estadoKit()).nvidia).toBe(true);

    await lib.quitarDeJuego(id);
    // El archivo de NVIDIA lo puso la persona (no está en el registro): se queda, igual que sus ajustes.
    expect((await fs.readdir(bin)).sort()).toEqual(["ParaPoner.exe", "ReShade.ini", "nvngx_latewarp.dll", "sl.interposer.dll"]);
  });

  it("no pone nada en un juego con protección contra trampas", async () => {
    const id = (await lib.juegosPc(true)).find((j) => j.nombre === "En Linea")!.id;
    await expect(lib.ponerEnJuego(id)).rejects.toThrow(/suspendan/);
  });
});

describe("juegos de la computadora: abrir y sacar ideas", () => {
  it("lee las fichas de Steam y de Epic, y de Epic sólo el juego (no sus extras)", () => {
    expect(lib.leerFichaSteam('"AppState"\n{\n\t"appid"\t\t"1623730"\n\t"name"\t\t"Palworld"\n\t"installdir"\t\t"Palworld"\n}')).toEqual({ appid: "1623730", nombre: "Palworld", carpeta: "Palworld" });
    expect(lib.leerFichaSteam('"appid" "1; calc"')).toBeNull();
    const epic = { DisplayName: "Mi Juego", InstallLocation: "C:\\Juegos\\MiJuego", AppName: "Ginger", CatalogNamespace: "77f2", CatalogItemId: "5bee", LaunchExecutable: "juego.exe", MainGameAppName: "" };
    expect(lib.leerFichaEpic(JSON.stringify(epic))?.abrir).toBe("com.epicgames.launcher://apps/77f2%3A5bee%3AGinger?action=launch&silent=true");
    expect(lib.leerFichaEpic(JSON.stringify({ ...epic, MainGameAppName: "Ginger" }))).toBeNull();
    expect(lib.leerFichaEpic(JSON.stringify({ ...epic, AppName: "a b&calc" }))).toBeNull();
    expect(lib.leerFichaEpic("no es json")).toBeNull();
  });

  it("las rutas van y vienen entre Windows y aquí", () => {
    expect(lib.deWindows("C:\\Program Files\\Epic Games\\X", true)).toBe("/mnt/c/Program Files/Epic Games/X");
    expect(lib.aWindows("/mnt/d/Juegos/X/juego.exe")).toBe("D:\\Juegos\\X\\juego.exe");
  });

  it("se abre por la tienda si se sabe y, si no, por su ejecutable; sin ninguno, no hay cómo", () => {
    expect(lib.comandoAbrir({ abrir: "steam://rungameid/1623730", exe: "/mnt/d/x.exe" }, false)).toEqual({ programa: "rundll32.exe", args: ["url.dll,FileProtocolHandler", "steam://rungameid/1623730"] });
    expect(lib.comandoAbrir({ abrir: null, exe: "/mnt/d/Juegos/x.exe" }, false)?.args[1]).toBe("D:\\Juegos\\x.exe");
    expect(lib.comandoAbrir({ abrir: null, exe: null })).toBeNull();
  });

  it("no abre un juego mientras Geeper usa la tarjeta, y cuando está libre lanza lo que toca", async () => {
    const j = (await lib.juegosPc(true)).find((x) => x.nombre === "Mi Juego")!;
    expect(j.sePuedeAbrir).toBe(true);
    const lanzados: string[][] = [];
    const lanzar = (_p: string, args: string[]) => void lanzados.push(args);
    await expect(lib.abrirJuego(j.id, { ocupada: async () => true, lanzar })).rejects.toThrow(/tarjeta/);
    expect(lanzados).toEqual([]);
    await lib.abrirJuego(j.id, { ocupada: async () => false, lanzar });
    expect(lanzados[0]![1]).toMatch(/MiJuego\.exe$/);
  });

  it("las ideas que nombran al juego original se descartan", async () => {
    const r = lib.ideasOriginales("Cyberpunk 2077", {
      tipo: "rol de acción en una ciudad del futuro", mecanicas: ["misiones", "mejorar al personaje"],
      ideas: [
        { titulo: "Luces de Neón", descripcion: "Repartes paquetes en moto por una ciudad de neón esquivando drones. Ganas si entregas diez antes del amanecer." },
        { titulo: "Cyberpunk en casa", descripcion: "Lo mismo que el original pero más corto, con sus personajes y su ciudad." },
      ],
    });
    expect(r.ideas.map((i) => i.titulo)).toEqual(["Luces de Neón"]);
    expect(lib.promptIdeas("Palworld")).toMatch(/Prohibido usar el nombre/);
  });

  it("pide las ideas a la IA local con el nombre del juego y devuelve sólo las originales", async () => {
    const id = (await lib.juegosPc()).find((x) => x.nombre === "Mi Juego")!.id;
    let visto = "";
    const respuesta = { tipo: "plataformas", mecanicas: ["saltar"], ideas: [{ titulo: "Rana Saltarina", descripcion: "Una rana salta entre hojas para cruzar el río. Ganas al llegar a la otra orilla." }] };
    const r = await lib.ideasDeJuego(id, {
      ejecutar: async (cuerpo) => ((visto = cuerpo), { codigo: 0, stdout: JSON.stringify({ message: { content: JSON.stringify(respuesta) } }), stderr: "" }),
      candado: async () => ({ liberar: async () => undefined }) as never,
      encender: async () => ({ encendidos: [], faltan: [] }),
    });
    expect(visto).toContain("Mi Juego");
    expect(r.ideas).toHaveLength(1);
    expect(r.nombre).toBe("Mi Juego");
  });
});
