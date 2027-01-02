/** Qué enlaces abre la app de escritorio en Zen y cuáles en el navegador del sistema. */
import { EventEmitter } from "node:events";
import type { spawn } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { abrirParaPersona, comandoZen, lugaresZen, vaAZen } from "../escritorio/navegador";

const base = "http://127.0.0.1:3300";

function abrir(destino: string, op: { hay?: boolean; plataforma?: NodeJS.Platform } = {}) {
  const hijo = Object.assign(new EventEmitter(), { unref: () => {} });
  const lanzar = vi.fn(() => hijo);
  const delSistema = vi.fn();
  abrirParaPersona(base, destino, delSistema, {
    plataforma: op.plataforma ?? "darwin", casa: "/Users/ana", env: {}, existe: () => op.hay ?? true, lanzar: lanzar as unknown as typeof spawn,
  });
  return { hijo, lanzar, delSistema };
}

describe("qué va a Zen", () => {
  it("los sitios de internet sí; las páginas de Geeper y lo que no es web, no", () => {
    expect(vaAZen(base, "https://github.com/x")).toBe(true);
    expect(vaAZen(base, `${base}/craft/photocraft/`)).toBe(false);
    expect(vaAZen(base, "https://geeper.vercel.app/#clave=1")).toBe(false);
    expect(vaAZen(base, "file:///etc/passwd")).toBe(false);
  });
});

describe("abrir para la persona", () => {
  it("usa Zen si está", () => {
    const { lanzar, delSistema } = abrir("https://github.com/");
    expect(lanzar).toHaveBeenCalledWith("/usr/bin/open", ["-a", "/Applications/Zen.app", "https://github.com/"], expect.anything());
    expect(delSistema).not.toHaveBeenCalled();
  });
  it("sin Zen, o con una página de Geeper, usa el navegador del sistema", () => {
    expect(abrir("https://github.com/", { hay: false }).delSistema).toHaveBeenCalledOnce();
    const craft = abrir(`${base}/craft/photocraft/`);
    expect(craft.delSistema).toHaveBeenCalledOnce();
    expect(craft.lanzar).not.toHaveBeenCalled();
  });
  it("si Zen no abre, pasa al del sistema una sola vez", () => {
    const { hijo, delSistema } = abrir("https://github.com/");
    hijo.emit("error", new Error("no"));
    hijo.emit("exit", 1);
    expect(delSistema).toHaveBeenCalledOnce();
  });
  it("en Windows y Linux, cerrar Zen con error no abre otro navegador", () => {
    const { hijo, delSistema } = abrir("https://github.com/", { plataforma: "linux" });
    hijo.emit("exit", 1);
    expect(delSistema).not.toHaveBeenCalled();
  });
  it("nunca abre lo que no es una página web", () => {
    const { lanzar, delSistema } = abrir("smb://servidor/x");
    expect(lanzar).not.toHaveBeenCalled();
    expect(delSistema).not.toHaveBeenCalled();
  });
});

describe("dónde está y cómo se llama", () => {
  it("busca en las carpetas de cada sistema", () => {
    expect(lugaresZen("win32", "", { ProgramFiles: "C:\\Program Files" })).toEqual(["C:\\Program Files\\Zen Browser\\zen.exe"]);
    expect(lugaresZen("linux", "/home/ana", {})).toContain("/var/lib/flatpak/exports/bin/app.zen_browser.zen");
  });
  it("la dirección va como un solo argumento, ya interpretada", () => {
    expect(comandoZen("win32", "zen.exe", "https://a.com/?q=1&b=2 3")).toEqual(["zen.exe", ["https://a.com/?q=1&b=2%203"]]);
  });
});
