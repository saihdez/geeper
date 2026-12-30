/** Qué modelo abre la IA local cuando no están los de siempre. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { modeloEnDisco } from "@/servicios/llama-local";

const d = fs.mkdtempSync(path.join(os.tmpdir(), "modelos-"));
afterAll(() => fs.rmSync(d, { recursive: true, force: true }));
const f = (n: string) => path.join(d, n);

it("usa el de siempre si está; si no, el más liviano que se pueda abrir", () => {
  const preferidos = [f("primero.gguf"), f("segundo.gguf")];
  expect(modeloEnDisco(preferidos)).toBe(f("segundo.gguf"));
  fs.writeFileSync(f("grande.gguf"), "123456");
  fs.writeFileSync(f("chico.gguf"), "123");
  fs.writeFileSync(f("chico-borrador.gguf"), "1");
  fs.writeFileSync(f("partido-00002-of-00002.gguf"), "1");
  fs.writeFileSync(f("a-medias.gguf"), "");
  expect(modeloEnDisco(preferidos)).toBe(f("chico.gguf"));
  fs.writeFileSync(f("segundo.gguf"), "12345678");
  expect(modeloEnDisco(preferidos)).toBe(f("segundo.gguf"));
});
