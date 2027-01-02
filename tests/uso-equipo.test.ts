/** Monitor del equipo: los lectores de cada sistema (con salidas de ejemplo) y una medida real en éste. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tEs } from "./ayudas/traductor-ajustes";
import { consejos, detalleTarjeta } from "@/components/uso-equipo";
import { familia, leerIoreg, leerNvidia, leerPs, leerStat, leerTelemetria, leerVmStat, leerWindows, listarProcesos, medirUso, pidDelWorker, segundosDePs, tarjetaOcupada, tipoPrograma, usoCpu, usoDeGeeper, type Proceso } from "@/lib/uso-equipo";

const p = (pid: number, padre: number, nombre: string, segundos = 0, memoria = 100): Proceso => ({ pid, padre, nombre, segundos, memoria });
afterEach(() => vi.unstubAllEnvs());

describe("lectores", () => {
  it("macOS: ps, con espacios en el nombre", () => {
    expect(leerPs("  409     1  56784 197:38.81 /System/WindowServer\n 1651     1  24160  22:47.87 /Applications/Windows App.app/Contents/MacOS/Windows App\nbasura\n")).toEqual([
      { pid: 409, padre: 1, memoria: 56784 * 1024, segundos: 197 * 60 + 38.81, nombre: "WindowServer" },
      { pid: 1651, padre: 1, memoria: 24160 * 1024, segundos: 22 * 60 + 47.87, nombre: "Windows App" },
    ]);
    expect(segundosDePs("2-01:02:03")).toBe(2 * 86400 + 3723);
  });
  it("macOS: memoria y tarjeta", () => {
    const vm = "Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages purgeable:   10.\nPages wired down:   100.\nAnonymous pages:   200.\nPages stored in compressor:  999.\nPages occupied by compressor:   50.\n";
    expect(leerVmStat(vm)).toBe(340 * 16384);
    expect(leerVmStat("")).toBeNull();
    expect(leerIoreg('"model" = "Apple M4"\n"PerformanceStatistics" = {"Renderer Utilization %"=9,"Device Utilization %"=21}')).toMatchObject({ estado: "ok", nombre: "Apple M4", uso: 0.21 });
    expect(leerIoreg("").estado).toBe("sin-medir");
  });
  it("Linux: un nombre con paréntesis y espacios", () => {
    expect(leerStat("42 (Web (x) y) S 7 1 1 0 -1 0 0 0 0 0 250 50 0 0 20 0 1 0 5 0 0")).toEqual({ pid: 42, padre: 7, nombre: "Web (x) y", segundos: 3 });
    expect(leerStat("")).toBeNull();
  });
  it("Windows: fin de línea de Windows y nombres con coma", () => {
    expect(leerWindows("4,0,151552,20000000,System\r\n900,4,1048576,5000000,a, b.exe\r\n\r\n")).toEqual([p(4, 0, "System", 2, 151552), p(900, 4, "a, b.exe", 0.5, 1048576)]);
  });
  it("NVIDIA: normal, sin algunos datos y sin tarjeta", () => {
    expect(leerNvidia("NVIDIA GeForce RTX 5080, 37, 2048, 16384, 61\n")).toEqual({ estado: "ok", nombre: "NVIDIA GeForce RTX 5080", uso: 0.37, memoriaUsada: 2 ** 31, memoriaTotal: 2 ** 34, temperatura: 61 });
    expect(leerNvidia("RTX, [N/A], 2048, 16384, [N/A]")).toMatchObject({ estado: "ok", uso: null, temperatura: null });
    expect(leerNvidia("").estado).toBe("sin-medir");
  });
  it("medidas del worker: sólo la última línea entera y reciente", () => {
    const t = Date.parse("2027-01-01T10:00:00.000Z");
    const csv = "tiempo,temp_c,potencia_w,vram_mib,uso_pct,carga1\n2027-01-01T09:59:55.000Z,70,250.1,8192,98,1.00\n2027-01-01T10:0";
    expect(leerTelemetria(csv, t)).toEqual({ uso: 0.98, memoriaUsada: 2 ** 33, temperatura: 70 });
    expect(leerTelemetria(csv, t + 60_000)).toBeNull();
    expect(leerTelemetria("tiempo,temp_c,potencia_w,vram_mib,uso_pct,carga1\n", t)).toBeNull();
    expect(leerTelemetria("", t)).toBeNull();
  });
});

describe("qué parte es de Geeper", () => {
  const lista = [p(1, 0, "init"), p(10, 1, "node"), p(11, 10, "ffmpeg"), p(12, 11, "chrome"), p(20, 1, "chrome"), p(30, 30, "raro")];
  it("sólo lo que cuelga de Geeper, sin repetir ni quedarse en un ciclo", () => {
    expect(familia(lista, [10, 11]).map((x) => x.pid).sort()).toEqual([10, 11, 12]);
    expect(familia(lista, [30]).map((x) => x.pid)).toEqual([30]);
  });
  it("gasto entre dos lecturas, repartido entre los núcleos", () => {
    const u = usoDeGeeper([p(10, 1, "node", 5), p(11, 10, "ffmpeg", 10)], [p(10, 1, "node", 5), p(11, 10, "ffmpeg", 18), p(13, 10, "ffmpeg", 4), p(20, 1, "chrome", 99)], [10], 2, 10);
    expect(u.cpu).toBeCloseTo(0.6);
    expect(u.memoria).toBe(300);
    expect(u.programas[0]).toMatchObject({ tipo: "video", memoria: 200 });
  });
  it("el worker: de este equipo y que siga siendo él", () => {
    expect(pidDelWorker("pc:10:abc", lista, "pc")).toBe(10);
    expect(pidDelWorker("otra:10:abc", lista, "pc")).toBeNull();
    expect(pidDelWorker("pc:20:abc", lista, "pc")).toBeNull();
    expect(pidDelWorker(null, lista, "pc")).toBeNull();
  });
  it("procesador ocupado", () => {
    const c = (idle: number, user: number) => [{ model: "", speed: 0, times: { idle, user, nice: 0, sys: 0, irq: 0 } }];
    expect(usoCpu(c(100, 100), c(175, 125))).toBeCloseTo(0.25);
    expect(usoCpu(c(1, 1), c(1, 1))).toBe(0);
  });
  it("para qué es cada programa", () => {
    expect(["ffmpeg.exe", "chrome-headless-shell", "python3.12", "xyz"].map(tipoPrograma)).toEqual(["video", "dibujo", "ia", "otros"]);
  });
});

describe("tarjeta ocupada por un trabajo", () => {
  it("lee lo que escribió el worker y conserva el tamaño ya conocido", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uso-"));
    vi.stubEnv("GEEPER_DATA", dir);
    fs.mkdirSync(path.join(dir, "v", "logs"), { recursive: true });
    fs.writeFileSync(path.join(dir, "v", "logs", "t1-telemetria.csv"), `tiempo,temp_c\n${new Date().toISOString()},70,250,8192,98,1.00\n`);
    const conocida = leerNvidia("RTX 5080, 0, 100, 16384, 40");
    expect(await tarjetaOcupada({ id: "t1", log: path.join("v", "logs", "t1.log") }, conocida)).toMatchObject({ estado: "ok", nombre: "RTX 5080", uso: 0.98, memoriaTotal: 2 ** 34, temperatura: 70 });
    expect(await tarjetaOcupada({ id: "otro", log: path.join("v", "logs", "otro.log") }, null)).toMatchObject({ estado: "ocupada", uso: null });
    fs.rmSync(dir, { recursive: true });
  });
});

describe("textos", () => {
  const t = tEs("ajustes.usoEquipo");
  const tarjeta = leerNvidia("RTX, 90, 15000, 16384, 60");
  const memoria = { usada: 1, total: 10 };
  it("sólo aconseja cuando hace falta", () => {
    expect(consejos({ memoria, tarjeta, trabajos: [{ usaTarjeta: true }] }, t)).toEqual([]);
    expect(consejos({ memoria, tarjeta, trabajos: [] }, t)).toEqual([expect.stringMatching(/Otro programa/)]);
    expect(consejos({ memoria: { usada: 95, total: 100 }, tarjeta: { ...tarjeta, temperatura: 90 }, trabajos: [{ usaTarjeta: true }] }, t)).toHaveLength(2);
  });
  it("la tarjeta en palabras", () => {
    expect(detalleTarjeta(tarjeta, t)).toBe("RTX · 14.6 GB de 16 GB de memoria · 60 °C");
    expect(detalleTarjeta(leerNvidia(""), t)).toMatch(/no dice/);
  });
});

// Corre en Windows, macOS y Linux (pnpm test:escritorio): comprueba que el sistema responde de verdad.
describe("medida real en este equipo", () => {
  it("ve sus propios programas y números con sentido", async () => {
    const lista = await listarProcesos();
    expect(lista?.find((x) => x.pid === process.pid)?.memoria).toBeGreaterThan(1e6);
    // Con «ocupada» no se pregunta a la tarjeta de verdad desde una prueba.
    const u = await medirUso({ enTarjeta: { id: "prueba", log: null }, workerId: null });
    expect(u.cpu.uso).toBeGreaterThanOrEqual(0);
    expect(u.cpu.uso).toBeLessThanOrEqual(1);
    expect(u.memoria.usada).toBeGreaterThan(1e8);
    expect(u.memoria.usada).toBeLessThanOrEqual(u.memoria.total);
    expect(u.geeper!.memoria).toBeGreaterThan(1e6);
  }, 60_000);
});
