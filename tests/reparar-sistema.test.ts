import { describe, expect, it } from "vitest";
import { reparosDe } from "@/servicios/reparar-sistema";

describe("Arreglar todo", () => {
  it("arregla primero Docker y lo que vive en él, sin repetir ni tocar lo que ya está bien", () => {
    const r = reparosDe([
      { nombre: "API de MPT", ok: false, detalle: "", reparo: "api-mpt" },
      { nombre: "Contenedor a", ok: false, detalle: "", reparo: "contenedores-mpt" },
      { nombre: "Contenedor b", ok: false, detalle: "", reparo: "contenedores-mpt" },
      { nombre: "PhotoCraft", ok: false, aviso: true, detalle: "", reparo: "photocraft" },
      { nombre: "Docker", ok: false, detalle: "", reparo: "docker" },
      { nombre: "Hyperframes", ok: true, detalle: "", reparo: "hyperframes" },
      { nombre: "GPU", ok: false, detalle: "" },
    ]);
    expect(r).toEqual(["docker", "contenedores-mpt", "api-mpt", "photocraft"]);
  });
});
