import { describe, expect, it } from "vitest";
import { lugaresRustyfiles, ordenExplorador } from "@/lib/explorador";
import { archivoRustyfiles, descargaVerificable } from "@/lib/instalar-explorador";

const RF = "/mnt/c/Users/ana/AppData/Local/rustyfiles/current/rustyfiles.exe";

describe("explorador de archivos", () => {
  it("usa rustyfiles si está y, si no, el del sistema", () => {
    const dir = "C:\\Mis videos";
    expect(ordenExplorador("wsl", dir, false, RF)).toEqual([RF, [dir]]);
    expect(ordenExplorador("wsl", `${dir}\\a b.mp4`, true, RF)).toEqual([RF, ["--select", `${dir}\\a b.mp4`]]);
    expect(ordenExplorador("windows", dir, false, null)).toEqual(["explorer.exe", [dir]]);
    expect(ordenExplorador("windows", `${dir}\\a.mp4`, true, null)).toEqual(["explorer.exe", [`/select,${dir}\\a.mp4`]]);
    expect(ordenExplorador("mac", "/v/a.mp4", true, "/Applications/rustyfiles.app")).toEqual(["open", ["-a", "/Applications/rustyfiles.app", "/v"]]);
    expect(ordenExplorador("mac", "/v/a.mp4", true, null)).toEqual(["open", ["-R", "/v/a.mp4"]]);
    expect(ordenExplorador("linux", "/v/a.mp4", true, null)).toEqual(["xdg-open", ["/v"]]);
  });

  it("lo busca donde lo dejan su instalador, su script y Scoop", () => {
    expect(lugaresRustyfiles("wsl", "/mnt/c/Users/ana/AppData/Local")).toEqual([RF, "/mnt/c/Users/ana/AppData/Local/Programs/rustyfiles/rustyfiles.exe", "/mnt/c/Users/ana/scoop/apps/rustyfiles/current/rustyfiles.exe"]);
    expect(lugaresRustyfiles("windows", "C:\\Users\\ana\\AppData\\Local")[0]).toBe("C:\\Users\\ana\\AppData\\Local\\rustyfiles\\current\\rustyfiles.exe");
    expect(lugaresRustyfiles("linux", "")).toEqual([]);
  });

  it("sólo acepta el archivo oficial con su huella", () => {
    const url = "https://github.com/gelenmedya/rustyfiles/releases/download/v1/rustyfiles-win-Setup.exe";
    const con = (x: object) => ({ assets: [{ name: "rustyfiles-win-Setup.exe", digest: `sha256:${"A".repeat(64)}`, browser_download_url: url, ...x }] });
    expect(archivoRustyfiles("wsl", "x64")).toBe("rustyfiles-win-Setup.exe");
    expect(archivoRustyfiles("linux", "x64")).toBeNull();
    expect(descargaVerificable(con({}), "rustyfiles-win-Setup.exe")).toEqual({ url, sha256: "a".repeat(64) });
    expect(descargaVerificable(con({ digest: null }), "rustyfiles-win-Setup.exe")).toBeNull();
    expect(descargaVerificable(con({ browser_download_url: "https://rustyfiles.org/x.exe" }), "rustyfiles-win-Setup.exe")).toBeNull();
    expect(descargaVerificable({}, "rustyfiles-win-Setup.exe")).toBeNull();
  });
});
