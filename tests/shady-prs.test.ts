import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { flujoPr } from "../scripts/shady/prs";
import * as proceso from "../src/lib/proceso";
import { evaluarPruebas, notaDeRepo, planSinCambios, repoDe, type LotePrs, type PrTarea } from "../src/servicios/shady/prs";

it("las reglas van con el repo de GitHub, no con el nombre, y las tareas de antes conservan el suyo", () => {
  const ci = [{ name: "ci", status: "COMPLETED", conclusion: "SUCCESS" }];
  expect(evaluarPruebas("ana/farol", "master", ci)).toEqual({ fallos: [], esperando: [], hay: true });
  expect(notaDeRepo({ producto: "farol", repo: "ana/farol", base: "master" })).toBeUndefined();
  expect(notaDeRepo({ producto: "farol", base: "master" })).toBe("farol");
  expect(repoDe({ producto: "delfin" })).toBe("dimerso-global/delfin");
  expect(() => repoDe({ producto: "mi-tienda" })).toThrow("repo de GitHub");
});

describe("las pruebas de GitHub", () => {
  const OBLIGATORIAS = ["production-migration/applied", "Lint, typecheck (src + tests), unit, contract, integration, security", "E2E smoke (Chromium)", "Schema matches migration history"];
  const lista = (conclusion: string) => OBLIGATORIAS.map((n, i) => i ? { name: n, status: "COMPLETED", conclusion } : { context: n, state: conclusion });

  it("en Farol, una obligatoria saltada o ausente no cuenta como aprobada", () => {
    expect(evaluarPruebas("dimerso-global/farol", "master", lista("SKIPPED")).esperando).toEqual(OBLIGATORIAS);
    expect(evaluarPruebas("dimerso-global/farol", "master", []).esperando).toEqual(OBLIGATORIAS);
    expect(evaluarPruebas("dimerso-global/farol", "master", [...lista("SUCCESS"), { name: "Snyk", status: "COMPLETED", conclusion: "FAILURE" }])).toEqual({ fallos: [], esperando: [], hay: true });
  });
  it("una migración sin aplicar se espera; otra obligatoria en rojo es un fallo", () => {
    const r = evaluarPruebas("dimerso-global/farol", "master", lista("FAILURE"));
    expect(r.esperando).toEqual([OBLIGATORIAS[0]]);
    expect(r.fallos.map((f) => f.nombre)).toEqual(OBLIGATORIAS.slice(1));
  });
  it("en los demás cuentan todas, vale la última corrida y las saltadas no son pruebas", () => {
    const c = (conclusion: string | null, startedAt: string, status = "COMPLETED") => ({ name: "ci", status, conclusion, startedAt });
    expect(evaluarPruebas("dimerso-global/booka", "main", [c("SUCCESS", "2"), c("FAILURE", "1")])).toEqual({ fallos: [], esperando: [], hay: true });
    expect(evaluarPruebas("dimerso-global/booka", "main", [c(null, "3", "IN_PROGRESS"), c("SUCCESS", "2")]).esperando).toEqual(["ci"]);
    expect(evaluarPruebas("dimerso-global/booka", "main", [c("CANCELLED", "1")]).fallos).toHaveLength(1);
    expect(evaluarPruebas("dimerso-global/delfin", "main", [c("SKIPPED", "1")]).hay).toBe(false);
  });
  it("reconoce el plan que no pide cambios", () => {
    expect(planSinCambios("**LISTO PARA INTEGRAR**\n…")).toBe(true);
    expect(planSinCambios("FALTA TERMINARLO\nNo está LISTO PARA INTEGRAR")).toBe(false);
  });
});

it("al comprobar el cierre sólo guarda si la tarea sigue viva y las ramas coinciden", async () => {
  const pr: PrTarea = { producto: "delfin", numero: 11, titulo: "Mejora", cabeza: "mejora", base: "main", sha: "abc", fase: "revisar", cerradoEnGithub: true };
  const tarea = { id: "11", rama: "local", worktree: ".", estado: "lista", pr };
  const guardar = vi.fn();
  const prs = flujoPr({ viva: vi.fn().mockReturnValueOnce(false).mockReturnValue(true), guardar, raiz: vi.fn(), confirmar: vi.fn(), alDia: vi.fn() });
  const remoto = { title: "Mejora", body: "", state: "OPEN", isDraft: false, isCrossRepository: false, headRefName: "mejora", headRefOid: "abc", baseRefName: "otra", mergeable: "MERGEABLE", statusCheckRollup: [] };
  const gh = vi.spyOn(proceso, "correr").mockImplementation(async () => ({ codigo: 0, stdout: JSON.stringify(remoto), stderr: "" }));
  try {
    expect(await prs.comprobarCierre(tarea)).toBe("La tarea cambió. Vuelve a abrirla.");
    expect(await prs.comprobarCierre(tarea)).toBe("El PR sigue cerrado o cambiaron sus ramas.");
    expect(guardar).not.toHaveBeenCalled();
    expect(pr.cerradoEnGithub).toBe(true);
    remoto.baseRefName = "main";
    expect(await prs.comprobarCierre(tarea)).toBeNull();
    expect(pr.arreglable).toBe(true);
    expect(pr.cerradoEnGithub).toBeUndefined();
    expect(guardar).toHaveBeenCalledWith(tarea);
  } finally {
    gh.mockRestore();
  }
});

/** El servicio de verdad, con un GitHub y un Claude de mentira y un HOME aparte. */
describe("un PR de punta a punta", () => {
  const TOKEN = "t".repeat(64);
  let casa = "", remoto = "", puerto = 0;
  let hijo: ChildProcess;
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, HOME: casa, GIT_SSH_COMMAND: path.join(casa, "bin", "ssh-falso") } }).trim();
  const ponerPr = (datos: object) => writeFileSync(path.join(casa, "pr.json"), JSON.stringify({ title: "Mejora", body: "Detalle", state: "OPEN", isDraft: true, isCrossRepository: false, headRefName: "mejora", baseRefName: "main", mergeable: "MERGEABLE", statusCheckRollup: [], ...datos }));
  const registro = () => existsSync(path.join(casa, "gh.log")) ? readFileSync(path.join(casa, "gh.log"), "utf8") : "";

  async function llamar(metodo: string, ruta: string, cuerpo?: unknown) {
    const r = await fetch(`http://127.0.0.1:${puerto}${ruta}`, { method: metodo, headers: { "content-type": "application/json", "x-shady-token": TOKEN }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    return { estado: r.status, cuerpo: await r.json() as { id: string; estado: string; error?: string; worktree: string; pr: PrTarea; nuevos: { texto: string }[] } };
  }
  const esperar = (id: string, listo: (t: { estado: string; pr: PrTarea }) => boolean) => vi.waitFor(async () => {
    const { cuerpo } = await llamar("GET", `/tareas/${id}`);
    if (!listo(cuerpo)) throw new Error(JSON.stringify(cuerpo));
    return cuerpo;
  }, { timeout: 15_000, interval: 100 });

  beforeAll(async () => {
    casa = mkdtempSync(path.join(os.tmpdir(), "shady-prs-"));
    const bin = path.join(casa, "bin");
    mkdirSync(bin);
    remoto = path.join(casa, "remotos", "dimerso-global", "delfin.git");
    mkdirSync(remoto, { recursive: true });
    const guion = (n: string, texto: string) => writeFileSync(path.join(bin, n), texto, { mode: 0o755 });
    guion("ssh-falso", `#!/bin/sh\nfor ultimo; do :; done\ncd "${casa}/remotos" && eval "$ultimo"\n`);
    guion("gh", `#!/usr/bin/env node
const fs=require("fs"),{execFileSync}=require("child_process"),a=process.argv.slice(2),f="${casa}/pr.json";
if(a[0]==="config"){console.log("alguien");process.exit()}
fs.appendFileSync("${casa}/gh.log",a.join(" ")+"\\n");
const pr=JSON.parse(fs.readFileSync(f));
if(a[1]==="view"&&a[0]==="pr")console.log(JSON.stringify({headRefOid:execFileSync("git",["rev-parse",pr.headRefName],{cwd:"${casa}/remotos/"+a[a.indexOf("-R")+1]+".git",encoding:"utf8"}).trim(),...pr}));
if(a[1]==="close")fs.writeFileSync(f,JSON.stringify({...pr,state:"CLOSED"}));
if(a[1]==="ready")fs.writeFileSync(f,JSON.stringify({...pr,isDraft:false}));
`);
    guion("claude", `#!/bin/sh
case "$2" in
  *"«Vieja»"*) r="NO CONVIENE INTEGRAR";;
  *"Revisa el PR"*|*"Ajusta el plan"*) r="FALTA TERMINARLO";;
  *"aprobó el plan"*integracion/x*) echo hecho > nuevo.txt; r="Listo <descripcion-pr>Dice la verdad</descripcion-pr>";;
  *"aprobó el plan"*) grep -c "<<<<<<<" a.txt > "$HOME/choque"; printf "main\\nmejora\\n" > a.txt; echo hecho > nuevo.txt; r="Listo el archivo";;
  *"Fallaron pruebas"*) echo arreglado > nuevo.txt; r="Arreglado";;
esac
echo "{\\"type\\":\\"result\\",\\"subtype\\":\\"success\\",\\"result\\":\\"$r\\"}"
`);
    writeFileSync(path.join(casa, ".gitconfig"), "[user]\n name = Prueba\n email = prueba@ejemplo.test\n[init]\n defaultBranch = main\n");
    git(remoto, "init", "-q", "--bare");
    const repo = path.join(casa, "dev", "dimerso", "products", "delfin");
    mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    git(repo, "remote", "add", "origin", "git@github.com:dimerso-global/delfin.git");
    const guardar = (texto: string) => { writeFileSync(path.join(repo, "a.txt"), texto); git(repo, "add", "."); git(repo, "commit", "-qm", "x"); };
    guardar("base\n");
    git(repo, "checkout", "-qb", "mejora"); guardar("mejora\n");
    git(repo, "checkout", "-q", "main"); guardar("main\n");
    git(repo, "push", "-q", "origin", "main", "mejora");
    ponerPr({});
    const config = path.join(casa, ".config", "geeper");
    mkdirSync(config, { recursive: true });
    writeFileSync(path.join(config, "shady.token"), TOKEN, { mode: 0o600 });
    puerto = await new Promise<number>((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = (s.address() as net.AddressInfo).port; s.close(() => ok(p)); }); });
    hijo = spawn(process.execPath, ["--import", "tsx", "scripts/shady/servidor.ts"], {
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: casa, GIT_SSH_COMMAND: path.join(bin, "ssh-falso"), GEEPER_CLAUDE: path.join(bin, "claude"), GEEPER_CONFIG: config, SHADY_PUERTO: String(puerto), SHADY_PR_GRACIA: "150", GEEPER_ESCRITORIO: "1" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    await new Promise<void>((ok, mal) => {
      hijo.stdout!.on("data", (b: Buffer) => { if (b.toString().includes("escuchando")) ok(); });
      hijo.on("exit", (c) => mal(new Error(`salió con ${c}`)));
    });
  }, 60_000);
  afterAll(async () => { if (hijo?.exitCode === null) { const fin = new Promise((ok) => hijo.once("exit", ok)); hijo.kill("SIGTERM"); await fin; } if (casa) rmSync(casa, { recursive: true, force: true }); });

  it("planea sin subir, implementa resolviendo el choque, se frena si fallan las pruebas y sólo integra lo revisado", async () => {
    const inicial = git(remoto, "rev-parse", "mejora");
    const { estado, cuerpo: { id } } = await llamar("POST", "/prs", { producto: "delfin", numero: 7 });
    expect(estado).toBe(202);
    expect((await llamar("POST", "/prs", { producto: "delfin", numero: 7 })).cuerpo.id).toBe(id);
    const planeada = await esperar(id, (t) => t.estado === "lista");
    expect(planeada.pr).toMatchObject({ fase: "plan", plan: "FALTA TERMINARLO", cabeza: "mejora", base: "main" });
    expect(git(remoto, "rev-parse", "mejora")).toBe(inicial);
    // Sin aprobar no se integra, y tampoco se puede integrar en la carpeta local.
    expect((await llamar("POST", `/prs/${id}/integrar`, {})).estado).toBe(409);
    expect((await llamar("POST", `/tareas/${id}/integrar`, {})).estado).toBe(409);

    ponerPr({ state: "CLOSED" });
    expect((await llamar("POST", `/prs/${id}/aprobar`, {})).estado).toBe(409);
    expect(git(remoto, "rev-parse", "mejora")).toBe(inicial);
    expect((await llamar("POST", `/prs/${id}/comprobar`, {})).estado).toBe(409);
    ponerPr({});
    expect((await llamar("POST", `/prs/${id}/comprobar`, {})).estado).toBe(200);
    expect((await llamar("POST", `/prs/${id}/aprobar`, {})).estado).toBe(202);
    const hecha = await esperar(id, (t) => t.pr.fase === "revisar");
    expect(hecha.pr).toMatchObject({ resumen: "Listo el archivo", sha: git(remoto, "rev-parse", "mejora") });
    expect(hecha.pr.problema).toBeUndefined();
    expect(readFileSync(path.join(casa, "choque"), "utf8").trim()).toBe("1");
    expect(git(remoto, "show", "mejora:a.txt")).toBe("main\nmejora");
    expect(git(remoto, "merge-base", "--is-ancestor", "main", "mejora")).toBe("");
    expect(registro()).not.toMatch(/pr (ready|merge)/);

    ponerPr({ statusCheckRollup: [{ name: "ci", status: "COMPLETED", conclusion: "FAILURE" }] });
    await llamar("POST", `/prs/${id}/integrar`, {});
    const roja = await esperar(id, (t) => t.pr.fase === "revisar" && !!t.pr.problema);
    expect(roja.pr).toMatchObject({ arreglable: true, problema: "Fallaron pruebas en GitHub: ci." });
    expect(registro()).toContain("pr ready 7");
    await llamar("POST", `/prs/${id}/arreglar`, {});
    await esperar(id, (t) => t.pr.fase === "revisar" && t.pr.resumen === "Arreglado");
    expect(git(remoto, "show", "mejora:nuevo.txt")).toBe("arreglado");

    // Entra un commit que nadie revisó aquí: no se integra.
    ponerPr({ isDraft: false, headRefOid: "f".repeat(40) });
    await llamar("POST", `/prs/${id}/integrar`, {});
    expect((await esperar(id, (t) => !!t.pr.problema)).pr.problema).toContain("cambió en GitHub");

    ponerPr({ isDraft: false });
    await llamar("POST", `/prs/${id}/integrar`, {});
    expect((await esperar(id, (t) => !!t.pr.problema)).pr.sinPruebas).toBe(true);
    expect(registro()).not.toContain("pr merge");
    await llamar("POST", `/prs/${id}/integrar`, { sinPruebas: true });
    await esperar(id, (t) => t.pr.fase === "integrado");
    expect(registro()).toContain(`pr merge 7 -R dimerso-global/delfin --merge --match-head-commit ${git(remoto, "rev-parse", "mejora")}`);
    const repo = path.join(casa, "dev", "dimerso", "products", "delfin");
    await vi.waitFor(() => expect(git(repo, "worktree", "list").split("\n")).toHaveLength(1));
    await vi.waitFor(() => expect(git(repo, "for-each-ref", "refs/shady", "refs/heads/shady")).toBe(""));
    expect(git(repo, "status", "--porcelain", "-b")).toBe("## main");
  }, 60_000);

  it.each(["comprobar", "arreglar"])("reconoce un PR integrado externamente al %s", async (accion) => {
    const pedir = async (ruta: string, cuerpo: object = {}) => {
      const r = await llamar("POST", `/prs/${ruta}`, cuerpo);
      return [r.estado, r.cuerpo.error];
    };
    const espera = [409, "Espera a que termine este paso."];
    ponerPr({});
    expect(await pedir("no-hay/aprobar")).toEqual([404, "No existe esa tarea."]);
    expect((await llamar("GET", "/prs/no-hay")).estado).toBe(404);
    const { cuerpo: { id } } = await llamar("POST", "/prs", { producto: "delfin", numero: 11 });
    await esperar(id, (t) => t.estado === "lista");
    expect(await pedir(`${id}/pedir`)).toEqual([400, "Escribe qué quieres ajustar."]);
    expect((await pedir(`${id}/otra-cosa`))[0]).toBe(404);
    expect(await pedir(`${id}/integrar`)).toEqual([409, "Todavía no está listo para integrar."]);
    expect(await pedir(`${id}/comprobar`)).toEqual([200, undefined]);

    // Un ajuste del plan vuelve a planear, sin pasar a los cambios.
    const ajuste = await llamar("POST", `/prs/${id}/pedir`, { texto: "Más corto" });
    expect([ajuste.estado, ajuste.cuerpo.estado, ajuste.cuerpo.pr.fase]).toEqual([202, "trabajando", "plan"]);
    expect((await esperar(id, (t) => t.estado === "lista")).nuevos.map((e) => e.texto)).toContainEqual(expect.stringContaining("Más corto"));

    const cerrado = [409, "El PR ya no está abierto. Revisa su estado en GitHub."];
    ponerPr({ state: "CLOSED" });
    expect(await pedir(`${id}/aprobar`)).toEqual(cerrado);
    expect((await llamar("GET", `/tareas/${id}`)).cuerpo).toMatchObject({ estado: "lista", pr: { fase: "plan", cerradoEnGithub: true, arreglable: false } });
    ponerPr({ baseRefName: "otra" });
    expect(await pedir(`${id}/comprobar`)).toEqual([409, "El PR sigue cerrado o cambiaron sus ramas."]);
    ponerPr({});
    const abierto = (await llamar("POST", `/prs/${id}/comprobar`, {})).cuerpo;
    expect(abierto.pr.cerradoEnGithub).toBeUndefined();
    expect(abierto.pr.problema).toBeUndefined();

    expect((await pedir(`${id}/aprobar`))[0]).toBe(202);
    await esperar(id, (t) => t.pr.fase === "revisar");
    expect(await pedir(`${id}/aprobar`)).toEqual([409, "Todavía no hay un plan para aprobar."]);
    ponerPr({ state: "CLOSED" });
    expect(await pedir(`${id}/arreglar`)).toEqual(cerrado);
    ponerPr({});
    expect((await llamar("POST", `/prs/${id}/comprobar`, {})).cuerpo.pr).toMatchObject({ fase: "revisar", problema: "El PR se volvió a abrir. Revisa los cambios antes de integrar.", arreglable: true });
    if (accion === "comprobar") {
      ponerPr({ state: "CLOSED" });
      await pedir(`${id}/arreglar`);
    }
    ponerPr({ state: "MERGED" });
    const integrado = (await llamar("POST", `/prs/${id}/${accion}`, {})).cuerpo;
    expect(integrado).toMatchObject({ estado: "integrada", pr: { fase: "integrado" } });
    expect(integrado.pr.problema).toBeUndefined();
    expect(await pedir(`${id}/comprobar`)).toEqual(espera);
  }, 60_000);

  it("con un botón se termina todo sin integrar y con otro se integra lo que quedó listo", async () => {
    const repo = path.join(casa, "dev", "dimerso", "products", "delfin");
    git(remoto, "update-ref", "refs/heads/mejora", git(repo, "rev-parse", "mejora"));
    writeFileSync(path.join(casa, "gh.log"), "");
    ponerPr({});
    const lote = () => vi.waitFor(async () => {
      const { lote: l } = (await llamar("GET", "/prs/lote")).cuerpo as unknown as { lote: LotePrs };
      if (l.estado === "trabajando") throw new Error(JSON.stringify(l));
      return l;
    }, { timeout: 25_000, interval: 100 });
    const prs = [{ producto: "delfin", numero: 7 }];
    expect((await llamar("POST", "/prs/lote", { prs, modo: "terminar" })).estado).toBe(202);
    // Pedirlo otra vez no lo repite, y lo que está en la fila se puede quitar.
    await llamar("POST", "/prs/lote", { prs: [...prs, { producto: "delfin", numero: 8 }], modo: "terminar" });
    const { cuerpo } = await llamar("POST", "/prs/lote/quitar", { producto: "delfin", numero: 8 });
    expect(cuerpo).toMatchObject({ lote: { estado: "trabajando", actuales: [{ numero: 7 }], pendientes: [] } });
    expect((await llamar("GET", "/estado")).cuerpo).toMatchObject({ trabajando: true });
    expect(await lote()).toMatchObject({ estado: "terminado", resultados: [{ numero: 7, como: "listo" }] });
    expect(git(remoto, "show", "mejora:nuevo.txt")).toBe("hecho");
    expect(registro()).not.toMatch(/pr (ready|merge)/);

    expect((await llamar("POST", "/prs/lote", { prs, modo: "integrar" })).estado).toBe(202);
    expect(await lote()).toMatchObject({ estado: "terminado", resultados: [{ numero: 7, como: "integrado" }] });
    expect(registro()).toContain("pr merge 7");

    // El que no conviene se cierra en GitHub y se deja de seguir, sin integrar ni subir nada.
    writeFileSync(path.join(casa, "gh.log"), "");
    ponerPr({ title: "Vieja" });
    const otro = [{ producto: "delfin", numero: 9 }];
    await llamar("POST", "/prs/lote", { prs: otro, modo: "terminar" });
    expect((await lote()).resultados).toMatchObject([{ numero: 9, como: "noConviene" }]);
    expect(registro()).not.toContain("pr close");
    await llamar("POST", "/prs/lote", { prs: otro, modo: "cerrar" });
    expect((await lote()).resultados).toMatchObject([{ numero: 9, como: "cerrado" }]);
    expect(registro()).toContain("pr close 9 -R dimerso-global/delfin");
    expect(registro()).not.toContain("pr merge");

    // Ya cerrado en GitHub: se dice y no cuenta como fallo.
    ponerPr({ state: "MERGED" });
    await llamar("POST", "/prs/lote", { prs, modo: "terminar" });
    expect((await lote()).resultados).toEqual([{ producto: "delfin", numero: 7, como: "fallo", nota: "Ese PR ya está cerrado." }]);
  }, 60_000);

  it("en la rama de versiones de Geeper no sube nada hasta «Integrar», y entonces lo trae a la carpeta", async () => {
    const rama = "integracion/x";
    const nube = path.join(casa, "remotos", "saihdez", "geeper.git");
    const repo = path.join(casa, "dev", "dimerso", "products", "geeper");
    for (const d of [nube, repo]) mkdirSync(d, { recursive: true });
    git(nube, "init", "-q", "--bare");
    git(repo, "init", "-q");
    git(repo, "remote", "add", "origin", "git@github.com:saihdez/geeper.git");
    writeFileSync(path.join(casa, ".config", "geeper", "shady.json"), JSON.stringify({ repos: { geeper: repo } }));
    const guardar = (archivo: string) => { writeFileSync(path.join(repo, archivo), "x\n"); git(repo, "add", "."); git(repo, "commit", "-qm", archivo); };
    guardar("a.txt");
    git(repo, "push", "-q", "origin", "main");
    git(repo, "checkout", "-qb", rama); guardar("b.txt");
    git(repo, "push", "-q", "origin", rama);
    // Guardado en la PC y sin subir; y el candado que pide autorización para publicar.
    guardar("local.txt");
    writeFileSync(path.join(repo, ".git", "hooks", "pre-push"), '#!/bin/sh\n[ "$GEEPER_RELEASE" = "1" ]\n', { mode: 0o755 });
    writeFileSync(path.join(casa, "gh.log"), "");
    const antes = git(nube, "rev-parse", rama);
    ponerPr({ headRefName: rama, isDraft: false, statusCheckRollup: [{ name: "ci", status: "COMPLETED", conclusion: "SUCCESS" }] });

    const { cuerpo: { id } } = await llamar("POST", "/prs", { producto: "geeper", numero: 5 });
    await esperar(id, (t) => t.estado === "lista");
    // El agente de mentira reconoce este caso por la rama, que va en el texto.
    await llamar("POST", `/prs/${id}/aprobar`, { texto: rama });
    const hecha = await esperar(id, (t) => t.pr.fase === "revisar");
    expect(hecha.pr).toMatchObject({ porSubir: true, resumen: "Listo" });
    expect(hecha.pr.problema).toBeUndefined();
    expect(git(nube, "rev-parse", rama)).toBe(antes);
    await vi.waitFor(() => expect(registro()).toContain("pr edit 5 -R saihdez/geeper --body Dice la verdad"));

    await llamar("POST", `/prs/${id}/integrar`, {});
    await esperar(id, (t) => t.pr.fase === "integrado");
    expect(git(nube, "rev-parse", rama)).toBe(hecha.pr.sha);
    expect(git(nube, "ls-tree", "--name-only", rama).split("\n")).toEqual(["a.txt", "b.txt", "local.txt", "nuevo.txt"]);
    expect(registro()).toContain(`--match-head-commit ${hecha.pr.sha}`);
    await vi.waitFor(() => expect(existsSync(path.join(repo, "nuevo.txt"))).toBe(true));
    expect(git(repo, "status", "--porcelain")).toBe("");
  }, 60_000);
});
