import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardarCharla, leerCharla, cambiarCharla } from "@/servicios/shady/historial";
import { PedidoProgramada, proximaVez, vencida, type Cuando } from "@/servicios/shady/programadas";
import { crearMotor } from "@/servicios/shady/programadas-motor";

// Fechas locales (la hora de esta computadora): 2026-12-16 es miércoles.
const L = (y: number, mes: number, d: number, h = 0, m = 0) => new Date(y, mes - 1, d, h, m, 0, 0);

describe("próxima vez", () => {
  it("diaria: hoy si falta, mañana si ya pasó", () => {
    const c: Cuando = { tipo: "diaria", hora: "09:00" };
    expect(proximaVez(c, L(2026, 12, 16, 8))).toEqual(L(2026, 12, 16, 9));
    expect(proximaVez(c, L(2026, 12, 16, 9))).toEqual(L(2026, 12, 17, 9));
    expect(proximaVez(c, L(2026, 12, 31, 23, 59))).toEqual(L(2027, 1, 1, 9));
  });
  it("semanal: el siguiente día elegido, también a la misma semana", () => {
    const lunes: Cuando = { tipo: "semanal", dias: [1], hora: "09:00" };
    expect(proximaVez(lunes, L(2026, 12, 16, 10))).toEqual(L(2026, 12, 21, 9));
    expect(proximaVez(lunes, L(2026, 12, 21, 8))).toEqual(L(2026, 12, 21, 9));
    expect(proximaVez(lunes, L(2026, 12, 21, 9))).toEqual(L(2026, 12, 28, 9));
    expect(proximaVez({ tipo: "semanal", dias: [3, 5], hora: "18:30" }, L(2026, 12, 16, 19))).toEqual(L(2026, 12, 18, 18, 30));
  });
  it("cada N horas: desde la última vez, sin acumular vueltas si estuvo apagado", () => {
    const c: Cuando = { tipo: "cada", horas: 6 };
    expect(proximaVez(c, L(2026, 12, 16, 10), L(2026, 12, 16, 8))).toEqual(L(2026, 12, 16, 14));
    expect(proximaVez(c, L(2026, 12, 20, 10), L(2026, 12, 16, 8))).toEqual(L(2026, 12, 20, 16));
  });
  it("una vez: su fecha, y nada si ya pasó", () => {
    const c: Cuando = { tipo: "una", en: L(2026, 12, 20, 12).toISOString() };
    expect(proximaVez(c, L(2026, 12, 16))).toEqual(L(2026, 12, 20, 12));
    expect(proximaVez(c, L(2026, 12, 21))).toBeNull();
  });
  it("vencida: toca, y es atrasada pasada la gracia", () => {
    const p = { activa: true, proxima: L(2026, 12, 16, 9).toISOString() };
    expect(vencida(p, L(2026, 12, 16, 8, 59))).toEqual({ toca: false, atrasada: false });
    expect(vencida(p, L(2026, 12, 16, 9, 1))).toEqual({ toca: true, atrasada: false });
    expect(vencida(p, L(2026, 12, 16, 15))).toEqual({ toca: true, atrasada: true });
    expect(vencida({ ...p, activa: false }, L(2026, 12, 17))).toEqual({ toca: false, atrasada: false });
    expect(vencida({ activa: true, proxima: null }, L(2026, 12, 17))).toEqual({ toca: false, atrasada: false });
  });
  it("rechaza horarios mal escritos", () => {
    const base = { titulo: "a", pedido: "hazlo" };
    expect(() => PedidoProgramada.parse({ ...base, cuando: { tipo: "diaria", hora: "25:00" } })).toThrow();
    expect(() => PedidoProgramada.parse({ ...base, cuando: { tipo: "semanal", dias: [], hora: "09:00" } })).toThrow();
    expect(() => PedidoProgramada.parse({ ...base, cuando: { tipo: "cada", horas: 0 } })).toThrow();
    expect(PedidoProgramada.parse({ ...base, cuando: { tipo: "cada", horas: 2 } }).modelo).toBe("auto");
  });
});

describe("motor de programadas", () => {
  let dir = "";
  let reloj = L(2026, 12, 16, 8);
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-programadas-"));
    vi.stubEnv("GEEPER_CONFIG", dir);
    reloj = L(2026, 12, 16, 8);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const crear = (charlar = vi.fn(async () => ({ texto: "Listo: hay novedades.", motor: "auto" }))) => {
    const archivo = path.join(dir, "programadas.json");
    const motor = crearMotor({
      archivo, charlar, ahora: () => reloj,
      guardarCharla: ({ titulo, motor: m, pedido, texto }) => {
        const c = guardarCharla({ motor: m, mensajes: [{ rol: "persona", texto: pedido }, { rol: "ia", texto }] });
        cambiarCharla(c.id, { titulo });
        return c.id;
      },
    });
    return { motor, archivo, charlar };
  };
  const base = { titulo: "Novedades", pedido: "Resume las novedades de mis repos", cuando: { tipo: "diaria", hora: "09:00" } as Cuando };

  it("crea con su próxima vez, y la pausa la quita", () => {
    const { motor } = crear();
    const p = motor.crear(base);
    expect(p.proxima).toBe(L(2026, 12, 16, 9).toISOString());
    expect(motor.editar(p.id, { activa: false }).proxima).toBeNull();
    expect(motor.editar(p.id, { activa: true }).proxima).toBe(L(2026, 12, 16, 9).toISOString());
  });

  it("no deja programar una vez en el pasado", () => {
    const { motor } = crear();
    expect(() => motor.crear({ ...base, cuando: { tipo: "una", en: L(2026, 12, 15).toISOString() } })).toThrow(/ya pasaron/);
  });

  it("al llegar la hora corre, guarda el resultado y una conversación nueva, y fija la siguiente", async () => {
    const { motor, charlar } = crear();
    const p = motor.crear({ ...base, modelo: "nemotron-ultra" });
    expect(motor.revisar()).toHaveLength(0);
    reloj = L(2026, 12, 16, 9, 1);
    await Promise.all(motor.revisar());
    expect(charlar).toHaveBeenCalledWith("nemotron-ultra", base.pedido);
    const g = motor.obtener(p.id);
    expect(g.historial).toHaveLength(1);
    expect(g.historial[0]).toMatchObject({ estado: "ok", atrasada: false, manual: false, visto: false, texto: "Listo: hay novedades." });
    expect(g.proxima).toBe(L(2026, 12, 17, 9).toISOString());
    const charla = leerCharla(g.historial[0]!.charla!);
    expect(charla?.titulo).toBe("Novedades");
    expect(charla?.mensajes.map((m) => m.rol)).toEqual(["persona", "ia"]);
    // No vuelve a correr la misma vez.
    expect(motor.revisar()).toHaveLength(0);
  });

  it("si estuvo apagado, corre una sola vez al volver y la marca atrasada", async () => {
    const { motor, archivo, charlar } = crear();
    motor.crear({ ...base, cuando: { tipo: "cada", horas: 2 } });
    reloj = L(2026, 12, 19, 8); // tres días sin servicio
    const nuevo = crear(charlar).motor;
    nuevo.cargar();
    expect(fs.existsSync(archivo)).toBe(true);
    await Promise.all(nuevo.revisar());
    expect(charlar).toHaveBeenCalledTimes(1);
    const p = nuevo.listar()[0]!;
    expect(p.historial[0]!.atrasada).toBe(true);
    expect(p.proxima).toBe(L(2026, 12, 19, 10).toISOString());
    expect(nuevo.revisar()).toHaveLength(0);
  });

  it("una sola vez: corre y queda terminada", async () => {
    const { motor } = crear();
    const p = motor.crear({ ...base, cuando: { tipo: "una", en: L(2026, 12, 16, 12).toISOString() } });
    reloj = L(2026, 12, 16, 12, 0);
    await Promise.all(motor.revisar());
    const g = motor.obtener(p.id);
    expect(g.activa).toBe(false);
    expect(g.proxima).toBeNull();
    expect(g.historial).toHaveLength(1);
  });

  it("un error de la IA queda en el historial y no frena la tarea", async () => {
    const { motor } = crear(vi.fn(async () => { throw new Error("La tarjeta está ocupada."); }));
    const p = motor.crear(base);
    reloj = L(2026, 12, 16, 9);
    await Promise.all(motor.revisar());
    const g = motor.obtener(p.id);
    expect(g.historial[0]).toMatchObject({ estado: "error", texto: "La tarjeta está ocupada." });
    expect(g.historial[0]!.charla).toBeUndefined();
    expect(g.proxima).toBe(L(2026, 12, 17, 9).toISOString());
  });

  it("«Probar ahora» corre ya sin mover su horario; de a una; marca visto y borra", async () => {
    const { motor, archivo } = crear();
    const p = motor.crear(base);
    const ya = motor.probar(p.id);
    expect(() => motor.probar(p.id)).toThrow(/ya está corriendo/);
    await ya;
    const g = motor.obtener(p.id);
    expect(g.historial[0]).toMatchObject({ manual: true, estado: "ok" });
    expect(g.proxima).toBe(L(2026, 12, 16, 9).toISOString());
    expect(g.ultimaCorrida).toBeUndefined();
    motor.marcarVisto(p.id);
    expect(motor.obtener(p.id).historial[0]!.visto).toBe(true);
    // Lo guardado en el archivo sobrevive a un reinicio.
    const otro = crear().motor;
    otro.cargar();
    expect(otro.listar()).toHaveLength(1);
    otro.borrar(p.id);
    expect(JSON.parse(fs.readFileSync(archivo, "utf8")).programadas).toHaveLength(0);
    expect(() => otro.obtener(p.id)).toThrow(/No existe/);
  });

  it("guarda a lo más 20 resultados", async () => {
    const { motor } = crear();
    const p = motor.crear(base);
    for (let i = 0; i < 25; i++) await motor.probar(p.id);
    expect(motor.obtener(p.id).historial).toHaveLength(20);
  });
});
