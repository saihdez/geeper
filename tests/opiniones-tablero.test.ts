import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { abrirTablero, sincronizar } from "../scripts/opiniones/tablero";
import { leerMensaje } from "../scripts/opiniones/triaje";
import { esquemaTablero } from "../src/servicios/shady/entregas";

const bloqueado = leerMensaje({
  number: 7, title: "Privado", body: "Datos de contacto", state: "open", created_at: "2026-12-17",
  labels: ["publico:42", "automatizacion-error"],
});
const issue = { number: 42, title: "Mejorar el chat", state: "open", labels: [{ name: "aprobada" }], updated_at: "2026-12-17" };

it("combina el error del buzón con el plan público y da prioridad al cierre", async () => {
  const gh = { pedir: async () => [issue, { ...issue, number: 2, pull_request: {} }, { ...issue, number: 3, labels: [] }] };
  const tablero = await sincronizar(gh, [bloqueado], { sincronizado: 0, tickets: [] });
  expect(tablero.tickets).toHaveLength(1);
  expect(tablero.tickets[0]).toMatchObject({ numero: 42, fase: "bloqueada" });
  expect(JSON.stringify(tablero)).not.toMatch(/Privado|contacto|publico:42/);
  const cerrado = { ...issue, state: "closed", labels: [...issue.labels, {name: "version:0.1.123"}] };
  const actualizado = await sincronizar({pedir: async () => [cerrado]}, [bloqueado], tablero);
  expect(actualizado.tickets[0]).toMatchObject({ fase: "cerrada", version: "0.1.123" });
});

it("conserva el paso fallido entre vueltas, permite reanudar y retira la tarjeta cancelada", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tablero-"));
  try {
    const gh = { pedir: async () => [issue] };
    const leer = () => esquemaTablero.parse(JSON.parse(readFileSync(join(dir,"tablero.json"), "utf8"))).tickets;
    const anotar = await abrirTablero(dir, gh, []);
    anotar(42, issue.title, {fase: "pruebas", paso: "test"});
    anotar(42, "", {fase: "bloqueada"});
    await abrirTablero(dir, gh, [bloqueado]);
    expect(leer()[0]).toMatchObject({titulo: issue.title, fase: "bloqueada", paso: "test"});
    const continuar = await abrirTablero(dir, gh, []);
    expect(leer()[0]?.fase).toBe("cola");
    continuar(42, issue.title, null);
    expect(leer()).toEqual([]);
  } finally {
    rmSync(dir, {recursive:true, force:true});
  }
});
