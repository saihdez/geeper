import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Corre scripts/verificar-vpn.ts como proceso, sin red ni Windows: un powershell.exe de mentira en el PATH
// (responde según la orden que recibe) y un fetch de mentira precargado (tests/ayudas/fetch-falso-vpn.mjs).
const RAIZ = path.resolve(__dirname, "..");
const TSX = path.join(RAIZ, "node_modules", ".bin", "tsx");
const SCRIPT = path.join(RAIZ, "scripts", "verificar-vpn.ts");
const PRECARGA = path.join(RAIZ, "tests", "ayudas", "fetch-falso-vpn.mjs");

const STUB = `#!/bin/bash
c="\${@: -1}"
r() { if [ "$1" = "__FALLA__" ]; then exit 1; fi; printf '%s' "$1"; exit 0; }
case "$c" in
  *api6.ipify*) r "$PS_V6" ;;
  *"api.country.is/; "*) r "$PS_WIN" ;;
  *Get-Service*) r "$PS_TUNEL" ;;
  *Get-DnsClientServerAddress*) r "$PS_DNS" ;;
  *Get-TimeZone*) r "$PS_SISTEMA" ;;
  *CapabilityAccessManager*) r "$PS_UBIC" ;;
esac
exit 1
`;

let tmp: string;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vpn-"));
  fs.mkdirSync(path.join(tmp, "bin"));
  fs.writeFileSync(path.join(tmp, "bin", "powershell.exe"), STUB, { mode: 0o755 });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const BIEN = {
  FALSO_PAIS: "US", PS_WIN: "US 203.0.113.9", PS_V6: "", PS_TUNEL: "WireGuardTunnel$vpn=Running", PS_DNS: "wg0: 10.0.0.1\nEthernet: 192.168.1.1",
  PS_SISTEMA: "Eastern Standard Time\nUnited States\nen-US\nen-US", PS_UBIC: "Deny",
};

function correr(args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(TSX, ["--import", PRECARGA, SCRIPT, ...args], {
    cwd: RAIZ, encoding: "utf8", timeout: 60_000,
    env: { NODE_ENV: "test", PATH: `${path.join(tmp, "bin")}:${process.env.PATH}`, HOME: process.env.HOME, GEEPER_DATA: tmp, GEEPER_DB: path.join(tmp, "vacia.db"), ...BIEN, ...env },
  });
  return { codigo: r.status, salida: r.stdout.replace(/\x1b\[\d+m/g, ""), error: r.stderr };
}

describe("verificar-vpn main (caracterización)", () => {
  it("sin país válido: avisa y sale con 2", () => {
    const r = correr([]);
    expect(r.codigo).toBe(2);
    expect(r.error).toContain("Indica el país esperado");
    expect(correr(["USA"]).codigo).toBe(2);
  });

  it("todo bien", () => {
    const r = correr(["us"]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toBe(`País esperado: US

✓ Salida desde WSL: US · 203.0.113.9
✓ Salida desde Windows: US · 203.0.113.9
✓ IPv6: sin salida IPv6 (no hay fuga por esa vía)
✓ Túnel WireGuard: vpn=Running
✓ DNS: wg0: 10.0.0.1
! Windows: zona y región: zona «Eastern Standard Time», ubicación «United States», formato en-US, locale en-US
    → Si quieres que coincidan con US: Configuración → Hora e idioma → Fecha y hora (zona horaria) y → Región (país o región). Ver docs/VPN.md §4.
✓ Servicio de ubicación de Windows: desactivado

Todo el equipo sale por US.
`);
  });

  it("todo mal: sin internet, otro país, fuga IPv6, túnel caído, DNS sin túnel, ubicación activa", () => {
    const r = correr(["US"], { FALSO_PAIS: "", PS_WIN: "ES 198.51.100.4", PS_V6: "ES 2001:db8::1", PS_TUNEL: "WireGuardTunnel$vpn=Stopped", PS_DNS: "Ethernet: 192.168.1.1", PS_UBIC: "Allow" });
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain("✗ Salida desde WSL: ningún servicio de IP respondió");
    expect(r.salida).toContain("    → ¿Hay internet?");
    expect(r.salida).toContain("✗ Salida desde Windows: ES · 198.51.100.4 (se esperaba US)");
    expect(r.salida).toContain("    → Activa el túnel en WireGuard con AllowedIPs");
    expect(r.salida).toContain("✗ IPv6: ES · 2001:db8::1 (se esperaba US): fuga por IPv6");
    expect(r.salida).toContain("✗ Túnel WireGuard: vpn=Stopped");
    expect(r.salida).toContain("    → Abre WireGuard y pulsa «Activate».");
    expect(r.salida).toContain("! DNS: Ethernet: 192.168.1.1");
    expect(r.salida).toContain("! Servicio de ubicación de Windows: activado");
    expect(r.salida).toContain("4 problema(s): el equipo NO sale completo por US.");
  });

  it("WSL en otro país; Windows sin powershell; IPv6 sólo desde WSL; sin túnel instalado", () => {
    const r = correr(["US"], { FALSO_PAIS: "FR", PS_WIN: "__FALLA__", PS_V6: "__FALLA__", FALSO_V6: "2001:db8::2", PS_TUNEL: "", PS_DNS: "__FALLA__", PS_SISTEMA: "__FALLA__", PS_UBIC: "__FALLA__" });
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain("✗ Salida desde WSL: FR · 203.0.113.9 (se esperaba US)");
    expect(r.salida).toContain("! Salida desde Windows: no se pudo consultar");
    expect(r.salida).toContain("! IPv6: hay salida IPv6 (2001:db8::2); confirma que es del VPN");
    expect(r.salida).toContain("✗ Túnel WireGuard: no hay ningún túnel instalado como servicio");
    expect(r.salida).not.toContain("DNS:");
    expect(r.salida).not.toContain("Windows: zona");
    expect(r.salida).not.toContain("Servicio de ubicación");
    expect(r.salida).toContain("2 problema(s)");
  });

  it("IPv6 de Windows en el país esperado y Windows en otro país suman un problema", () => {
    const r = correr(["US"], { PS_V6: "US 2001:db8::3", PS_WIN: "MX 1.1.1.1" });
    expect(r.salida).toContain("✓ IPv6: US · 2001:db8::3");
    expect(r.salida).toContain("✗ Salida desde Windows: MX · 1.1.1.1 (se esperaba US)");
    expect(r.salida).toContain("1 problema(s)");
  });
});
