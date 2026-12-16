import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  agregarMensaje, cambiarCola, colaNueva, contextoBase, leerCola, limpiar, limpiarYCortar, MAX_MENSAJES, nombreTarjeta, Opinion, PARTES_FIJAS, patronDeRuta,
  recortar, TAPADO, versionDeGeeper, type Mensaje,
} from "@/lib/opiniones";

const INSTALACION = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";
const contexto = { version: "0.1.0", plataforma: "linux", modo: "dev" } as const;
const base = { v: 1, tipo: "idea", texto: "Quiero subtítulos de colores", instalacion: INSTALACION, contexto } as const;

describe("limpiar: las rutas del código de Geeper sí pasan (un plan las necesita)", () => {
  for (const texto of [
    "Cambiar src/lib/cola.ts y src/app/proyectos/[id]/page.tsx",
    "Ver docs/OPINIONES.md, .claude/skills/opiniones/SKILL.md y tests/opiniones.test.ts",
    "En py/caras.py, prisma/schema.prisma y scripts/opiniones/triar.ts",
  ]) {
    it(texto, () => expect(limpiar(texto)).toBe(texto));
  }
  it("junto a una carpeta personal, sólo pasa la del código", () => {
    expect(limpiar("Mira src/lib/cola.ts y boda-de-lucia/renders/final.mp4")).toBe(`Mira src/lib/cola.ts y ${TAPADO}`);
  });
});

describe("limpiar: lo que identifica a la persona no sale de la PC", () => {
  const casos: [string, string, string[]][] = [
    ["carpeta personal en Linux", "ENOENT: no such file, open '/home/ana/geeper-data/boda-de-lucia/renders/v3.mp4'", ["ana", "boda-de-lucia", "v3.mp4", "/home"]],
    ["carpeta personal en Mac", "No pude leer /Users/pedro/Documents/Geeper/mi-tienda/geeper.json", ["pedro", "mi-tienda", "/Users"]],
    ["carpeta personal en Windows", "Falló C:\\Users\\Ana María\\Documents\\Geeper\\promo navidad\\voz final.wav al abrir", ["Ana", "María", "promo", "navidad", "voz final", "Users"]],
    ["Windows con barras al derecho", "ffmpeg: C:/Users/luis/Videos/entrada.mov: Invalid data", ["luis", "entrada.mov"]],
    ["carpeta de red de Windows", "sin permiso en \\\\servidor\\compartida\\clientes\\acme.psd", ["servidor", "clientes", "acme"]],
    ["WSL", "open /mnt/c/Users/shade/Desktop/Clientes Acme/logo.png: permiso denegado", ["shade", "Acme", "logo.png", "/mnt/c"]],
    ["la casa abreviada", "no existe ~/geeper-data/proyecto-secreto", ["proyecto-secreto", "geeper-data"]],
    ["ruta relativa a un archivo", "El archivo boda-de-lucia/renders/final.mp4 no pasó la revisión", ["boda-de-lucia", "final.mp4"]],
    ["archivo propio sin carpeta", "No se pudo leer «entrevista con el cliente.mp4» ni foto-de-juan.jpeg", ["cliente.mp4", "foto-de-juan"]],
    ["correo", "Escríbeme a ana.perez+geeper@ejemplo.com.mx cuando esté", ["ana.perez", "ejemplo.com"]],
    ["teléfono con prefijo", "Mi WhatsApp es +52 55 1234 5678, gracias", ["1234", "5678"]],
    ["teléfono con guiones", "llámame al (555) 123-4567", ["123-4567"]],
    ["enlace con parámetros", "La página https://mitienda.com/pedido?id=8812&token=abc123 no abría", ["mitienda", "8812", "abc123"]],
    ["enlace con usuario y clave", "clone de https://ana:secreto@git.ejemplo.com/repo falló", ["secreto", "ana:"]],
    ["clave en hex", "Authorization: 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822c", ["9f86d081884c7d65"]],
    ["clave en base64", "token=dGhpcyBpcyBhIHNlY3JldCBrZXkgMTIzNDU2Nzg5MA== rechazado", ["dGhpcyBpcyBh"]],
    ["clave de GitHub", "Bad credentials: ghp_A1b2C3d4E5f6G7h8I9j0", ["ghp_A1b2"]],
    ["clave corta con prefijo conocido", "la clave sk-abc123def456 no sirve", ["abc123def456"]],
    ["tarjeta de crédito", "pagué con 4111 1111 1111 1111 y no pasó", ["4111 1111"]],
    ["dirección de la red de casa", "no conecta con 192.168.1.5 ni con 10.0.0.12", ["192.168", "10.0.0"]],
    ["carpeta personal que imita una del código", "Lo guardé en docs/contrato-ana.md y en src/Mis Videos/boda.ts", ["contrato-ana", "Videos", "boda"]],
    ["ruta del código que se sale del repo", "Lee src/../../etc/passwd.json", ["passwd", "etc"]],
    ["ruta del código dentro de una carpeta personal", "Abrí /home/ana/geeper/src/lib/cola.ts", ["ana", "/home"]],
    ["enlace a un archivo compartido", "mi video está en https://drive.google.com/file/d/1aB2cD3eF4gH5iJ6kL7mN8oP9qR0sT/view", ["1aB2cD3eF4"]],
  ];
  for (const [nombre, texto, prohibidos] of casos) {
    it(nombre, () => {
      const limpio = limpiar(texto);
      expect(limpio).toContain(TAPADO);
      for (const p of prohibidos) expect(limpio).not.toContain(p);
    });
  }

  it("no toca lo que sirve para entender el fallo", () => {
    const intactos = [
      "CUDA out of memory. Tried to allocate 2.50 GiB (GPU 0; 15.92 GiB total capacity)",
      "El render tardó 00:01:23 a 1920x1080 y 30 fps",
      "Falló el 2026-12-14 10:22:05 en la etapa 3/5",
      "hyperframes 0.9.27 respondió 500 en http://127.0.0.1:8080/api/v1/tasks",
      "No encontré ffmpeg.exe ni geeper.json",
      "Sube el volumen y/o cambia la voz",
    ];
    for (const t of intactos) expect(limpiar(t)).toBe(t);
  });

  it("tapa las palabras de esta PC (el nombre de usuario) aunque vengan sueltas", () => {
    expect(limpiar("Permission denied for user shade on host", ["shade"])).toBe(`Permission denied for user ${TAPADO} on host`);
    // Dentro de otra palabra no: «shader» no es el usuario.
    expect(limpiar("shader compilation failed", ["shade"])).toBe("shader compilation failed");
    // Un nombre de dos letras taparía medio texto.
    expect(limpiar("no se pudo", ["no"])).toBe("no se pudo");
  });

  it("es pura y junta los tapados seguidos", () => {
    const t = "C:\\Users\\Ana María\\Videos\\mi boda.mp4";
    expect(limpiar(t)).toBe(limpiar(t));
    expect(limpiar(t)).toBe(TAPADO);
    expect(limpiar(limpiar(t))).toBe(TAPADO);
  });

  it("un texto enorme no traba el motor", () => {
    const t0 = performance.now();
    limpiarYCortar("-".repeat(20_000), 4000, []);
    limpiarYCortar("a/".repeat(10_000), 4000, []);
    expect(performance.now() - t0).toBeLessThan(400);
  });

  it("limpiarYCortar respeta el tope", () => {
    const largo = limpiarYCortar("x".repeat(50) + " ".repeat(3) + "y".repeat(700), 600, []);
    expect(largo.length).toBe(600);
    expect(largo.endsWith("…")).toBe(true);
  });
});

describe("patronDeRuta: la pantalla, no el video", () => {
  it("cambia lo variable por [id]", () => {
    expect(patronDeRuta("/proyectos/cmabc123xyz")).toBe("/proyectos/[id]");
    expect(patronDeRuta("/proyectos/cmabc123xyz/filmcraft")).toBe("/proyectos/[id]/filmcraft");
    expect(patronDeRuta("/invitaciones/boda-de-lucia-y-juan/editar?x=1#arriba")).toBe("/invitaciones/[id]/editar");
    expect(patronDeRuta("/juegos/consola/abc")).toBe("/juegos/consola/[id]");
    expect(patronDeRuta("/")).toBe("/");
    expect(patronDeRuta("/sistema/web/")).toBe("/sistema/web");
  });

  it("conoce todas las carpetas fijas de src/app", () => {
    const raiz = path.join(__dirname, "..", "src", "app");
    const carpetas = (fs.readdirSync(raiz, { recursive: true, withFileTypes: true }) as fs.Dirent[])
      .filter((e) => e.isDirectory() && !path.relative(raiz, path.join(e.parentPath, e.name)).split(path.sep).includes("api"))
      .map((e) => e.name)
      .filter((n) => !n.startsWith("["));
    expect(carpetas.length).toBeGreaterThan(15);
    expect(carpetas.filter((n) => !PARTES_FIJAS.has(n))).toEqual([]);
  });
});

describe("el esquema de lo que sale", () => {
  it("acepta un mensaje normal", () => {
    expect(Opinion.parse(base)).toEqual(base);
    expect(Opinion.safeParse({ ...base, tipo: "error", contacto: "ana@ejemplo.com", contexto: { ...contexto, pantalla: "/proyectos/[id]", tarjeta: "RTX 5080 16 GB", trabajo: { tipo: "render.entregar", motor: "render", etapa: "Armando", error: "x" } } }).success).toBe(true);
    expect(Opinion.safeParse({ ...base, tipo: "voto", texto: "", ref: 42 }).success).toBe(true);
    expect(Opinion.safeParse({ ...base, tipo: "gusto", texto: "", contexto: { ...contexto, valoracion: "bien" } }).success).toBe(true);
    expect(Opinion.safeParse({ ...base, tipo: "uso", texto: "", contexto: { ...contexto, uso: { "render.entregar": { hechos: 4, fallidos: 1, etapa: "Armando" } } } }).success).toBe(true);
  });

  it("rechaza campos de más, en cualquier nivel", () => {
    expect(Opinion.safeParse({ ...base, proyecto: "boda" }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, contexto: { ...contexto, ruta: "/home/ana" } }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, contexto: { ...contexto, trabajo: { tipo: "a", motor: "b", etapa: "c", error: "d", log: "todo el registro" } } }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, tipo: "uso", texto: "", contexto: { ...contexto, uso: { a: { hechos: 1, fallidos: 0, nombres: ["x"] } } } }).success).toBe(false);
  });

  it("rechaza lo que no cumple el contrato", () => {
    expect(Opinion.safeParse({ ...base, v: 2 }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, tipo: "queja" }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, texto: "x".repeat(4001) }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, contacto: "x".repeat(201) }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, instalacion: "ana-pc" }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, contexto: { ...contexto, trabajo: { tipo: "a", motor: "b", etapa: "c", error: "x".repeat(601) } } }).success).toBe(false);
    // Un voto va sin texto y dice a qué idea; lo demás no lleva `ref` ni conteos.
    expect(Opinion.safeParse({ ...base, tipo: "voto", texto: "hola", ref: 1 }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, tipo: "voto", texto: "" }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, ref: 3 }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, tipo: "uso", texto: "" }).success).toBe(false);
    expect(Opinion.safeParse({ ...base, contexto: { ...contexto, uso: { a: { hechos: 1, fallidos: 0 } } } }).success).toBe(false);
  });
});

describe("la cola local", () => {
  const mensaje = (i: number, estado: Mensaje["estado"]): Mensaje => ({ clave: `m${i}`, creado: new Date(2026, 0, 1, 0, i).toISOString(), opinion: Opinion.parse(base), estado });

  it("tope de 200: salen primero los más viejos ya cerrados", () => {
    const mensajes = [mensaje(0, "pendiente"), mensaje(1, "hecha"), mensaje(2, "descartada"), ...Array.from({ length: MAX_MENSAJES }, (_, i) => mensaje(i + 3, i % 2 ? "recibida" : "hecha"))];
    const queda = recortar(mensajes);
    expect(queda).toHaveLength(MAX_MENSAJES);
    expect(queda.map((m) => m.clave)).not.toEqual(expect.arrayContaining(["m1", "m2", "m3"]));
    // El pendiente más viejo sigue: no está cerrado.
    expect(queda[0]!.clave).toBe("m0");
  });

  it("si no hay cerrados que quitar, salen los más viejos", () => {
    const queda = recortar(Array.from({ length: MAX_MENSAJES + 5 }, (_, i) => mensaje(i, "pendiente")));
    expect(queda).toHaveLength(MAX_MENSAJES);
    expect(queda[0]!.clave).toBe("m5");
  });

  it("se crea sola, guarda y vuelve a leer lo mismo", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "geeper-opiniones-"));
    const archivo = path.join(dir, "opiniones.json");
    const nueva = await leerCola(archivo);
    expect(nueva.mensajes).toEqual([]);
    expect(nueva.ajustes).toEqual({ preguntarAlTerminar: true, conteos: false, videosDesdePregunta: 0 });
    // Leer no escribe nada.
    expect(fs.existsSync(archivo)).toBe(false);

    const m = await cambiarCola((c) => agregarMensaje(c, Opinion.parse(base)), archivo);
    expect(m.estado).toBe("pendiente");
    const leida = await leerCola(archivo);
    expect(leida.mensajes).toHaveLength(1);
    expect(leida.mensajes[0]!.clave).toBe(m.clave);
    // La instalación se crea una vez y no cambia.
    await cambiarCola((c) => void c.votos.push(7), archivo);
    expect((await leerCola(archivo)).instalacion).toBe(leida.instalacion);
  });

  it("los cambios van de a uno: ninguno se pierde", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "geeper-opiniones-"));
    const archivo = path.join(dir, "opiniones.json");
    await Promise.all(Array.from({ length: 12 }, () => cambiarCola((c) => void agregarMensaje(c, Opinion.parse(base)), archivo)));
    expect((await leerCola(archivo)).mensajes).toHaveLength(12);
  });

  it("un archivo dañado se aparta y se empieza de nuevo", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "geeper-opiniones-"));
    const archivo = path.join(dir, "opiniones.json");
    await fsp.writeFile(archivo, "{ esto no es json");
    expect((await leerCola(archivo)).mensajes).toEqual([]);
    expect(fs.existsSync(`${archivo}.roto`)).toBe(true);
    expect(colaNueva().instalacion).not.toBe(colaNueva().instalacion);
  });
});

describe("el contexto", () => {
  it("la tarjeta se dice con modelo y memoria", () => {
    expect(nombreTarjeta("NVIDIA GeForce RTX 5080, 16303")).toBe("RTX 5080 16 GB");
    expect(nombreTarjeta("NVIDIA RTX A4000, 16376\nNVIDIA RTX A4000, 16376")).toBe("RTX A4000 16 GB");
    expect(nombreTarjeta("Quadro P2000")).toBe("Quadro P2000");
    expect(nombreTarjeta("")).toBeUndefined();
  });

  it("arma versión, sistema y modo; nada de la persona", async () => {
    const c = await contextoBase({ version: async () => "1.2.3", tarjeta: async () => "NVIDIA GeForce RTX 5080, 16303" });
    expect(c).toEqual({ version: "1.2.3", plataforma: expect.stringMatching(/^(windows|mac|linux|wsl)$/), modo: "dev", tarjeta: "RTX 5080 16 GB" });
    expect((await contextoBase({ version: async () => "1.2.3", web: true })).modo).toBe("web");
    // Si la tarjeta no contesta, se va sin ella.
    expect(await contextoBase({ version: async () => "1.2.3", tarjeta: async () => { throw new Error("sin nvidia-smi"); } })).not.toHaveProperty("tarjeta");
    expect(Opinion.safeParse({ ...base, contexto: c }).success).toBe(true);
  });

  it("la versión sale del paquete; en desarrollo, con el commit", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "geeper-version-"));
    await fsp.writeFile(path.join(dir, "package.json"), JSON.stringify({ version: "0.4.2" }));
    expect(await versionDeGeeper(dir, true)).toBe("0.4.2");
    expect(await versionDeGeeper(dir, false)).toBe("0.4.2");
    await fsp.mkdir(path.join(dir, ".git", "refs", "heads"), { recursive: true });
    await fsp.writeFile(path.join(dir, ".git", "HEAD"), "ref: refs/heads/main\n");
    await fsp.writeFile(path.join(dir, ".git", "refs", "heads", "main"), "658a374aaaabbbbccccddddeeeeffff000011112\n");
    expect(await versionDeGeeper(dir, false)).toBe("0.4.2+658a374");
    expect(await versionDeGeeper(path.join(dir, "no-existe"), false)).toBe("0.0.0");
  });
});
