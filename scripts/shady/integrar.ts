/**
 * Integrar «como otra sesión»: cuando `git merge` se niega porque otra sesión (VS Code, otro agente) tiene sin
 * guardar los mismos archivos, el merge se arma sin tocar la carpeta (`git merge-tree`), se mueve la rama, y cada
 * archivo se pone al día mezclando a tres bandas lo que la otra sesión tiene sin guardar con lo que trae la tarea.
 * El commit de la tarea lleva sólo lo suyo; lo de la otra sesión queda como estaba: sin guardar (o preparado).
 */
import { spawn } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const CERO = /^0+$/;

interface Salida { codigo: number; stdout: Buffer; stderr: string }

function git(cwd: string, args: string[], entrada?: Buffer | string): Promise<Salida> {
  return new Promise((resolve, reject) => {
    const p = spawn("git", args, { cwd, stdio: [entrada === undefined ? "ignore" : "pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    p.stdout!.on("data", (d: Buffer) => out.push(d));
    p.stderr!.on("data", (d: Buffer) => { err += d.toString(); });
    p.on("error", reject);
    p.on("close", (codigo) => resolve({ codigo: codigo ?? 1, stdout: Buffer.concat(out), stderr: err }));
    if (p.stdin) {
      p.stdin.on("error", () => { /* git ya terminó: su código de salida dice qué pasó */ });
      p.stdin.end(entrada);
    }
  });
}

async function gitOk(cwd: string, args: string[], entrada?: Buffer | string): Promise<Buffer> {
  const r = await git(cwd, args, entrada);
  if (r.codigo !== 0) throw new Error(`git ${args[0]}: ${r.stderr.trim().split("\n")[0] ?? r.codigo}`);
  return r.stdout;
}

const texto = (b: Buffer) => b.toString("utf8").trim();

interface Trozo { desde: number; hasta: number; lineas: string[] }

/** Qué líneas de `base` cambia `otro` (de «@@ -5,2 +5,3 @@»), con lo que pone en su lugar. */
async function trozos(raiz: string, base: string, otro: string): Promise<Trozo[]> {
  const nuevas = lineasDe(readFileSync(otro, "utf8"));
  const r = await git(raiz, ["diff", "--no-index", "--no-ext-diff", "--no-color", "-U0", "--", base, otro]);
  return [...r.stdout.toString("utf8").matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => {
    const [sv, cv, sn, cn] = [Number(m[1]), Number(m[2] ?? 1), Number(m[3]), Number(m[4] ?? 1)];
    // Con cero líneas, git da la línea anterior: ahí mismo empieza el hueco.
    const desde = cv ? sv - 1 : sv;
    return { desde, hasta: desde + cv, lineas: cn ? nuevas.slice(sn - 1, sn - 1 + cn) : [] };
  });
}

const lineasDe = (t: string) => t.match(/[^\n]*\n|[^\n]+$/g) ?? [];

/**
 * Junta cambios vecinos que no se pisan (uno reescribe un párrafo y el otro agrega una sección justo debajo): git
 * los da por choque aunque el orden es claro. null si tocan las mismas líneas o agregan los dos en el mismo punto.
 */
export function juntarVecinos(base: string, a: Trozo[], b: Trozo[]): string | null {
  if (base && !base.endsWith("\n")) return null;
  const pisan = (x: Trozo, y: Trozo) => (x.desde === y.desde && x.hasta === y.hasta) || (x.desde < y.hasta && y.desde < x.hasta);
  if (a.some((x) => b.some((y) => pisan(x, y)))) return null;
  const todos = [...a, ...b].sort((x, y) => x.desde - y.desde || x.hasta - y.hasta);
  if (todos.some((t) => t.lineas.some((l) => !l.endsWith("\n")))) return null;
  const lineas = lineasDe(base);
  let puesto = 0;
  let salida = "";
  for (const t of todos) {
    salida += lineas.slice(puesto, t.desde).join("") + t.lineas.join("");
    puesto = t.hasta;
  }
  return salida + lineas.slice(puesto).join("");
}

/** Mezcla a tres bandas tres contenidos; null si chocan línea a línea. En documentos (.md) acepta cambios vecinos. */
async function mezclar3(raiz: string, ruta: string, mio: Buffer, base: Buffer, suyo: Buffer): Promise<Buffer | null> {
  const dir = mkdtempSync(path.join(os.tmpdir(), "shady-mezcla-"));
  try {
    const [a, b, c] = ["mio", "base", "suyo"].map((n) => path.join(dir, n)) as [string, string, string];
    writeFileSync(a, mio); writeFileSync(b, base); writeFileSync(c, suyo);
    const r = await git(raiz, ["merge-file", "-p", a, b, c]);
    if (r.codigo === 0) return r.stdout;
    // En código, dos cambios pegados sí pueden contradecirse: ahí decide la persona.
    if (!ruta.endsWith(".md")) return null;
    const junto = juntarVecinos(base.toString("utf8"), await trozos(raiz, b, a), await trozos(raiz, b, c));
    return junto === null ? null : Buffer.from(junto);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export type ResultadoEncima =
  | { ok: true; mezclados: string[]; commit: string }
  | { ok: false; motivo: "conflicto" | "choque" | "movido"; archivos: string[] };

interface Cambio { ruta: string; viejo: string; nuevo: string; modo: string }

/**
 * Integra `rama` en la rama actual de `raiz` aunque haya cambios sin guardar encima. No toca nada si algo choca:
 * - «conflicto»: la rama choca con lo ya guardado (lo resuelve la tarea, como un merge normal);
 * - «choque»: lo que otra sesión tiene sin guardar choca línea a línea con la tarea;
 * - «movido»: la rama actual cambió mientras se calculaba (se vuelve a intentar).
 */
export async function integrarEncima(raiz: string, rama: string, mensaje: string): Promise<ResultadoEncima> {
  const viejo = texto(await gitOk(raiz, ["rev-parse", "HEAD"]));
  const mt = await git(raiz, ["merge-tree", "--write-tree", "--name-only", "--no-messages", viejo, rama]);
  if (mt.codigo !== 0) {
    const lineas = texto(mt.stdout).split("\n");
    return { ok: false, motivo: "conflicto", archivos: lineas.slice(1).filter(Boolean) };
  }
  const arbol = texto(mt.stdout).split("\n")[0]!;
  const commit = texto(await gitOk(raiz, ["commit-tree", arbol, "-p", viejo, "-p", rama, "-m", mensaje]));

  // Qué cambia entre HEAD y el merge: «:modoViejo modoNuevo shaViejo shaNuevo estado\0ruta\0».
  const crudo = (await gitOk(raiz, ["diff", "--raw", "--no-renames", "-z", "--no-abbrev", viejo, commit])).toString("utf8").split("\0");
  const cambios: Cambio[] = [];
  for (let i = 0; i + 1 < crudo.length; i += 2) {
    const [, modo, sv, sn] = crudo[i]!.slice(1).split(" ") as [string, string, string, string];
    cambios.push({ ruta: crudo[i + 1]!, viejo: sv, nuevo: sn, modo });
  }
  if (!cambios.length) return { ok: true, mezclados: [], commit };

  // Lo que hay ahora en el índice (lo preparado por otra sesión) para esas rutas.
  const indice = new Map<string, { modo: string; sha: string; etapa: string }>();
  const ls = (await gitOk(raiz, ["ls-files", "-s", "-z", "--", ...cambios.map((c) => `:(literal)${c.ruta}`)])).toString("utf8");
  for (const linea of ls.split("\0").filter(Boolean)) {
    const [meta, ruta] = linea.split("\t") as [string, string];
    const [modo, sha, etapa] = meta.split(" ") as [string, string, string];
    indice.set(ruta, { modo, sha, etapa });
  }

  const blob = async (sha: string) => (CERO.test(sha) ? Buffer.alloc(0) : gitOk(raiz, ["cat-file", "blob", sha]));
  const escribirIndice: string[] = [];
  const escribirCarpeta: { ruta: string; contenido: Buffer | null; modo: string }[] = [];
  const choques: string[] = [];
  const mezclados = new Set<string>();

  async function prepararIndice(c: Cambio, borrar: boolean) {
    const ix = indice.get(c.ruta);
    if (ix && ix.etapa !== "0") return false;
    const shaIx = ix?.sha ?? "0".repeat(40);
    if (shaIx === c.viejo || (!ix && CERO.test(c.viejo))) {
      escribirIndice.push(borrar ? `0 ${"0".repeat(40)}\t${c.ruta}` : `${c.modo} ${c.nuevo}\t${c.ruta}`);
    } else if (shaIx !== c.nuevo) {
      if (borrar || !ix || CERO.test(c.viejo)) return false;
      const junto = await mezclar3(raiz, c.ruta, await blob(shaIx), await blob(c.viejo), await blob(c.nuevo));
      if (!junto) return false;
      const sha = texto(await gitOk(raiz, ["hash-object", "-w", "--stdin"], junto));
      escribirIndice.push(`${ix.modo} ${sha}\t${c.ruta}`);
      mezclados.add(c.ruta);
    }
    return true;
  }

  for (const c of cambios) {
    const abs = path.join(raiz, c.ruta);
    const borrar = CERO.test(c.nuevo);
    if (!await prepararIndice(c, borrar)) {
      choques.push(c.ruta);
      continue;
    }
    // Carpeta.
    let enCarpeta: string;
    try {
      if (lstatSync(abs).isSymbolicLink()) { choques.push(c.ruta); continue; }
      enCarpeta = texto(await gitOk(raiz, ["hash-object", "--", c.ruta]));
    } catch (e) {
      if (e instanceof Error && "code" in e && e.code === "ENOENT") enCarpeta = "0".repeat(40);
      else throw e;
    }
    if (enCarpeta === c.nuevo) continue;
    if (enCarpeta === c.viejo) { escribirCarpeta.push({ ruta: c.ruta, contenido: borrar ? null : await blob(c.nuevo), modo: c.modo }); continue; }
    if (borrar || CERO.test(enCarpeta) || CERO.test(c.viejo)) { choques.push(c.ruta); continue; }
    const junto = await mezclar3(raiz, c.ruta, readFileSync(abs), await blob(c.viejo), await blob(c.nuevo));
    if (!junto) { choques.push(c.ruta); continue; }
    escribirCarpeta.push({ ruta: c.ruta, contenido: junto, modo: c.modo });
    mezclados.add(c.ruta);
  }
  if (choques.length) return { ok: false, motivo: "choque", archivos: choques };

  function aplicarCarpeta() {
    for (const w of escribirCarpeta) {
      const abs = path.join(raiz, w.ruta);
      if (w.contenido === null) { if (existsSync(abs)) unlinkSync(abs); continue; }
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, w.contenido);
      chmodSync(abs, w.modo === "100755" ? 0o755 : 0o644);
    }
  }

  // Todo calculado sin tocar nada: se mueve la rama (falla si alguien hizo un commit mientras tanto) y se escribe.
  const mover = await git(raiz, ["update-ref", "-m", `shady: ${mensaje.split("\n")[0]}`, "HEAD", commit, viejo]);
  if (mover.codigo !== 0) return { ok: false, motivo: "movido", archivos: [] };
  if (escribirIndice.length) await gitOk(raiz, ["update-index", "--index-info"], `${escribirIndice.join("\n")}\n`);
  aplicarCarpeta();
  // El índice quedó con datos de archivo viejos: refrescarlo evita que git crea que todo cambió.
  await git(raiz, ["update-index", "-q", "--refresh"]);
  return { ok: true, mezclados: [...mezclados], commit };
}
