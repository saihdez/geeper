import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lugaresRustyfiles, ordenExplorador } from "@/lib/explorador";
import { archivoRustyfiles, bibliotecasQueFaltan, descargaVerificable, fichaLinux, ordenesPredeterminado } from "@/lib/instalar-explorador";

const RF = "/mnt/c/Users/ana/AppData/Local/rustyfiles/current/rustyfiles.exe";

describe("explorador de archivos", () => {
  it("nada en Geeper abre carpetas por su cuenta: todo pasa por src/lib/explorador.ts", () => {
    const sueltos = ["src", "worker", "escritorio"].flatMap((d) => readdirSync(d, { recursive: true, encoding: "utf8" }).map((f) => path.join(d, f)))
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("generated") && f !== path.join("src", "lib", "explorador.ts"))
      .filter((f) => /explorer\.exe|xdg-open|showItemInFolder|(?<!catch\(\(\) => )shell\.openPath/.test(readFileSync(f, "utf8")));
    expect(sueltos).toEqual([]);
  });

  it("usa rustyfiles si está y, si no, el del sistema", () => {
    const dir = "C:\\Mis videos";
    expect(ordenExplorador("wsl", dir, false, RF)).toEqual([RF, [dir]]);
    expect(ordenExplorador("wsl", `${dir}\\a b.mp4`, true, RF)).toEqual([RF, ["--select", `${dir}\\a b.mp4`]]);
    expect(ordenExplorador("windows", dir, false, null)).toEqual(["explorer.exe", [dir]]);
    expect(ordenExplorador("windows", `${dir}\\a.mp4`, true, null)).toEqual(["explorer.exe", [`/select,${dir}\\a.mp4`]]);
    expect(ordenExplorador("mac", "/v/a.mp4", true, "/Applications/rustyfiles.app")).toEqual(["open", ["-a", "/Applications/rustyfiles.app", "/v"]]);
    expect(ordenExplorador("mac", "/v/a.mp4", true, null)).toEqual(["open", ["-R", "/v/a.mp4"]]);
    expect(ordenExplorador("linux", "/v/a.mp4", true, null)).toEqual(["xdg-open", ["/v"]]);
    expect(ordenExplorador("linux", "/v/a.mp4", true, "/d/rustyfiles/AppRun")).toEqual(["/d/rustyfiles/AppRun", ["--select", "/v/a.mp4"]]);
  });

  it("lo busca donde lo dejan su instalador, su script y Scoop", () => {
    expect(lugaresRustyfiles("wsl", "/mnt/c/Users/ana/AppData/Local")).toEqual([RF, "/mnt/c/Users/ana/AppData/Local/Programs/rustyfiles/rustyfiles.exe", "/mnt/c/Users/ana/scoop/apps/rustyfiles/current/rustyfiles.exe"]);
    expect(lugaresRustyfiles("windows", "C:\\Users\\ana\\AppData\\Local")[0]).toBe("C:\\Users\\ana\\AppData\\Local\\rustyfiles\\current\\rustyfiles.exe");
    expect(lugaresRustyfiles("linux", "/home/ana/.local/share")).toEqual(["/home/ana/.local/share/rustyfiles-app/AppRun", "/usr/bin/rustyfiles"]);
  });

  it("al instalarlo queda de predeterminado: en Mac solo, en Windows con la pregunta de rustyfiles y sin tocar el registro", () => {
    const mac = ordenesPredeterminado("mac", "/Applications/rustyfiles.app");
    expect(mac[0]).toEqual(["defaults", ["write", "-g", "NSFileViewer", "-string", "com.rustyfiles.mac"]]);
    expect(mac[1]![1].at(-1)).toContain('$("public.folder")');
    expect(ordenesPredeterminado("linux", "/d/rustyfiles/AppRun")).toEqual([["xdg-mime", ["default", "com.rustyfiles.linux.desktop", "inode/directory"]]]);
    expect(fichaLinux("/d/rustyfiles/AppRun")).toContain("\nExec=/d/rustyfiles/AppRun %U\nIcon=/d/rustyfiles/rustyfiles.png\n");
    expect(fichaLinux("/mi casa/AppRun")).toContain('\nExec="/mi casa/AppRun" %U\n');
    expect(ordenesPredeterminado("windows", RF)).toEqual([[RF, []]]);
    expect(ordenesPredeterminado("wsl", RF)).toEqual([[RF, []]]);
  });

  it("en Linux ve qué biblioteca falta antes de dejarlo de predeterminado", () => {
    expect(bibliotecasQueFaltan("\tlibxkbcommon.so.0 => /lib/libxkbcommon.so.0 (0x00007e)\n\tlibxkbcommon-x11.so.0 => not found\n")).toEqual(["libxkbcommon-x11.so.0"]);
    expect(bibliotecasQueFaltan("\tlibc.so.6 => /lib/libc.so.6 (0x00007e)\n")).toEqual([]);
  });

  it("sólo acepta el archivo oficial con su huella", () => {
    const url = "https://github.com/gelenmedya/rustyfiles/releases/download/v1/rustyfiles-win-Setup.exe";
    const con = (x: object) => ({ assets: [{ name: "rustyfiles-win-Setup.exe", digest: `sha256:${"A".repeat(64)}`, browser_download_url: url, ...x }] });
    expect(archivoRustyfiles("wsl", "x64")).toBe("rustyfiles-win-Setup.exe");
    expect(archivoRustyfiles("linux", "x64")).toBe("rustyfiles-linux-x86_64.AppImage");
    expect(archivoRustyfiles("linux", "arm64")).toBe("rustyfiles-linux-aarch64.AppImage");
    expect(archivoRustyfiles("linux", "ia32")).toBeNull();
    expect(archivoRustyfiles("mac", "arm64", "25.1.0")).toBe("rustyfiles-mac.dmg");
    expect(archivoRustyfiles("mac", "arm64", "24.6.0")).toBeNull();
    expect(descargaVerificable(con({}), "rustyfiles-win-Setup.exe")).toEqual({ url, sha256: "a".repeat(64) });
    expect(descargaVerificable(con({ digest: null }), "rustyfiles-win-Setup.exe")).toBeNull();
    expect(descargaVerificable(con({ browser_download_url: "https://rustyfiles.org/x.exe" }), "rustyfiles-win-Setup.exe")).toBeNull();
    expect(descargaVerificable({}, "rustyfiles-win-Setup.exe")).toBeNull();
  });
});
