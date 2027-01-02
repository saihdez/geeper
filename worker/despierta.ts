/**
 * Mientras hay un trabajo en marcha, la PC no se suspende sola (la pantalla sí se puede apagar): suspenderla a mitad de
 * un video lo deja «interrumpido». No impide que la persona la suspenda o la apague. Cada programa espera a que se le
 * cierre la entrada, así que si el worker muere la PC vuelve a dormir como siempre. Se apaga con GEEPER_DESPIERTA=0.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { esWsl, SISTEMA, type Sistema } from "@/lib/plataforma";

// 0x80000001: ES_CONTINUOUS | ES_SYSTEM_REQUIRED. Vale para el hilo que lo pide, que se queda leyendo.
const POWERSHELL = [
  "$e = Add-Type -PassThru -Name Energia -Namespace Geeper -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'",
  "[void]$e::SetThreadExecutionState([uint32]2147483649)",
  "[void][Console]::In.ReadToEnd()",
].join("; ");

/** El programa que mantiene despierta la PC en cada sistema. En WSL, la que se duerme es Windows. */
export function comandoDespierta(sistema: Sistema, wsl: boolean): [string, string[]] {
  if (sistema === "windows" || wsl) return ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", POWERSHELL]];
  if (sistema === "mac") return ["caffeinate", ["-i", "cat"]];
  return ["systemd-inhibit", ["--what=idle", "--who=Geeper", "--why=Trabajo en marcha", "cat"]];
}

let proceso: ChildProcess | null = null;
let noSePuede = process.env.GEEPER_DESPIERTA === "0";

export function mantenerDespierta(si: boolean, avisar: (msg: string) => void, [cmd, args] = comandoDespierta(SISTEMA, esWsl())): void {
  if (!si) {
    proceso?.stdin?.end();
    proceso = null;
    return;
  }
  if (proceso || noSePuede) return;
  const p = spawn(cmd, args, { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
  proceso = p;
  p.stdin.on("error", () => undefined);
  const fallo = (motivo: string) => {
    if (proceso !== p) return; // se cerró a propósito
    proceso = null;
    noSePuede = true; // no se insiste en cada vuelta
    avisar(`No se pudo evitar que la PC se suspenda sola (${motivo}): los trabajos siguen igual`);
  };
  p.once("error", (e) => fallo(e.message));
  p.once("exit", (codigo) => fallo(`terminó con ${codigo ?? "una señal"}`));
}
