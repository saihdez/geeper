import { describe, expect, it } from "vitest";
import { armarAgenda, type FilaCampanaAgenda, type FilaPublicacionAgenda } from "@/lib/anuncios/agenda";
import { NINGUNO, agruparPorDia, cuandoDe, filtrarAgenda, moverVista, semanasDe, sumarMeses } from "@/lib/anuncios/agenda-vista";
import { datosEjemplo } from "@/lib/anuncios/ejemplo";

function campana(id: string, extra: { producto?: "farol" | "booka" | "delfin" | null; estado?: string; proyecto?: string } = {}): FilaCampanaAgenda {
  const d = datosEjemplo();
  d.brief.productoDimerso = extra.producto ?? null;
  const c = d.conceptos[0]!;
  if (extra.proyecto) c.proyectoId = extra.proyecto;
  d.calendario = [
    { id: "e1", conceptoId: c.id, ubicacion: "tiktok-infeed", fecha: "2026-12-10", hora: "18:30", nota: "privada", hecho: false, aprobada: null, publicacionId: null, error: "" },
    { id: "e2", conceptoId: c.id, ubicacion: "youtube-shorts", fecha: "2026-12-11", hora: "09:00", nota: "", hecho: true, aprobada: null, publicacionId: null, error: "" },
    { id: "e3", conceptoId: c.id, ubicacion: "instagram-reels", fecha: "2027-01-05", hora: "12:00", nota: "", hecho: false, aprobada: null, publicacionId: null, error: "" },
  ];
  return { id, nombre: `Campaña ${id}`, estado: extra.estado ?? "activa", datos: d, actualizado: new Date("2026-12-01T10:00:00") };
}

function pub(id: string, extra: Partial<FilaPublicacionAgenda> = {}): FilaPublicacionAgenda {
  return {
    id, proyectoId: "suelto", titulo: `Video ${id}`, estado: "pendiente", programada: null, publicadaEn: null, actualizado: new Date("2026-12-01T10:00:00"),
    productoDimerso: null, urlExterna: null, cuenta: { red: "youtube", usuario: "@canal", alias: null }, ...extra,
  };
}

describe("armarAgenda", () => {
  it("junta el plan del tramo (también lo hecho) y las publicaciones reales, sin la nota", () => {
    const a = armarAgenda([campana("c1", { producto: "booka" })], [pub("p1", { programada: new Date("2026-12-12T15:00:00") })], "2026-12-01", "2026-12-31");
    const plan = a.items.filter((i) => i.tipo === "plan");
    expect(plan.map((i) => i.id)).toEqual(["plan:c1:e1", "plan:c1:e2"]);
    expect(plan[0]).toMatchObject({ red: "tiktok", producto: "booka", campanaId: "c1", dia: "2026-12-10", hora: "18:30", hecho: false });
    expect(plan[1]).toMatchObject({ hecho: true });
    expect(JSON.stringify(a)).not.toContain("privada");
    expect(a.items.find((i) => i.id === "pub:p1")).toMatchObject({ tipo: "publicacion", producto: null, campanaId: null, cuenta: "@canal" });
    expect(a.campanas).toEqual([{ id: "c1", nombre: "Campaña c1", producto: "booka", negocio: null }]);
  });

  it("una publicación real del mismo video, red y día tapa la fecha del plan y hereda la campaña", () => {
    const real = pub("p2", { proyectoId: "proy1", cuenta: { red: "tiktok", usuario: "@tt", alias: "Booka CR" }, programada: new Date("2026-12-10T20:00:00") });
    const a = armarAgenda([campana("c1", { producto: "booka", proyecto: "proy1" })], [real], "2026-12-01", "2026-12-31");
    expect(a.items.some((i) => i.id === "plan:c1:e1")).toBe(false);
    expect(a.items.find((i) => i.id === "pub:p2")).toMatchObject({ producto: "booka", campanaId: "c1", cuenta: "Booka CR" });
  });

  it("las archivadas no aportan su plan; las pendientes sin hora siempre van; las de otras redes no", () => {
    const a = armarAgenda(
      [campana("vieja", { estado: "archivada" })],
      [pub("sin-hora"), pub("fallida-sin-fecha", { estado: "fallida" }), pub("cancelada-sin-fecha", { estado: "cancelada" }), pub("rara", { cuenta: { red: "myspace", usuario: "u", alias: null } })],
      "2026-12-01", "2026-12-31",
    );
    expect(a.items.map((i) => i.id)).toEqual(["pub:sin-hora", "pub:fallida-sin-fecha", "pub:cancelada-sin-fecha"]);
    expect(a.campanas).toEqual([]);
  });

  it("una publicada vieja sin fecha de publicación cae el día de su última actualización", () => {
    const a = armarAgenda([], [pub("v", { estado: "publicada", actualizado: new Date("2026-12-03T08:00:00") })], "2026-12-01", "2026-12-31");
    expect(cuandoDe(a.items[0]!)).toEqual({ dia: "2026-12-03", hora: "08:00" });
  });
});

describe("vista del calendario", () => {
  it("el mes completa semanas de lunes a domingo y la semana empieza el lunes", () => {
    const mes = semanasDe("mes", "2026-12-16");
    expect(mes[0]![0]).toBe("2026-11-30");
    expect(mes.at(-1)![6]).toBe("2027-01-03");
    expect(semanasDe("semana", "2026-12-16")).toEqual([["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]]);
    expect(moverVista("mes", "2026-12-16", 1)).toBe("2027-01-01");
    expect(moverVista("semana", "2026-12-16", -1)).toBe("2026-12-07");
    expect(sumarMeses("2026-01-31", 1)).toBe("2026-02-01");
  });

  it("filtra por producto, red y campaña, y agrupa por día en orden de hora", () => {
    const a = armarAgenda([campana("c1", { producto: "farol" })], [pub("p1", { programada: new Date("2026-12-10T08:00:00") }), pub("p0")], "2026-12-01", "2026-12-31");
    expect(filtrarAgenda(a.items, { producto: "farol", red: null, campana: null }).map((i) => i.id)).toEqual(["plan:c1:e1", "plan:c1:e2"]);
    expect(filtrarAgenda(a.items, { producto: NINGUNO, red: "youtube", campana: NINGUNO }).map((i) => i.id)).toEqual(["pub:p1", "pub:p0"]);
    const { porDia, sinFecha } = agruparPorDia(a.items);
    expect(porDia.get("2026-12-10")!.map((x) => x.item.id)).toEqual(["pub:p1", "plan:c1:e1"]);
    expect(sinFecha.map((i) => i.id)).toEqual(["pub:p0"]);
  });
});
