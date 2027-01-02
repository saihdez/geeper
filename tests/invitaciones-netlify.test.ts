import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buscarSitioPorUrl, crearSitio, renombrarSitio, subirZip } from "@/servicios/marketing/netlify";

const { guardarInvitacion, leerInvitacion, ponerUrlPublica } = await import("@/lib/invitaciones/construir");
const { publicarInvitacionNetlify } = await import("@/servicios/invitaciones/netlify");

const base = {
  tipo: "xv" as const, nombres: "Mariangel Campos", fecha: "2030-02-20", hora: "16:00", zona: "America/Costa_Rica",
  lugar: { nombre: "Plaza Bella" }, whatsapp: "506 8888 8888",
};

/** Netlify de mentira: registra las llamadas y responde según la ruta. */
function netlifyFalso(rutas: Record<string, (init: RequestInit) => Response>) {
  const llamadas: string[] = [];
  const pedir = vi.fn(async (u: string | URL | Request, init: RequestInit = {}) => {
    const url = String(u).replace("https://api.netlify.com/api/v1", "");
    const clave = `${init.method ?? "GET"} ${url}`;
    llamadas.push(clave);
    const r = Object.entries(rutas).find(([k]) => clave.startsWith(k));
    if (!r) return new Response("no", { status: 500 });
    return r[1](init);
  });
  return { pedir: pedir as unknown as typeof fetch, llamadas };
}

describe("Netlify: piezas", () => {
  it("crea el sitio con el primer nombre libre", async () => {
    const n = netlifyFalso({ "POST /sites": (i) => JSON.parse(String(i.body)).name === "xv-mariangel" ? new Response("", { status: 422 }) : Response.json({ id: "s1", ssl_url: "https://xv-mariangel-campos.netlify.app" }) });
    expect(await crearSitio("k".repeat(30), ["xv-mariangel", "xv-mariangel-campos"], "ab12", n.pedir)).toEqual({ id: "s1", url: "https://xv-mariangel-campos.netlify.app" });
    expect(n.llamadas).toHaveLength(2);
  });
  it("encuentra un sitio subido antes con Netlify Drop por su dirección", async () => {
    const n = netlifyFalso({ "GET /sites": () => Response.json([{ id: "a", ssl_url: "https://otra.netlify.app" }, { id: "b", ssl_url: "https://inspiring-malasada-39aaf3.netlify.app" }]) });
    expect(await buscarSitioPorUrl("k".repeat(30), "https://inspiring-malasada-39aaf3.netlify.app/", n.pedir)).toMatchObject({ id: "b" });
    expect(await buscarSitioPorUrl("k".repeat(30), "https://nada.netlify.app", n.pedir)).toBeNull();
  });
  it("sube el zip y espera a que quede lista", async () => {
    let vueltas = 0;
    const n = netlifyFalso({
      "POST /sites/s1/deploys": () => Response.json({ id: "d1", state: "uploaded" }),
      "GET /deploys/d1": () => Response.json(++vueltas < 2 ? { id: "d1", state: "processing" } : { id: "d1", state: "ready", ssl_url: "https://x.netlify.app" }),
    });
    expect(await subirZip("k".repeat(30), "s1", new Uint8Array([1]), n.pedir, 1)).toBe("https://x.netlify.app");
  });
  it("avisa si el nombre nuevo ya está tomado", async () => {
    const n = netlifyFalso({ "PATCH /sites/s1": () => new Response("", { status: 422 }) });
    await expect(renombrarSitio("k".repeat(30), "s1", "xv-mariangel", n.pedir)).rejects.toThrow(/ya lo usa otra persona/);
  });
});

describe("publicar una invitación con un botón", () => {
  let dir: string;
  const antes = { data: process.env.GEEPER_DATA, llave: process.env.GEEPER_NETLIFY_TOKEN };
  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-netlify-"));
    process.env.GEEPER_DATA = dir;
    process.env.GEEPER_NETLIFY_TOKEN = "k".repeat(30);
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    for (const [k, v] of [["GEEPER_DATA", antes.data], ["GEEPER_NETLIFY_TOKEN", antes.llave]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("la primera vez crea el sitio, guarda la dirección para el QR y sube; después sólo actualiza", async () => {
    const { inv } = await guardarInvitacion(base, {});
    const n = netlifyFalso({
      "POST /sites/s9/deploys": () => Response.json({ id: "d", state: "ready", ssl_url: "https://xv-mariangel.netlify.app" }),
      "POST /sites": () => Response.json({ id: "s9", ssl_url: "https://xv-mariangel.netlify.app" }),
    });
    vi.stubGlobal("fetch", n.pedir);
    const r = await publicarInvitacionNetlify(inv.slug);
    expect(r).toMatchObject({ nueva: true, url: "https://xv-mariangel.netlify.app" });
    expect(await leerInvitacion(inv.slug)).toMatchObject({ urlPublica: "https://xv-mariangel.netlify.app", netlify: { sitio: "s9" } });
    expect(await fs.readFile(path.join(dir, "invitaciones", inv.slug, "publicar", "qr.svg"), "utf8")).toContain("<svg");

    const r2 = await publicarInvitacionNetlify(inv.slug);
    expect(r2.nueva).toBe(false);
    expect(n.llamadas.filter((l) => l === "POST /sites")).toHaveLength(1);
    expect(n.llamadas.filter((l) => l === "POST /sites/s9/deploys")).toHaveLength(2);
  });

  it("adopta la que ya se subió a mano; si no está en la cuenta, lo dice", async () => {
    const { inv } = await guardarInvitacion({ ...base, nombres: "Otra Persona" }, {});
    await ponerUrlPublica(inv.slug, "https://inspiring-malasada-39aaf3.netlify.app");
    vi.stubGlobal("fetch", netlifyFalso({ "GET /sites": () => Response.json([]) }).pedir);
    await expect(publicarInvitacionNetlify(inv.slug)).rejects.toThrow(/No encontré inspiring-malasada-39aaf3/);

    const n = netlifyFalso({
      "GET /sites": () => Response.json([{ id: "drop1", ssl_url: "https://inspiring-malasada-39aaf3.netlify.app" }]),
      "POST /sites/drop1/deploys": () => Response.json({ id: "d", state: "ready" }),
    });
    vi.stubGlobal("fetch", n.pedir);
    const r = await publicarInvitacionNetlify(inv.slug);
    expect(r).toMatchObject({ nueva: false, url: "https://inspiring-malasada-39aaf3.netlify.app" });
    expect((await leerInvitacion(inv.slug)).netlify?.sitio).toBe("drop1");
  });

  it("cambiar el nombre del enlace rehace la dirección y sigue en el mismo sitio", async () => {
    const { inv } = await guardarInvitacion({ ...base, nombres: "Tercera Prueba" }, {});
    const n = netlifyFalso({
      "POST /sites/s3/deploys": () => Response.json({ id: "d", state: "ready" }),
      "POST /sites": () => Response.json({ id: "s3", ssl_url: "https://xv-tercera.netlify.app" }),
      "PATCH /sites/s3": () => Response.json({ id: "s3", ssl_url: "https://xv-tercera-2030.netlify.app" }),
    });
    vi.stubGlobal("fetch", n.pedir);
    await publicarInvitacionNetlify(inv.slug);
    const r = await publicarInvitacionNetlify(inv.slug, { nombre: "xv-tercera-2030" });
    expect(r.url).toBe("https://xv-tercera-2030.netlify.app");
    expect(await leerInvitacion(inv.slug)).toMatchObject({ urlPublica: "https://xv-tercera-2030.netlify.app", netlify: { sitio: "s3" } });
  });
});
