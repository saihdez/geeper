import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { estadoDeApp, haceCuanto as haceCuantoMedia, ordenarApps } from "@/components/media";
import es from "@/i18n/mensajes-es";

type Fila = Parameters<typeof ordenarApps>[0][number];
const app = (app: string, mas: Partial<Fila> = {}): Fila => ({ app, nombre: app, accion: "", que: "", comoA: "", grupo: "Documentos", instalada: null, editor: "ArtCraft", actualizada: null, ...mas });

describe("Media como el ArtCraft Launcher", () => {
  it("la insignia dice en qué está cada app", () => {
    const base = { soloEscritorio: false, escritorio: undefined, instalada: null, instalacion: null, falta: null, ultima: null };
    expect(estadoDeApp(base).id).toBe("disponible");
    expect(estadoDeApp({ ...base, instalada: "0.24.1" }).id).toBe("instalada");
    expect(estadoDeApp({ ...base, instalada: "0.24.1", ultima: { version: "0.24.6", fecha: "", url: "", notas: "" } }).tono).toBe("nueva");
    expect(estadoDeApp({ ...base, instalada: "0.24.6", ultima: { version: "0.24.6", fecha: "", url: "", notas: "" } }).id).toBe("instalada");
    expect(estadoDeApp({ ...base, instalacion: { fase: "descargando", progreso: 0.2, detalle: "" } }).id).toBe("instalando");
    expect(estadoDeApp({ ...base, soloEscritorio: true, escritorio: false }).id).toBe("soloDescarga");
    expect(estadoDeApp({ ...base, soloEscritorio: true, escritorio: true, instalada: "x 1.0", falta: "sudo apt install y" }).id).toBe("faltaPaso");
  });

  it("busca sin importar acentos ni mayúsculas, ordena y deja las fijadas arriba", () => {
    const filas = [
      app("wordcraft", { nombre: "WordCraft", accion: "Escribir un documento", actualizada: "2026-12-09" }),
      app("photocraft", { nombre: "PhotoCraft", accion: "Editar una foto", grupo: "Imagen y diseño", instalada: "0.24.1", actualizada: "2026-12-10" }),
      app("mailcraft", { nombre: "MailCraft", que: "Correo y calendario", editor: "UCS Labs", actualizada: "2026-12-14" }),
    ];
    const ids = (o: Parameters<typeof ordenarApps>[1], q = "", f: string[] = []) => ordenarApps(filas, o, q, new Set(f)).map((a) => a.app);
    expect(ids("nombre")).toEqual(["mailcraft", "photocraft", "wordcraft"]);
    expect(ids("nombre-desc")).toEqual(["wordcraft", "photocraft", "mailcraft"]);
    expect(ids("recientes")).toEqual(["mailcraft", "photocraft", "wordcraft"]);
    expect(ids("instaladas")[0]).toBe("photocraft");
    expect(ids("tarea")[0]).toBe("photocraft");
    expect(ids("nombre", "CALENDARIO")).toEqual(["mailcraft"]);
    expect(ids("nombre", "ucs labs")).toEqual(["mailcraft"]);
    expect(ids("nombre", "", ["wordcraft"])).toEqual(["wordcraft", "mailcraft", "photocraft"]);
  });

  it("dice hace cuánto se revisó", () => {
    const ahora = Date.parse("2026-12-14T12:00:00Z");
    const th = createTranslator({ locale: "es", messages: es, namespace: "media.apps.hace" });
    const haceCuanto = (iso: string | null) => haceCuantoMedia(iso, ahora, th, "es");
    expect(haceCuanto(null)).toBe("sin revisar todavía");
    expect(haceCuanto("2026-12-14T11:59:40Z")).toBe("ahora mismo");
    expect(haceCuanto("2026-12-14T11:35:00Z")).toBe("hace 25 min");
    expect(haceCuanto("2026-12-14T07:00:00Z")).toBe("hace 5 h");
    expect(haceCuanto("2026-12-01T07:00:00Z")).toMatch(/^el 1 dic/);
  });
});
