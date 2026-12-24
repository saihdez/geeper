/**
 * Caracterización de `verificarPedido` (copia del contrato de la consola): fija cada respuesta y el orden
 * en que se decide, para notar cualquier cambio al volver a copiar src/lib/consola-dimerso/firma.ts.
 */
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  CABECERAS, cadenaCanonica, firmarPedido, nonceEnMemoria, verificarPedido,
  type PedidoAFirmar, type PedidoAVerificar,
} from "@/lib/consola-dimerso/firma";

const VIGENTE = { id: "k1", valor: "secreto-de-prueba-vigente-0123456789abcdef" };
const SIGUIENTE = { id: "k2", valor: "secreto-de-prueba-siguiente-0123456789abcd" };
const AHORA = new Date("2026-12-01T12:00:00Z");
const SEGUNDOS = AHORA.getTime() / 1000;
const ACTOR = { id: "u_0001", correo: "ana@example.com" };
const MOTIVO = { codigo: "sincronizacion", texto: "Resumen de campañas" };
const BASE = { audiencia: "geeper:production", ruta: "/api/console/v1/campanas", cuerpo: '{"a":1}' };

const ESCRITURA: PedidoAFirmar = {
  ...BASE, metodo: "PUT", actor: ACTOR, motivo: MOTIVO, idempotencia: "idem-0123456789abcdef", version: "v7",
  secreto: VIGENTE, ahora: AHORA,
};
const LECTURA: PedidoAFirmar = { ...BASE, metodo: "GET", cuerpo: "", actor: ACTOR, secreto: VIGENTE, ahora: AHORA };

function pedido(cabeceras: Record<string, string>, cambios: Partial<PedidoAVerificar> = {}): PedidoAVerificar {
  return {
    ...BASE, metodo: "PUT", cabecera: (n) => cabeceras[n], secretos: [VIGENTE],
    reclamarNonce: nonceEnMemoria(), ahora: AHORA, ...cambios,
  };
}

/** Cambia cabeceras y vuelve a firmar a mano: la firma es buena, pero el contenido puede no serlo. */
function refirmar(cambios: Record<string, string>, metodo = "PUT") {
  const c = { ...firmarPedido(ESCRITURA), ...cambios };
  const cadena = cadenaCanonica({
    ...BASE, metodo, query: "", fecha: c[CABECERAS.fecha]!, nonce: c[CABECERAS.nonce]!, llave: c[CABECERAS.llave]!,
    actor: c[CABECERAS.actor]!, motivo: c[CABECERAS.motivo]!, idempotencia: c[CABECERAS.idempotencia]!,
    version: c[CABECERAS.version]!,
  });
  c[CABECERAS.firma] = `v1=${createHmac("sha256", VIGENTE.valor).update(cadena).digest("hex")}`;
  return c;
}

describe("verificarPedido: lo que acepta", () => {
  it("una escritura completa devuelve todos sus datos", async () => {
    const c = firmarPedido(ESCRITURA);
    expect(await verificarPedido(pedido(c))).toEqual({
      ok: true,
      pedido: {
        actor: ACTOR, motivo: MOTIVO, idempotencia: "idem-0123456789abcdef", version: "v7",
        nonce: c[CABECERAS.nonce], llave: "k1",
      },
    });
  });

  it("una lectura deja en null lo que no viaja", async () => {
    const v = await verificarPedido(pedido(firmarPedido(LECTURA), { metodo: "GET", cuerpo: "" }));
    expect(v).toMatchObject({ ok: true, pedido: { motivo: null, idempotencia: null, version: null } });
  });

  it("el secreto siguiente sirve durante la rotación y los vacíos se ignoran", async () => {
    const c = firmarPedido({ ...ESCRITURA, secreto: SIGUIENTE });
    expect(await verificarPedido(pedido(c, { secretos: [null, VIGENTE, undefined, SIGUIENTE] }))).toMatchObject({
      ok: true, pedido: { llave: "k2" },
    });
  });
});

describe("verificarPedido: firma inválida, sin pistas y sin gastar el nonce", () => {
  const buena = firmarPedido(ESCRITURA);
  const casos: [string, Record<string, string>, Partial<PedidoAVerificar>][] = [
    ["sin secretos", buena, { secretos: [] }],
    ["secreto corto", buena, { secretos: [{ id: "k1", valor: "corto" }] }],
    ["audiencia mal escrita", buena, { audiencia: "Geeper" }],
    ["otra audiencia", buena, { audiencia: "geeper:staging" }],
    ["otra ruta", buena, { ruta: "/otra" }],
    ["otra query", buena, { query: "a=1" }],
    ["otro cuerpo", buena, { cuerpo: "{}" }],
    ["otro método", buena, { metodo: "POST" }],
    ["sin firma", { ...buena, [CABECERAS.firma]: "" }, {}],
    ["firma con otro formato", { ...buena, [CABECERAS.firma]: "v2=abc" }, {}],
    ["firma ajena", { ...buena, [CABECERAS.firma]: `v1=${"0".repeat(64)}` }, {}],
    ["la llave no es la del secreto que firmó", refirmar({ [CABECERAS.llave]: "k2" }), { secretos: [VIGENTE, SIGUIENTE] }],
    ["sin ninguna cabecera", {}, {}],
  ];
  it.each(casos)("%s", async (_nombre, cabeceras, cambios) => {
    const reclamarNonce = vi.fn(async () => true);
    expect(await verificarPedido(pedido(cabeceras, { ...cambios, reclamarNonce }))).toEqual({ ok: false, codigo: "invalid_signature" });
    expect(reclamarNonce).not.toHaveBeenCalled();
  });
});

describe("verificarPedido: con la firma ya validada", () => {
  it.each([[-60, true], [60, true], [-61, false], [61, false]])("a %i s de la hora del servidor: %s", async (desfase, pasa) => {
    const ahora = new Date(AHORA.getTime() + desfase * 1000);
    const v = await verificarPedido(pedido(firmarPedido(ESCRITURA), { ahora }));
    if (pasa) expect(v.ok).toBe(true);
    else expect(v).toEqual({ ok: false, codigo: "timestamp_out_of_window", horaDelServidor: SEGUNDOS + desfase });
  });

  it("una fecha que no es un número cuenta como fuera de hora, antes que la forma", async () => {
    const c = refirmar({ [CABECERAS.fecha]: "ayer", [CABECERAS.actor]: "" });
    expect(await verificarPedido(pedido(c))).toMatchObject({ ok: false, codigo: "timestamp_out_of_window" });
  });

  it.each([
    ["nonce", CABECERAS.nonce, "x"],
    ["actor vacío", CABECERAS.actor, ""],
    ["motivo ilegible", CABECERAS.motivo, "sin-separador"],
    ["escritura sin motivo", CABECERAS.motivo, ""],
    ["clave de idempotencia", CABECERAS.idempotencia, "?"],
    ["escritura sin clave", CABECERAS.idempotencia, ""],
    ["versión con tildes", CABECERAS.version, "versión"],
  ])("pedido inválido: %s", async (_nombre, cabecera, valor) => {
    const reclamarNonce = vi.fn(async () => true);
    const v = await verificarPedido(pedido(refirmar({ [cabecera]: valor }), { reclamarNonce }));
    expect(v).toEqual({ ok: false, codigo: "invalid_request" });
    expect(reclamarNonce).not.toHaveBeenCalled();
  });

  it("el mismo pedido no pasa dos veces", async () => {
    const p = pedido(firmarPedido(ESCRITURA));
    expect((await verificarPedido(p)).ok).toBe(true);
    expect(await verificarPedido(p)).toEqual({ ok: false, codigo: "nonce_replayed" });
  });
});
