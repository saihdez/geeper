/** La PC no se suspende sola con un trabajo en marcha, y vuelve a poder hacerlo al terminar. */
import { spawnSync } from "node:child_process";
import { expect, it, vi } from "vitest";
import { comandoDespierta, mantenerDespierta } from "../worker/despierta";

it("en WSL y en Windows se lo pide a Windows; en Mac y Linux, a lo suyo", () => {
  expect(comandoDespierta("linux", true)).toEqual(comandoDespierta("windows", false));
  expect(comandoDespierta("windows", false)[1].at(-1)).toContain("SetThreadExecutionState");
  expect(comandoDespierta("mac", false)[0]).toBe("caffeinate");
  expect(comandoDespierta("linux", false)[0]).toBe("systemd-inhibit");
});

it.skipIf(process.platform === "win32")("lanza un solo programa y lo cierra al terminar", async () => {
  const marca = `despierta-${process.pid}`;
  const vivos = () => spawnSync("pgrep", ["-f", `^cat - ${marca}`], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean).length;
  const avisar = vi.fn();
  // `cat - <marca>` lee la entrada, como los de verdad.
  const falso: [string, string[]] = ["cat", ["-", marca]];
  mantenerDespierta(true, avisar, falso);
  mantenerDespierta(true, avisar, falso);
  await vi.waitFor(() => expect(vivos()).toBe(1));
  mantenerDespierta(false, avisar, falso);
  await vi.waitFor(() => expect(vivos()).toBe(0));
  expect(avisar).not.toHaveBeenCalled();
});

it("si el programa no está, lo dice una vez y no insiste", async () => {
  const avisar = vi.fn();
  const falta: [string, string[]] = ["programa-que-no-existe", []];
  mantenerDespierta(true, avisar, falta);
  await vi.waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
  mantenerDespierta(true, avisar, falta);
  await new Promise((r) => setTimeout(r, 50));
  expect(avisar).toHaveBeenCalledTimes(1);
});
