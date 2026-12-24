import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CuentasIa } from "@/components/cuentas-ia";

// Antes de f9e605d el módulo de Configuración sólo ofrecía IaNemotron.
// Turbopack puede mantener esa versión cargada al actualizar una ventana abierta.
vi.mock("@/components/ia-nemotron", () => ({ IaNemotron: () => null, useClaveNemotron: undefined }));

it("monta las cuentas de Shady aunque la vista de Configuración siga en su versión anterior", () => {
  expect(renderToStaticMarkup(createElement(CuentasIa, {}))).toContain('data-accion="cuentas"');
});
