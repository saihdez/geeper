/**
 * Datos extremos para probar la interfaz: los peores valores creíbles (nombres larguísimos, de una letra,
 * con emoji, en árabe y chino, textos que parecen código, errores crudos, cuentas enormes, de todo a la vez).
 * Sólo para una instancia de prueba: se niega a correr sobre los datos reales.
 *
 *   export GEEPER_DATA=/tmp/geeper-prueba GEEPER_DB=/tmp/geeper-prueba/geeper.db
 *   pnpm tsx scripts/ui/datos-extremos.ts extremo   # lo peor, mezclado (por defecto)
 *   pnpm tsx scripts/ui/datos-extremos.ts vacio     # ni un video, ni una tarea, ni una cuenta
 *   pnpm tsx scripts/ui/datos-extremos.ts uno       # exactamente uno de cada cosa
 *   pnpm tsx scripts/ui/datos-extremos.ts mil       # lo peor + 1.000 videos y 1.000 tareas
 *   pnpm tsx scripts/ui/datos-extremos.ts demo      # vuelve a como estaba antes de la primera corrida
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HORA = 3_600_000;
/** El elemento que toca, dando la vuelta a la lista. */
const de = <T,>(lista: readonly T[], i: number): T => lista.at(i % lista.length) as T;
export const NOMBRES = [
  "Aleksandra Wiśniewska-Kowalczyk presenta: la guía completa y definitiva de los faros más extraños, remotos y peligrosos del mundo entero (versión extendida) — FINAL v12 [aprobado por legal]",
  "J",
  "🦊 Faros",
  "نور الهدى عبد الرحمن: المنارات",
  "Benachrichtigungseinstellungen_IMG_20250914_183022_HDR_portrait_edited_edited.HEIC",
  "<script>alert(1)</script> &amp; **negrita**",
  "王秀英的灯塔指南",
  "👩🏽‍💻 Đặng Thị Ngọc Hân",
  "  Sam   Lee ",
  "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved",
  "Faros",
  "Faros",
];
const TEMA_LARGO = "Por qué los faros siguen importando en la era del GPS. ".repeat(38).trim();
const ERROR_CRUDO = "TypeError: Cannot read properties of undefined (reading 'duracion')\n    at ensamblar (/home/usuario/geeper/node_modules/.pnpm/hyperframes@0.9.27/node_modules/hyperframes/dist/render/ensamblar-linea-de-tiempo-con-subtitulos.js:1284:17)\n" +
  "ffmpeg: /home/usuario/geeper-data/los-faros-mas-extranos-del-mundo-3fa26c/render/v12/escena-0042-sin-espacios-en-el-nombre-del-archivo-para-que-no-pueda-partirse.mp4: No such file or directory";
const ESTADOS_TRABAJO = ["pendiente", "corriendo", "pausado", "hecho", "fallido", "interrumpido", "cancelado"];
const ESTADOS_PROYECTO = ["borrador", "generando", "ensamblado", "qc", "entregado"];

function soloEnPrueba(): string {
  const datos = process.env.GEEPER_DATA, base = process.env.GEEPER_DB;
  const real = path.join(os.homedir(), "geeper-data");
  if (!datos || !base) throw new Error("Falta GEEPER_DATA y GEEPER_DB: esto sólo corre sobre una instancia de prueba.");
  for (const r of [datos, base]) {
    if (path.resolve(r) === real || path.resolve(r).startsWith(real + path.sep)) throw new Error("Esto no corre sobre los datos reales (~/geeper-data).");
  }
  return base;
}

async function main() {
  const base = soloEnPrueba();
  const modo = process.argv[2] ?? "extremo";
  const respaldo = base + ".demo";
  if (modo === "demo") {
    if (!fs.existsSync(respaldo)) throw new Error("No hay nada que devolver: todavía no se corrió ningún otro modo.");
    for (const s of ["-wal", "-shm"]) fs.rmSync(base + s, { force: true });
    fs.copyFileSync(respaldo, base);
    console.log("Datos de demostración de vuelta.");
    return;
  }
  if (fs.existsSync(respaldo)) {
    // Cada modo parte de la demostración: así se pueden correr en cualquier orden (mil → extremo, vacío → uno…).
    for (const s of ["-wal", "-shm"]) fs.rmSync(base + s, { force: true });
    fs.copyFileSync(respaldo, base);
  }
  const { db } = await import("../../src/lib/db");
  if (!fs.existsSync(respaldo)) { await db.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)"); fs.copyFileSync(base, respaldo); }
  const ahora = Date.now();

  function proyectosExtremos(cuantos: number, anteriores: number) {
    return Array.from({ length: cuantos }, (_, i) => ({
        slug: `extremo-${i}`, nombre: de(NOMBRES, i + anteriores), tema: i % 7 === 0 ? TEMA_LARGO : "Faros",
        formato: de(["9:16", "16:9", "1:1"], i), plantilla: i % 2 ? "dimerso" : "gta-vi-shorts", flujo: i % 5 === 0 ? "traduccion" : "fabrica",
        estado: de(ESTADOS_PROYECTO, i), versionActual: i % 4 === 0 ? 0 : 1284,
        // Recién creado, hace 12 días, 11 meses, 3 años, fecha cero y una fecha futura.
        creado: new Date(de([ahora, ahora - 12 * 24 * HORA, ahora - 335 * 24 * HORA, ahora - 3 * 365 * 24 * HORA, 0, ahora + 72 * HORA], i)),
      }));
  }

  function trabajosExtremos(tareas: number, p0: string | null) {
    return Array.from({ length: tareas }, (_, i) => {
        const estado = de(ESTADOS_TRABAJO, i);
        return {
          proyectoId: i % 3 === 0 ? null : p0, tipo: de(["render.entregar", "voz.regenerar", "proyecto.importar", "tipo.que.la.interfaz.no.conoce"], i),
          motor: de(["render", "voz", "imagen"], i), estado, usaGpu: i % 2 === 0, workerId: "datos-extremos", payload: {},
          etapa: de(["", "Armando", "Control de calidad: midiendo la sonoridad integrada, los picos reales y el contraste de los subtítulos de las 1.284 escenas", "Benachrichtigungseinstellungen_sin_espacios_para_partir_la_palabra_en_ningun_punto"], i),
          progreso: de([0, 0.01, 0.5, 0.999, 1, 1.42, -0.03], i),
          error: estado === "fallido" ? ERROR_CRUDO : estado === "interrumpido" ? "Interrumpido: el worker se apagó a mitad. Relánzalo cuando quieras." : null,
          log: i % 5 === 0 ? (ERROR_CRUDO + "\n").repeat(40) : null,
          intentos: de([0, 1, 1284], i),
          creado: new Date(ahora - (i % 4 === 0 ? 1284 * HORA : i * 60_000)),
          iniciado: estado === "pendiente" ? null : new Date(ahora - (i % 4 === 0 ? 1284 * HORA : 9 * 60_000 + 58_000)),
          terminado: ["hecho", "fallido", "cancelado"].includes(estado) ? new Date(ahora - 1000) : null,
        };
      });
  }

  try {
    if (modo === "vacio" || modo === "uno") {
      await db.publicacion.deleteMany(); await db.cuenta.deleteMany(); await db.trabajo.deleteMany();
      const proyectos = await db.proyecto.findMany({ orderBy: { creado: "asc" }, select: { id: true } });
      await db.proyecto.deleteMany({ where: { id: { in: proyectos.slice(modo === "uno" ? 1 : 0).map((p) => p.id) } } });
      await db.lote.deleteMany();
      if (modo === "uno") {
        const p = await db.proyecto.findFirst();
        await db.trabajo.create({ data: { proyectoId: p?.id, tipo: "render.entregar", motor: "render", estado: "corriendo", payload: {}, etapa: "Armando el video", progreso: 0.01, iniciado: new Date(ahora - 1000) } });
        await db.cuenta.create({ data: { red: "youtube", externoId: "uno", usuario: "a" } });
      }
      console.log(modo === "uno" ? "Uno de cada cosa." : "Todo vacío.");
      return;
    }

    // Videos: los que ya existen toman los peores nombres (tienen su carpeta, así se abren); el resto sólo vive en la lista.
    const existentes = await db.proyecto.findMany({ orderBy: { creado: "asc" } });
    for (const [i, p] of existentes.entries()) {
      if (i >= NOMBRES.length) break;
      await db.proyecto.update({ where: { id: p.id }, data: { nombre: NOMBRES[i], tema: i === 0 ? TEMA_LARGO : i === 1 ? "x" : de(NOMBRES, i + 3) } });
    }
    const cuantos = modo === "mil" ? 1000 : 45;
    await db.proyecto.deleteMany({ where: { slug: { startsWith: "extremo-" } } });
    await db.proyecto.createMany({ data: proyectosExtremos(cuantos, existentes.length) });

    // Tareas: todos los estados a la vez, avances fuera de rango, etapas y errores largos, y una que lleva 1.284 horas.
    await db.trabajo.deleteMany({ where: { workerId: "datos-extremos" } });
    const p0 = existentes[0]?.id ?? null;
    const tareas = modo === "mil" ? 1000 : 28;
    await db.trabajo.createMany({ data: trabajosExtremos(tareas, p0) });

    // Cuentas: usuario larguísimo, de una letra, avatar que no carga, sin avatar, todos los estados y un error crudo.
    await db.publicacion.deleteMany({ where: { cuenta: { externoId: { startsWith: "extremo-" } } } });
    await db.cuenta.deleteMany({ where: { externoId: { startsWith: "extremo-" } } });
    const cuentas = [
      { red: "youtube", usuario: "bartholomew.fitzgerald@northwind-industries-holdings.example.com", alias: "Canal oficial de Northwind Industries Holdings para Latinoamérica y el Caribe", avatarUrl: "/no-existe-avatar.png", estado: "conectada" },
      { red: "tiktok", usuario: "@a", alias: null, avatarUrl: null, estado: "conectada" },
      { red: "instagram", usuario: "@thisisaverylongusernamethatisallowed_and_keeps_going", alias: "🦊", avatarUrl: null, estado: "vencida", error: ERROR_CRUDO },
      { red: "facebook", usuario: "نور الهدى عبد الرحمن", alias: "王秀英", avatarUrl: "/no-existe-avatar.png", estado: "error", error: "invalid_grant: Token has been expired or revoked." },
      { red: "youtube", usuario: "Faros", alias: "Faros", avatarUrl: null, estado: "conectada" },
      { red: "youtube", usuario: "Faros", alias: "Faros", avatarUrl: null, estado: "conectada" },
    ];
    const hechas = [];
    for (const [i, c] of cuentas.entries()) hechas.push(await db.cuenta.create({ data: { ...c, externoId: `extremo-${i}`, expira: new Date(i % 2 ? ahora - 12 * 24 * HORA : ahora + HORA) } }));

    // Publicaciones: títulos largos, todos los estados, y cuentas de 0, 1, 1.284 y más de doce millones.
    const renders = await db.render.findMany({ take: 12, orderBy: { creado: "desc" } });
    const estadosPub = ["pendiente", "programada", "publicando", "publicada", "fallida", "cancelada"];
    const numeros = [0, 1, 1284, 12_345_678, null];
    function datosPublicacion(i: number, r: { id: string; proyectoId: string }, c: { id: string }) {
      return {
        proyectoId: r.proyectoId, renderId: r.id, cuentaId: c.id, estado: de(estadosPub, i), titulo: de(NOMBRES, i), descripcion: i % 2 ? TEMA_LARGO : "",
        programada: i % 3 === 0 ? new Date(ahora + 72 * HORA) : null, publicadaEn: i % 2 ? new Date(ahora - (de([0, 12 * 24, 335 * 24, 3 * 365 * 24], i) ?? 0) * HORA) : null,
        urlExterna: i % 2 ? NOMBRES[9] : null, error: de(estadosPub, i) === "fallida" ? ERROR_CRUDO : null,
        vistas: de(numeros, i), meGusta: de(numeros, i + 1), comentarios: de(numeros, i + 2), compartidos: de(numeros, i + 3),
        estadisticasFuente: i % 2 ? "api" : null, estadisticasMedidas: i % 2 ? new Date(ahora - 11 * 30 * 24 * HORA) : null,
      };
    }
    let n = 0;
    for (const [i, r] of renders.entries()) {
      const c = de(hechas, i);
      await db.publicacion.create({ data: datosPublicacion(i, r, c) });
      n++;
    }
    console.log(`Datos extremos: ${existentes.length + cuantos} videos, ${tareas} tareas, ${hechas.length} cuentas, ${n} publicaciones.`);
  } finally { await db.$disconnect(); }
}
if (process.argv[1]?.endsWith("datos-extremos.ts")) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
