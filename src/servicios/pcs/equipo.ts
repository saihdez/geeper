/** El equipo de computadoras: encontrarse, unirse y saber cómo está cada una (docs/PLAN-COMPUTADORAS.md). */
import { z } from "zod";
import { elegirPc, Ficha, firmaMotor, fuerza, grupoDe, Hola, porQueNo, PROTOCOLO, puertoPcs, type PorQueNo, type Repartible } from "@/lib/pcs";
import { estadoTailscale, publicarEnTailscale, quitarDeTailscale, type EstadoTailscale } from "@/lib/tailscale";
import { direcciones, pedir, Rechazo, type Direccion } from "./cliente";
import { cambiarEquipo, crearCodigo, equipoNuevo, guardarEquipo, leerEquipo, nombreDeEstaPc, olvidarEquipo, type Equipo } from "./disco";

const SALUDO_MS = 2500;

export interface Companera { direccion: Direccion; ficha: Ficha }
export interface Encontrada { direccion: Direccion; hola: Hola }

const saludar = (d: Direccion): Promise<Encontrada | null> =>
  pedir(d, "/pcs/v1/hola", { ms: SALUDO_MS }).then((r) => ({ direccion: d, hola: Hola.parse(r) }), () => null);

/** Recorre la red privada: las del equipo con su ficha, y las que tienen Geeper pero son de otro equipo. */
export async function buscar(e: Equipo): Promise<{ companeras: Companera[]; otras: Encontrada[] }> {
  const halladas = (await Promise.all((await direcciones()).map(saludar))).filter((x) => x !== null && x.hola.id !== e.id) as Encontrada[];
  const grupo = grupoDe(e.clave);
  const fichas = await Promise.all(halladas.filter((h) => h.hola.grupo === grupo).map(async (h): Promise<Companera | null> => {
    try {
      const ficha = Ficha.parse(await pedir(h.direccion, "/pcs/v1/ficha", { ms: 6000, firma: { equipo: e, para: h.hola.id } }));
      return ficha.id === h.hola.id ? { direccion: h.direccion, ficha } : null;
    } catch {
      return null;
    }
  }));
  const companeras = fichas.filter((f) => f !== null);
  recordar(companeras);
  return { companeras, otras: halladas.filter((h) => h.hola.grupo !== grupo) };
}

/** Anota las que se vieron (nombre y hora), a lo más una vez por hora si nada cambió. */
function recordar(vistas: Companera[]): void {
  const e = leerEquipo();
  if (!e) return;
  const ahora = Date.now();
  const nuevas = vistas.filter(({ ficha: f }) => { const c = e.conocidas.find((x) => x.id === f.id); return !c || c.nombre !== f.nombre || ahora - Date.parse(c.visto) > 3_600_000; });
  if (!nuevas.length) return;
  const ids = new Set(nuevas.map((n) => n.ficha.id));
  cambiarEquipo((actual) => ({ conocidas: [...actual.conocidas.filter((c) => !ids.has(c.id)), ...nuevas.map((n) => ({ id: n.ficha.id, nombre: n.ficha.nombre, visto: new Date(ahora).toISOString() }))].slice(-50) }));
}

/** La mejor compañera libre para un trabajo, sin contar las de `evitar`. */
export async function mejorPara(e: Equipo, tipo: Repartible, evitar: ReadonlySet<string>): Promise<Companera | null> {
  const { companeras } = await buscar(e);
  return elegirPc(companeras.filter((c) => !evitar.has(c.ficha.id)), tipo, firmaMotor());
}

// ---------- La pantalla ----------

export interface PcEnPantalla {
  id: string;
  nombre: string;
  enLinea: boolean;
  visto: string | null;
  sistema: Ficha["sistema"] | null;
  tarjeta: string | null;
  nucleos: number | null;
  /** Por qué no puede ayudar ahora; null si está lista o apagada. */
  porQueNo: PorQueNo | null;
}

export interface EstadoPcs {
  tailscale: EstadoTailscale["estado"];
  activa: boolean;
  /** El motor ya abrió la puerta por la que entran las otras. */
  lista: boolean;
  nombre: string;
  ayudar: boolean;
  repartir: boolean;
  juntar: boolean;
  equipo: PcEnPantalla[];
  /** Otras con Geeper en la red privada, para unirse. */
  encontradas: { id: string; nombre: string }[];
}

const comoPantalla = ({ ficha: f }: Companera): PcEnPantalla => ({
  id: f.id, nombre: f.nombre, enLinea: true, visto: null, sistema: f.sistema, tarjeta: f.tarjeta?.nombre ?? null, nucleos: f.nucleos, porQueNo: porQueNo(f, "render.entregar", firmaMotor()),
});

export async function estadoPcs(): Promise<EstadoPcs> {
  const e = leerEquipo();
  const nombre = nombreDeEstaPc();
  const tailscale = process.env.GEEPER_PCS_VECINAS ? "listo" : (await estadoTailscale()).estado;
  if (!e) return { tailscale, activa: false, lista: false, nombre, ayudar: true, repartir: true, juntar: true, equipo: [], encontradas: [] };
  const aqui: Direccion = { nombre, dns: "127.0.0.1", ip: "127.0.0.1", puerto: puertoPcs(), mia: true };
  const [{ companeras, otras }, mia] = await Promise.all([buscar(e), saludar(aqui)]);
  const vivas = new Set(companeras.map((c) => c.ficha.id));
  return {
    tailscale, activa: true, lista: mia?.hola.id === e.id, nombre, ayudar: e.ayudar, repartir: e.repartir, juntar: e.juntar,
    equipo: [
      ...companeras.sort((a, b) => fuerza(b.ficha) - fuerza(a.ficha)).map(comoPantalla),
      ...(leerEquipo()?.conocidas ?? []).filter((c) => !vivas.has(c.id)).map((c) => ({ id: c.id, nombre: c.nombre, enLinea: false, visto: c.visto, sistema: null, tarjeta: null, nucleos: null, porQueNo: null })),
    ],
    encontradas: otras.map((o) => ({ id: o.hola.id, nombre: o.hola.nombre })),
  };
}

// ---------- Lo que hace la persona ----------

/** Enciende «Computadoras» aquí. Si Tailscale pide permiso, devuelve el enlace y no cambia nada más. */
export async function activar(): Promise<{ permiso: string | null }> {
  if (!process.env.GEEPER_PCS_VECINAS) {
    const { permiso } = await publicarEnTailscale(puertoPcs());
    if (permiso) return { permiso };
  }
  if (!leerEquipo()) guardarEquipo(equipoNuevo());
  return { permiso: null };
}

const exigirEquipo = (): Equipo => {
  const e = leerEquipo();
  if (!e) throw new Error("Primero activa «Computadoras» en esta PC.");
  return e;
};

export function pedirCodigo(): { codigo: string; vence: string } {
  exigirEquipo();
  return crearCodigo();
}

/** Entra al equipo de otra PC con el código que ella muestra. */
export async function unirse(id: string, codigo: string): Promise<void> {
  const e = exigirEquipo();
  const { companeras, otras } = await buscar(e);
  if (companeras.length || e.conocidas.length) throw new Error("Esta PC ya tiene un equipo. Para pasar a otro, primero sal de éste.");
  const destino = otras.find((o) => o.hola.id === id);
  if (!destino) throw new Error("Esa computadora ya no responde. Revisa que esté encendida y con Geeper abierto.");
  if (destino.hola.protocolo !== PROTOCOLO) throw new Error("Esa computadora tiene otra versión de Geeper. Actualiza las dos y prueba otra vez.");
  let clave: string;
  try {
    clave = z.object({ clave: z.string() }).parse(await pedir(destino.direccion, "/pcs/v1/unirse", { metodo: "POST", cuerpo: { codigo } })).clave;
  } catch (x) {
    if (x instanceof Rechazo && x.estado === 403) throw new Error("El código no es correcto o ya venció. Pide otro en la otra computadora.");
    throw new Error("Esa computadora ya no responde. Revisa que esté encendida y con Geeper abierto.");
  }
  if (grupoDe(clave) !== destino.hola.grupo) throw new Error("La otra computadora contestó algo que Geeper no entiende. Actualiza las dos y prueba otra vez.");
  cambiarEquipo({ clave });
}

export function ajustar(cambio: Partial<Pick<Equipo, "ayudar" | "repartir" | "juntar">>): void {
  exigirEquipo();
  cambiarEquipo(cambio);
}

/** Quita de la lista una apagada. No le quita el acceso: para eso se saca de Tailscale. */
export const olvidar = (id: string) => void cambiarEquipo((e) => ({ conocidas: e.conocidas.filter((c) => c.id !== id) }));

/** Sale del equipo y cierra la puerta. Las demás siguen juntas. */
export async function salir(): Promise<void> {
  olvidarEquipo();
  if (!process.env.GEEPER_PCS_VECINAS) await quitarDeTailscale(puertoPcs());
}
