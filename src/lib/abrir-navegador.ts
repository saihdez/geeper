import { spawn } from "node:child_process";
import { LUGAR, type Lugar } from "./explorador";

/** La orden que abre una dirección en el navegador de la persona (función pura). */
export function ordenNavegador(lugar: Lugar, url: string): [string, string[]] {
  return [{ mac: "open", linux: "xdg-open", windows: "explorer.exe", wsl: "explorer.exe" }[lugar], [url]];
}

/** Desde WSL abre el de Windows, que sí ve toda la pantalla. */
export function abrirEnNavegador(url: string): Promise<void> {
  const [cmd, args] = ordenNavegador(LUGAR, url);
  return new Promise((ok, mal) => {
    const h = spawn(cmd, args, { detached: true, stdio: "ignore" });
    h.once("error", () => mal(new Error("No pude abrir el navegador. Ábrelo tú y entra a Geeper desde ahí.")));
    h.once("spawn", () => (h.unref(), ok()));
  });
}
