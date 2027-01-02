/**
 * Arma Islote (`islote/`, .NET 10) para el sistema donde corre: un solo programa, sin nada que instalar aparte, con su
 * `version.txt`. Va dentro del instalador y Geeper lo pone en su lugar al encenderlo (src/lib/islote.ts).
 *
 *   pnpm tsx scripts/escritorio/armar-islote.ts <carpeta>
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const REPO = path.resolve(__dirname, "..", "..");

export function armarIslote(destino: string, version: string): void {
  const [marco, rid] = { win32: ["net10.0-windows10.0.19041.0", "win-x64"], darwin: ["net10.0", "osx-arm64"] }[process.platform as string] ?? ["net10.0", "linux-x64"];
  const mac = process.platform === "darwin";
  const salida = mac ? path.join(destino, "Islote.app", "Contents", "MacOS") : destino;
  const programa = path.join(salida, process.platform === "win32" ? "Islote.exe" : "Islote");
  fs.rmSync(destino, { recursive: true, force: true });
  execFileSync("dotnet", ["publish", path.join(REPO, "islote", "src", "Islote"), "-c", "Release", "-v", "q", "-f", marco!, "-r", rid!, "--self-contained", "-o", salida,
    "-p:PublishSingleFile=true", "-p:IncludeNativeLibrariesForSelfExtract=true", "-p:EnableCompressionInSingleFile=true", "-p:DebugType=none"], { stdio: "inherit" });
  for (const f of fs.readdirSync(salida)) if (f !== path.basename(programa)) fs.rmSync(path.join(salida, f), { recursive: true });
  const huella = createHash("sha256").update(fs.readFileSync(programa)).digest("hex");
  if (mac) {
    const contents = path.dirname(salida);
    const plist = fs.readFileSync(path.join(REPO, "islote", "src", "Islote", "Recursos", "Info.plist"), "utf8");
    fs.writeFileSync(path.join(contents, "Info.plist"), plist.replaceAll("VERSION", version));
    execFileSync("codesign", ["--force", "--sign", "-", path.dirname(contents)], { stdio: "inherit" });
  }
  fs.copyFileSync(path.join(REPO, "islote", "AVISOS.md"), path.join(destino, "AVISOS.md"));
  fs.writeFileSync(path.join(destino, "version.txt"), huella);
  console.log(`Islote para ${rid}: ${(fs.statSync(programa).size / 1048576).toFixed(0)} MB`);
}

if (process.argv[1]?.endsWith("armar-islote.ts")) armarIslote(path.resolve(process.argv[2] ?? "isla-armada"), "0.1.0");
