/**
 * Lee y guarda los negocios en `negocios.json`, en la carpeta de datos (no toca la base). `perfil.json`
 * queda como copia del que está en uso: es lo que leen las versiones de antes. Sólo servidor.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { aplicar, guardarEnActivo, ListaNegocios, listaDesdePerfil, negocioActivo, type AccionNegocios } from "./negocios";
import { PerfilNegocio } from "./perfil";
import { dirDatos } from "./rutas";

function leer<T>(nombre: string, esquema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }): T | null {
  try {
    const r = esquema.safeParse(JSON.parse(fs.readFileSync(path.join(dirDatos(), nombre), "utf8")));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

function escribir(nombre: string, datos: unknown) {
  const destino = path.join(dirDatos(), nombre);
  fs.writeFileSync(`${destino}.tmp`, JSON.stringify(datos, null, 2));
  fs.renameSync(`${destino}.tmp`, destino);
}

export function leerNegocios(): ListaNegocios {
  return leer("negocios.json", ListaNegocios) ?? listaDesdePerfil(leer("perfil.json", PerfilNegocio));
}

function guardarLista(l: ListaNegocios): ListaNegocios {
  fs.mkdirSync(dirDatos(), { recursive: true });
  const archivo = path.join(dirDatos(), "negocios.json");
  // Un archivo que no se pudo leer no se pisa: queda al lado para recuperarlo a mano.
  if (fs.existsSync(archivo) && !leer("negocios.json", ListaNegocios)) fs.renameSync(archivo, `${archivo}.roto-${Date.now()}`);
  escribir("negocios.json", l);
  const activo = negocioActivo(l);
  if (activo) escribir("perfil.json", PerfilNegocio.parse(activo));
  else fs.rmSync(path.join(dirDatos(), "perfil.json"), { force: true });
  return l;
}

/** El del negocio en uso. null si todavía no hay o no se puede leer (se vuelve a pedir, sin error). */
export function leerPerfil(): PerfilNegocio | null {
  const n = negocioActivo(leerNegocios());
  return n ? PerfilNegocio.parse(n) : null;
}

export function guardarPerfil(entrada: unknown): PerfilNegocio {
  const l = guardarLista(guardarEnActivo(leerNegocios(), entrada as object, randomUUID()));
  return PerfilNegocio.parse(negocioActivo(l));
}

export function cambiarNegocios(a: AccionNegocios): ListaNegocios {
  return guardarLista(aplicar(leerNegocios(), a, randomUUID()));
}
