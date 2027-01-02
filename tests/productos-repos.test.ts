import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { conNegocio, fichaDeRepo, funcionesDeReadme, idDeRepo, nombreDeProducto, portadaDeReadme, productoPorNombre, textoLlano } from "../src/lib/productos";
import { fichaDeCarpeta } from "../src/servicios/productos";

describe("productos desde los repos de la persona", () => {
  it("lee la lista bajo «Funciones» y se salta comandos, rutas y enlaces", () => {
    const readme = [
      "# Mi App", "",
      "## Instalación", "", "- `pnpm install`", "- npm run dev", "",
      "## Funciones", "",
      "- **Reservas** en línea desde tu [página](https://x.y)", "- ✅ Recordatorios por correo", "- src/app.ts", "- ok", "",
    ].join("\n");
    expect(funcionesDeReadme(readme)).toEqual(["Reservas en línea desde tu página", "Recordatorios por correo"]);
  });

  it("sin encabezado de funciones toma la primera lista con frases; sin listas, nada", () => {
    expect(funcionesDeReadme("Intro.\n\n* Atiende WhatsApp con datos reales\n* Deja pendientes para el equipo\n")).toHaveLength(2);
    expect(funcionesDeReadme("Sólo un párrafo sin listas.")).toEqual([]);
  });

  it("toma el título y la primera frase, sin insignias ni imágenes", () => {
    const r = portadaDeReadme("# Delta\n\n[![build](https://img)](https://ci)\n\n<p align=center><img src=x></p>\n\nDelta lleva tus cuentas al día. Y mucho más.\n");
    expect(r).toEqual({ titulo: "Delta", que: "Delta lleva tus cuentas al día." });
    expect(textoLlano("**hola** `mundo` [enlace](u)")).toBe("hola mundo enlace");
  });

  it("package.json y geeper-producto.json mandan sobre el README", () => {
    const f = fichaDeRepo("app", { readme: "# Otro nombre\n\nTexto del readme largo.", paquete: JSON.stringify({ displayName: "App Linda", description: "Hace cosas útiles." }) });
    expect(f).toMatchObject({ nombre: "App Linda", que: "Hace cosas útiles." });
    const g = fichaDeRepo("app", { paquete: JSON.stringify({ displayName: "App Linda" }), escrito: JSON.stringify({ nombre: "La App", funciones: ["Una función clara y escrita"] }) });
    expect(g).toMatchObject({ nombre: "La App", funciones: ["Una función clara y escrita"] });
    // Un geeper-producto.json roto no rompe nada: se ignora.
    expect(fichaDeRepo("app", { escrito: "{nope" }).escrito).toBeNull();
  });

  it("lo que la persona contó en «Mi negocio» manda sobre un README con otro nombre", () => {
    const f = fichaDeRepo("agenda", { readme: "# Salón Uno Reservas\n\nSalón Uno Reservas is a booking app for salons.\n\n- Books things for your customers\n- Sends many useful emails\n" });
    const n = { nombre: "Agenda", enlace: "https://agenda.com", hago: ["Tus clientes reservan en línea."] };
    expect(conNegocio(f, n)).toMatchObject({ nombre: "Agenda", que: "Tus clientes reservan en línea", funciones: ["Tus clientes reservan en línea"], web: "https://agenda.com", etiquetas: ["#Agenda"] });
    expect(JSON.stringify(conNegocio(f, n))).not.toContain("Salón Uno");
    // Sin nada anotado quedan las funciones del repo, pero nunca la frase con el otro nombre.
    expect(conNegocio(f, { ...n, hago: [] })).toMatchObject({ que: "", funciones: f.funciones });
    expect(conNegocio(f, undefined)).toBe(f);
    // Con el mismo nombre también gana lo que contó la persona, salvo que el repo traiga su frase para campañas.
    const igual = fichaDeRepo("agenda", { readme: "# Agenda\n\nMulti-tenant booking SaaS for developers and teams.\n" });
    expect(conNegocio(igual, n).que).toBe("Tus clientes reservan en línea");
    expect(conNegocio({ ...igual, que: "Reserva fácil", escrito: { que: "Reserva fácil" } as never }, n).que).toBe("Reserva fácil");
  });

  it("ids, nombres y búsqueda por nombre de marca", () => {
    expect(idDeRepo("Mi_Repo.2")).toBe("mi-repo-2");
    expect(idDeRepo("123")).toBeNull();
    expect(nombreDeProducto("agenda-pro")).toBe("Agenda pro");
    expect(nombreDeProducto("x", [{ id: "x", nombre: "Equis" }])).toBe("Equis");
    expect(productoPorNombre([{ id: "delta", nombre: "Délta App" }], "delta app")?.id).toBe("delta");
  });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-producto-"));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("lee los archivos del repo en la carpeta, con el README en español primero", async () => {
    fs.writeFileSync(path.join(dir, "README.md"), "# English\n\nAn English readme here.");
    fs.writeFileSync(path.join(dir, "README.es.md"), "# Español\n\nUn README en español aquí.\n\n## Funciones\n\n- Hace la primera cosa útil\n- Hace la segunda cosa útil\n");
    const f = await fichaDeCarpeta("mi-repo", dir);
    expect(f).toMatchObject({ id: "mi-repo", nombre: "Español", que: "Un README en español aquí.", funciones: ["Hace la primera cosa útil", "Hace la segunda cosa útil"] });
    expect(await fichaDeCarpeta("999", dir)).toBeNull();
  });
});
