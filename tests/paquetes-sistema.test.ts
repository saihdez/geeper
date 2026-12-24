import { describe, expect, it } from "vitest";
import { explicarFallo, guionInstalar, paquetesDeComando } from "@/lib/paquetes-sistema";
import { COMANDO_DECODIFICADOR } from "@/servicios/artcraft";
import { comandoLibrerias } from "@/lib/avnac";

describe("paquetes del sistema", () => {
  it("lee los paquetes de los comandos que muestran las apps", () => {
    expect(paquetesDeComando(COMANDO_DECODIFICADOR)).toEqual(["gstreamer1.0-libav"]);
    expect(paquetesDeComando(comandoLibrerias(["libgtk-3.so.0", "libwebkit2gtk-4.1.so.0"])!)).toEqual(["libgtk-3-0", "libwebkit2gtk-4.1-0"]);
    expect(paquetesDeComando("sudo apt install libgtk-3-bin")).toEqual(["libgtk-3-bin"]);
  });

  it("rechaza paquetes fuera de la lista y comandos que no son apt install", () => {
    expect(paquetesDeComando("sudo apt install -y gstreamer1.0-libav curl")).toBeNull();
    expect(paquetesDeComando("sudo apt install -y gstreamer1.0-libav; rm -rf /")).toBeNull();
    expect(paquetesDeComando("sudo rm -rf /")).toBeNull();
    expect(() => guionInstalar(["curl"])).toThrow();
    expect(() => guionInstalar([])).toThrow();
  });

  it("arma el guion sin preguntas y con reintento tras actualizar la lista", () => {
    const g = guionInstalar(["gstreamer1.0-libav"]);
    expect(g).toContain("DEBIAN_FRONTEND=noninteractive");
    expect(g).toContain("apt-get update && apt-get install -y gstreamer1.0-libav");
  });

  it("explica los fallos en palabras simples", () => {
    expect(explicarFallo("E: Could not get lock /var/lib/dpkg/lock-frontend", 100, "wsl")).toMatch(/Otra instalación/);
    expect(explicarFallo("E: Unable to locate package x", 100, "wsl")).toMatch(/no encontró/);
    expect(explicarFallo("", 126, "pkexec")).toMatch(/permiso/);
  });
});
