import { describe, expect, it } from "vitest";
import { deAhora, deProgramada, deTarea, deTrabajo, type ProgramadaCal, type TareaCal, type TrabajoCal } from "@/servicios/shady/calendario";
import type { PrTarea } from "@/servicios/shady/prs";

const AHORA = new Date(2026, 11, 24, 12).getTime();
const HORA = 3_600_000;
const tarea = (mas: Partial<TareaCal>) => deTarea({ id: "abc123", repo: "booka", estado: "lista", pedido: "Arregla", creada: "2026-12-20T10:00:00Z", ...mas }, AHORA);
const pr = (mas: Partial<PrTarea>) => ({ producto: "booka", numero: 1, titulo: "x", cabeza: "a", base: "main", sha: "", fase: "plan", ...mas }) as PrTarea;
const trabajo = (estado: string, hace = 1): TrabajoCal =>
  ({ id: "t1", tipo: "render.entregar", estado, progreso: 0.5, error: null, creado: new Date(AHORA - hace * HORA).toISOString(), terminado: null, proyectoId: "p1", proyecto: null });
const rutas = (e: { acciones: { ruta: string }[] }) => e.acciones.map((a) => a.ruta);

describe("qué se puede hacer desde el calendario", () => {
  it.each([
    ["curso", { estado: "trabajando" }, ["/api/shady/tareas/abc123/detener"]],
    ["atascado", { estado: "error" }, ["/api/shady/tareas"]],
    ["atascado", { estado: "error", pc: true }, ["/api/shady/pc/tareas"]],
    ["decidir", { estado: "lista" }, ["/api/shady/tareas/abc123/integrar"]],
    ["hecho", { estado: "lista", pc: true }, []],
    ["hecho", { estado: "integrada" }, []],
    ["decidir", { pr: pr({ plan: "FALTA TERMINARLO" }) }, ["/api/shady/prs/abc123/aprobar"]],
    ["decidir", { pr: pr({ plan: "NO CONVIENE INTEGRAR" }) }, ["/api/shady/prs/abc123/cerrar", "/api/shady/prs/abc123/aprobar"]],
    ["decidir", { pr: pr({ fase: "revisar" }) }, ["/api/shady/prs/abc123/integrar"]],
    ["atascado", { pr: pr({ fase: "revisar", problema: "x", arreglable: true }) }, ["/api/shady/prs/abc123/arreglar", "/api/shady/prs/abc123/integrar"]],
    ["curso", { pr: pr({ fase: "subir" }) }, []],
  ] as const)("código: %s %j", (tono, datos, esperadas) => {
    const e = tarea(datos);
    expect(e.tono).toBe(tono);
    expect(rutas(e)).toEqual(esperadas);
  });

  it.each([["corriendo", "curso", "pausar"], ["pausado", "pausa", "reanudar"], ["interrumpido", "atascado", "relanzar"], ["fallido", "atascado", "relanzar"]])("video %s", (estado, tono, accion) => {
    const e = deTrabajo(trabajo(estado), "Render", AHORA);
    expect(e.tono).toBe(tono);
    expect(e.acciones[0]!.cuerpo).toEqual({ accion });
  });

  it("lo que falló hace mucho no pide atención, y lo que te toca va primero", () => {
    const viejo = deTrabajo(trabajo("fallido", 24 * 9), "Render", AHORA);
    expect(viejo.tono).toBe("fallo");
    expect(deAhora([viejo, deTrabajo(trabajo("corriendo"), "a", AHORA), tarea({})]).map((e) => e.tono)).toEqual(["decidir", "curso"]);
  });
});

describe("las programadas en la semana", () => {
  const p = (mas: Partial<ProgramadaCal>): ProgramadaCal =>
    ({ id: "p1", titulo: "Resumen", pedido: "x", modelo: "auto", cuando: { tipo: "diaria", hora: "09:00" }, activa: true, creada: "", proxima: new Date(2026, 11, 25, 9).toISOString(), historial: [], ...mas });
  const fin = new Date(2026, 11, 28).getTime();
  it("muestra cada próxima vez, una por día aunque sea cada hora", () => {
    expect(deProgramada(p({}), fin, AHORA).map((e) => new Date(e.momento).getDate())).toEqual([25, 26, 27]);
    expect(deProgramada(p({ cuando: { tipo: "cada", horas: 1 } }), fin, AHORA).map((e) => new Date(e.momento).getDate())).toEqual([25, 26, 27]);
  });
  it("en pausa se puede reanudar; la de una vez que ya corrió, no", () => {
    expect(deProgramada(p({ activa: false, proxima: null }), fin, AHORA)).toMatchObject([{ tono: "pausa", acciones: [{ cuerpo: { activa: true } }] }]);
    expect(deProgramada(p({ activa: false, proxima: null, cuando: { tipo: "una", en: "2026-12-01T10:00:00Z" }, ultimaCorrida: "2026-12-01T10:00:00Z" }), fin, AHORA)).toEqual([]);
  });
});
