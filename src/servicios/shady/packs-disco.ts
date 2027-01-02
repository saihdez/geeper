import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { escribirPrivado, leerPrivado, noExiste } from "../redes/archivo-privado";
import { dirConfig } from "../redes/config";
import { categoriaDe, resumenDe } from "./catalogo";
import { leerEncabezado, leerSkill, leerSkills, TOPE_SKILL } from "./complementos";
import referencia from "./packs-guias.json";
import type { EstadoPacks, SkillPack } from "./packs";

const guias = new Map(Object.entries(referencia.skills));
const base = new Map<string, SkillPack>();
for (const nombre of [...guias.keys(), ...referencia.locales]) {
  const guia = guias.get(nombre);
  const meta = guia && leerEncabezado(guia.contenido);
  base.set(nombre, {
    nombre, categoria: categoriaDe(nombre), resumen: resumenDe(nombre), de: [],
    manual: meta?.manual ?? true, descripcion: meta?.descripcion ?? "",
    origen: guia?.origen ?? null, elegida: false,
  });
}

// Solo identificadores. No se exportan servidores, argumentos, variables ni credenciales.
function conectores(casa: string) {
  const fuentes = new Map<string, string[]>();
  for (const nombre of ["blender", "freellmapi", "freellmapi-archivos", "local", "nemotron", "rea", "sculta"]) fuentes.set(nombre, []);
  function agregar(nombre: string, de: string) {
    if (/^[\w.-]{1,100}$/.test(nombre)) fuentes.set(nombre, [...new Set([...(fuentes.get(nombre) ?? []), de])]);
  }
  try {
    const config = JSON.parse(fs.readFileSync(path.join(casa, ".claude.json"), "utf8"));
    for (const nombre of Object.keys(config?.mcpServers ?? {})) agregar(nombre, "Claude Code");
  } catch { /* Sin configuración legible de Claude. */ }
  try {
    const toml = fs.readFileSync(path.join(casa, ".codex", "config.toml"), "utf8");
    for (const m of toml.matchAll(/^\s*\[mcp_servers\.(["']?)([\w.-]+)\1\]/gm)) agregar(m[2]!, "Codex");
  } catch { /* Sin configuración legible de Codex. */ }
  return Array.from(fuentes, ([nombre, de]) => ({ nombre, de }));
}

const lista = z.array(z.string().regex(/^[a-z0-9][\w:-]{0,80}$/i));
const Cambio = z.strictObject({ accion: z.enum(["instalar", "quitar"]), ids: lista.min(1) });
const archivo = () => path.join(dirConfig(), "shady", "packs-pc.json");

const Perfil = z.strictObject({ locales: lista, instaladas: lista });

function perfil() {
  try {
    const datos = Perfil.parse(JSON.parse(leerPrivado(archivo()).toString("utf8")));
    return { locales: new Set(datos.locales), instaladas: new Set(datos.instaladas) };
  } catch (e) {
    if (noExiste(e)) return { locales: new Set<string>(), instaladas: new Set<string>() };
    throw new Error("No pude leer tus packs. Tu selección sigue guardada.");
  }
}

function inventario(casa: string) {
  const todas = new Map(base);
  for (const skill of leerSkills(casa)) {
    // La copia local tiene preferencia. Destacarla no instala una segunda copia.
    todas.set(skill.nombre, { ...skill, origen: null, elegida: false });
  }
  return todas;
}

function presentar(casa: string, todas: Map<string, SkillPack>, ids: ReturnType<typeof perfil>): EstadoPacks {
  const skills = Array.from(todas.values(), (s) => ({
    ...s, descripcion: s.descripcion.slice(0, 250),
    elegida: s.de.length ? ids.locales.has(s.nombre) || ids.instaladas.has(s.nombre) : !!s.origen && ids.instaladas.has(s.nombre),
  })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return { skills, conectores: conectores(casa) };
}

export function estadoPacks(casa = os.homedir()) {
  return presentar(casa, inventario(casa), perfil());
}

export function cambiarPacks(pedido: unknown, casa = os.homedir()) {
  const todas = inventario(casa);
  const { ids, accion } = Cambio.refine(({ ids }) => ids.every((id) => {
    const s = todas.get(id);
    return s && (s.de.length || s.origen);
  })).parse(pedido);
  const activos = perfil();
  for (const id of ids) {
    activos.locales.delete(id);
    activos.instaladas.delete(id);
    if (accion === "instalar") {
      const destino = todas.get(id)?.de.length ? activos.locales : activos.instaladas;
      destino.add(id);
    }
  }
  escribirPrivado(archivo(), JSON.stringify({ locales: [...activos.locales], instaladas: [...activos.instaladas] }));
  return presentar(casa, todas, activos);
}

/** Solo se cargan instrucciones incluidas cuando se invoca su nombre y falta la copia nativa. */
export function dePack(nombre: string, casa = os.homedir()) {
  const guia = guias.get(nombre);
  if (!guia || !perfil().instaladas.has(nombre) || leerSkill(nombre, casa)) return null;
  const instrucciones = guia.contenido.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim().slice(0, TOPE_SKILL);
  return { nombre, instrucciones };
}

export function prepararPack(comando: { nombre: string; resto: string } | null) {
  if (!comando) return null;
  const elemento = dePack(comando.nombre);
  return elemento ? { pedido: `${elemento.instrucciones}\n\n${comando.resto}` } : null;
}
