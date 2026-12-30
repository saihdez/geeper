import { describe, expect, it } from "vitest";
import { fallosEnLinea, pedidoComprobar, pruebasDe } from "@/servicios/shady/evidencia";
import { leerEventoClaude, type EventoShady } from "@/servicios/shady/texto";
import { leerEventoCodex } from "@/servicios/chatgpt-texto";

const corre = (comando: string, fallo?: boolean): EventoShady => ({ tipo: "herramienta", texto: `Corre: ${comando}`, comando, ...(fallo ? { fallo } : {}) });
const cambia: EventoShady = { tipo: "herramienta", texto: "Cambia a.ts" };
const fin = (lineas: string): EventoShady => ({ tipo: "fin", texto: `Listo.\n\n**Comprobado:**\n${lineas}` });
const una = (...e: EventoShady[]) => pruebasDe(e)![0];

describe("«terminado» con pruebas en ShadyAI", () => {
  it("vale si el comando corrió entero después del último cambio", () => {
    expect(una(cambia, corre("cd x && pnpm  test a"), fin("- [x] Suma bien — `pnpm test a`"))).toEqual({ que: "Suma bien", estado: "comprobado", detalle: "pnpm test a" });
  });
  it("no vale si no corrió, fue antes del cambio, falló o se filtró la salida", () => {
    const f = fin("- [x] Suma - `pnpm test`");
    expect(una(cambia, f)?.motivo).toBe("no_corrio");
    expect(una(corre("pnpm test"), cambia, f)?.motivo).toBe("antes");
    expect(una(cambia, corre("pnpm test", true), f)?.estado).toBe("fallo");
    expect(una(cambia, corre("pnpm test | tail -5"), f)?.motivo).toBe("filtrado");
    expect(una(cambia, corre("pnpm test -t 'a|b' || exit 1"), f)?.estado).toBe("comprobado");
    expect(una(cambia, corre("pnpm test"), corre("pnpm test", true), f)?.estado).toBe("fallo");
  });
  it("un cambio hecho con un comando también cuenta, y mirar no es cambiar", () => {
    const f = fin("- [x] Suma - `pnpm test`");
    for (const c of ["sed -i 's/a/b/' x.ts", "sed -E -i.bak 's/a/b/' x.ts", "perl -pi -e 's/a/b/' x", "git apply p.diff", "pnpm prettier --write src", "cat > a.ts <<'E'\nx\nE", "python3 - <<'E'\nopen('a','w').write('x')\nE"])
      expect(una(corre("pnpm test"), corre(c), f)?.motivo, c).toBe("antes");
    for (const c of ["sed -n 1,5p x.ts", "cat x.ts", "git diff", "grep -i a x.ts", "pnpm lint > /tmp/l.log"])
      expect(una(cambia, corre("pnpm test"), corre(c), f)?.estado, c).toBe("comprobado");
  });
  it("arma el pedido para cerrar sólo lo que falta", () => {
    const p = pedidoComprobar(pruebasDe([corre("pnpm test"), cambia, corre("pnpm lint"), fin("- [x] Suma — `pnpm test`\n- [x] Limpio — `pnpm lint`")])!);
    expect(p).toContain("- Suma (se probó antes del último cambio: pnpm test)");
    expect(p).not.toContain("- Limpio");
  });
  it("lo que no se pudo probar se dice con su motivo, y no hay nada que mostrar si no cambió archivos", () => {
    expect(una(cambia, fin("- [ ] Se ve bien en el teléfono — falta mirarlo"))).toEqual({ que: "Se ve bien en el teléfono", estado: "sin_comprobar", detalle: "falta mirarlo" });
    expect(pruebasDe([cambia, { tipo: "fin", texto: "Listo." }])).toEqual([]);
    expect(pruebasDe([{ tipo: "fin", texto: "Son tres archivos." }])).toBeNull();
  });
  it("sólo cuenta la última vuelta", () => {
    expect(una(corre("pnpm test"), { tipo: "aviso", texto: "Tú: otra cosa" }, cambia, fin("- [x] Va — `pnpm test`"))?.motivo).toBe("no_corrio");
  });
  it("los comandos y sus fallos se leen de Claude Code y de Codex", () => {
    const l = JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "pnpm test" } }] } });
    expect(leerEventoClaude(l)[0]).toMatchObject({ comando: "pnpm test", id: "t1" });
    expect(fallosEnLinea(JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: true }] } }))).toEqual(["t1"]);
    expect(fallosEnLinea("no es json \"is_error\":true")).toEqual([]);
    expect(leerEventoCodex(JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "x", exit_code: 1 } })).eventos[0]).toMatchObject({ comando: "x", fallo: true });
  });
});
