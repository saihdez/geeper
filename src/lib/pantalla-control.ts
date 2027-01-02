/**
 * Las manos de la IA en un programa abierto dentro de Geeper: mira su pantalla y usa el ratón y el teclado. Vale para
 * cualquier programa, tenga o no un canal de control propio.
 *
 * Las reglas salen de NOCA, el agente de escritorio de NVIDIA (github.com/NVIDIA/NOCA, Apache-2.0); el código es propio:
 * - Cada acción va atada a la captura que la IA vio. Si ahí ya cambió algo, no se hace: vuelve a mirar.
 * - Lo delicado (borrar, sobrescribir, enviar, pagar) espera el «sí» de la persona para esa acción exacta.
 * - Si la persona toca el programa, la IA se detiene y le deja el control.
 * - «Terminado» se dice con capturas posteriores a los cambios, no con la palabra de la IA.
 * De Freefall y Opensky (MIT), también sólo las ideas: enseñar señalando sin tocar, declarar el efecto de cada tanda, no dar
 * un clic decidido con una pantalla que ya cambió y no insistir con lo que no hace nada.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import type net from "node:net";
import { z } from "zod";
import { EFECTOS, type Riesgo, riesgoDe } from "./pantalla-riesgo";
import type { OrdenDirecta } from "./programa-ordenes";
import { codigoLetra, codigosTecla, conectarRfb, distintos, png, recortar, type Imagen, type Rfb } from "./pantalla-rfb";

/** Lado mayor de lo que ve la IA: se lee bien y gasta pocos tokens; para lo chico hay `zona`. */
const LADO = 1280;
const LADO_FOTO = 480;
/** Más ancho que cualquier marco: nadie abrió la vista (se usa desde otro equipo) y así no se lee nada. */
const SIN_VISTA = 4000;
/** Tandas de acciones por pedido: un tope para que nunca siga sin fin. */
const MAX_TANDAS = 80;
/** Lo que se espera desde el último toque de la persona para volver a actuar. */
const CALMA_MS = 3000;
const ESPERA_PERSONA_MS = 20_000;
const ESPERA_PERMISO_MS = 240_000;
/** Menos que esto es un cursor que parpadea, no un cambio. */
const RUIDO = 80;
/** Veces que se puede probar lo mismo si no cambia nada a la vista. */
const INTENTOS_IGUALES = 2;
/** Tan cerca de donde ya tocó, el cambio lo hizo ella misma (un botón apretado, el trazo que sigue). */
const CERCA = 30;
/** Lo que se perdona al tocar cerca de una marca, en fracción de la pantalla. */
const MARGEN_MARCA = 0.015;

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Algunos modelos mandan las listas como texto JSON: se entienden igual. */
const lista = <T extends z.ZodType>(t: T, max: number) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return v;
    try { return JSON.parse(v) as unknown; } catch { return v; }
  }, z.array(t).min(1).max(max));

// Un solo objeto con `accion` y campos opcionales: los modelos chicos se equivocan menos que con variantes.
const Accion = z.object({
  accion: z.enum(["clic", "mover", "arrastrar", "desplazar", "escribir", "tecla", "esperar"]),
  x: z.number().min(0).optional().describe("Píxel de la captura completa"),
  y: z.number().min(0).optional(),
  hasta_x: z.number().min(0).optional().describe("Fin de arrastrar"),
  hasta_y: z.number().min(0).optional(),
  boton: z.enum(["izquierdo", "derecho", "medio"]).optional(),
  veces: z.number().int().min(1).max(20).optional().describe("Clics seguidos (2 = doble clic), pasos de rueda o repeticiones de la tecla"),
  direccion: z.enum(["arriba", "abajo", "izquierda", "derecha"]).optional(),
  texto: z.string().max(2000).optional().describe("Lo que se escribe"),
  teclas: z.string().max(40).optional().describe("Por ejemplo enter, escape, ctrl+s, shift+tab, f2"),
  ms: z.number().int().min(50).max(5000).optional(),
});
export type Accion = z.infer<typeof Accion>;

const Mirar = z.object({
  zona: z.object({ x: z.number().min(0), y: z.number().min(0), ancho: z.number().min(8), alto: z.number().min(8) }).optional()
    .describe("Parte de la captura completa que quieres ver de cerca"),
});
const Usar = z.object({
  pantalla: z.string().describe("El id de la última captura completa"),
  paso: z.string().min(3).max(140).describe("Qué haces, en español simple, para la persona: «Abre el menú Archivo»"),
  acciones: lista(Accion, 12),
  efecto: z.enum(EFECTOS, { error: `di qué causa esta tanda: ${EFECTOS.join(", ")}` })
    .describe("Qué causa. borra: borra, sobrescribe o cierra sin guardar; envia: envía o publica; paga: paga o compra; instala: instala o acepta condiciones; ninguno: se puede deshacer. Lo que no es ninguno lo aprueba la persona"),
});
const Senalar = z.object({
  pantalla: z.string().describe("El id de la última captura completa"),
  marcas: lista(z.object({
    x: z.number().min(0).describe("Centro de lo que señalas, en píxeles de la captura completa"),
    y: z.number().min(0),
    ancho: z.number().min(1).optional().describe("Tamaño de lo que señalas"),
    alto: z.number().min(1).optional(),
    texto: z.string().min(1).max(48).describe("Qué hacer ahí, de 1 a 5 palabras: «Abre Archivo»"),
  }), 5),
});
const Terminar = z.object({
  requisitos: lista(z.object({
    que: z.string().min(3).max(160).describe("Una cosa que pidió la persona, en palabras simples"),
    estado: z.enum(["cumplido", "no_cumplido", "sin_comprobar"]),
    pantalla: z.string().optional().describe("La captura donde se ve"),
  }), 10),
});

const HERRAMIENTAS = [
  { name: "mirar", args: Mirar, readOnly: true, description: "Mira la pantalla del programa. Devuelve una captura con su id. Con `zona`, muestra esa parte de cerca (las coordenadas para actuar siguen siendo las de la captura completa)." },
  { name: "usar", args: Usar, readOnly: false, description: "Usa el ratón y el teclado, atado a la última captura, y devuelve cómo quedó la pantalla. Junta en una tanda sólo lo que no dependa de ver el resultado intermedio. Si la pantalla cambió desde que la viste, no hace nada y te la muestra de nuevo." },
  { name: "senalar", args: Senalar, readOnly: true, description: "Le señala a la persona, encima del programa, dónde tocar, en orden. No toca nada. Sólo lo que se ve ahora: lo que aparece después de un paso se señala después. Reemplaza las marcas anteriores." },
  { name: "terminar", args: Terminar, readOnly: true, description: "Antes de responder que terminaste: una línea por cada cosa que pidió la persona y la captura, posterior a tus cambios, donde se ve cumplida. Si no la viste, es sin_comprobar." },
] as const;

export type EventoPantalla =
  | { tipo: "herramienta"; texto: string }
  /** Dónde tocó, en fracciones de la pantalla, para mostrarlo encima de la vista. */
  | { tipo: "toque"; x: number; y: number }
  /** `escribe`: el texto exacto que va a escribir, para aprobarlo viéndolo. */
  | { tipo: "permiso"; texto: string; riesgo: Riesgo; escribe?: string }
  /** Lo que señala, para mostrarlo encima; las que quedan están en `ControlPantalla.marcas`. */
  | { tipo: "senal"; marcas: Marca[] }
  | { tipo: "permiso-cerrado" }
  | { tipo: "cedido" }
  | { tipo: "comprobado"; requisitos: { que: string; estado: "cumplido" | "no_cumplido" | "sin_comprobar"; foto?: string }[] };

type Bloque = { type: "text"; text: string } | { type: "image"; data: string; mimeType: "image/png" };
const texto = (t: string): Bloque => ({ type: "text", text: t });

/** Teclas que cierran el programa y pierden lo que no se guardó. */
const CIERRA = /^(alt\+f4|ctrl\+q)$/;

/** Lo que le falta a una acción para poder hacerse, o null (función pura). */
export function problemaDe(a: Accion, ancho: number, alto: number): string | null {
  const fuera = (x?: number, y?: number) => x === undefined || y === undefined || x >= ancho || y >= alto;
  if (["clic", "mover", "arrastrar", "desplazar"].includes(a.accion) && fuera(a.x, a.y)) return `${a.accion} necesita x e y dentro de ${ancho}×${alto}.`;
  if (a.accion === "arrastrar" && fuera(a.hasta_x, a.hasta_y)) return `arrastrar necesita hasta_x y hasta_y dentro de ${ancho}×${alto}.`;
  if (a.accion === "desplazar" && !a.direccion) return "desplazar necesita direccion.";
  if (a.accion === "escribir" && !a.texto) return "escribir necesita texto.";
  if (a.accion !== "tecla") return null;
  if (!a.teclas || !codigosTecla(a.teclas)) return `No conozco la tecla «${a.teclas ?? ""}».`;
  return CIERRA.test(a.teclas.toLowerCase().replaceAll(" ", "")) ? "No cierres el programa: la persona puede perder su trabajo." : null;
}

/** Algo que la persona tiene que tocar, en fracciones de la pantalla. Desaparece cuando lo toca. */
export interface Marca { n: number; x: number; y: number; ancho: number; alto: number; texto: string }

/** Las marcas que quedan después de un toque de la persona (función pura). */
export const sinTocadas = (marcas: Marca[], x: number, y: number): Marca[] =>
  marcas.filter((m) => Math.abs(x - m.x) > m.ancho / 2 + MARGEN_MARCA || Math.abs(y - m.y) > m.alto / 2 + MARGEN_MARCA);

interface Vista { id: string; img: Imagen; ancho: number; alto: number }

export class ControlPantalla {
  private rfb: Promise<Rfb> | null = null;
  private vista: Vista | null = null;
  private fotos = new Map<string, { n: number; foto: Buffer }>();
  private n = 0;
  /** El número de la primera captura posterior a un cambio en este pedido; null si no cambió nada. */
  private desdeCambio: number | null = null;
  private tandas = 0;
  private ultimoToque = 0;
  private avisar: ((e: EventoPantalla) => void) | null = null;
  private permiso: ((si: boolean) => void) | null = null;
  private comprobo = false;
  /** Cambia con cada pedido y al detenerse: lo que quedó a medias de otro pedido no sigue. */
  private turno = 0;
  private ensena = false;
  /** Lo que probó y no cambió nada, con las veces; se olvida cuando algo cambia. */
  private enVano = new Map<string, number>();
  private directa: OrdenDirecta | null = null;
  marcas: Marca[] = [];

  constructor(private socket: string) {}

  /** Empieza un pedido de la persona. Fuera de un pedido las herramientas no hacen nada. `ensena`: mira y señala, sin tocar. */
  empezar(avisar: (e: EventoPantalla) => void, ensena = false): void {
    this.detener();
    this.avisar = avisar;
    this.ensena = ensena;
    this.enVano.clear();
    this.marcas = [];
    this.directa = null;
    this.fotos.clear();
    this.vista = null;
    this.desdeCambio = null;
    this.tandas = 0;
    this.comprobo = false;
  }

  /** Termina el pedido (o lo corta la persona). Dice si usó el programa sin comprobar el resultado. */
  detener(): { sinComprobar: boolean } {
    const sinComprobar = this.avisar !== null && this.desdeCambio !== null && !this.comprobo;
    this.turno++;
    this.avisar = null;
    this.permiso?.(false);
    return { sinComprobar };
  }

  /** La persona usó el programa; con el ratón, dónde (en píxeles de la pantalla). */
  tocado(punto?: { x: number; y: number }): void {
    this.ultimoToque = Date.now();
    if (punto && this.vista) this.marcas = sinTocadas(this.marcas, punto.x / this.vista.img.ancho, punto.y / this.vista.img.alto);
  }

  /** La respuesta de la persona a lo que está esperando. false si ya no esperaba nada. */
  responder(si: boolean): boolean {
    const p = this.permiso;
    p?.(si);
    return p !== null;
  }

  cerrar(): void {
    this.detener();
    void this.rfb?.then((r) => r.cerrar(), () => {});
    this.rfb = null;
  }

  private async conexion(): Promise<Rfb> {
    const ya = await this.rfb?.catch(() => null);
    if (ya?.viva()) return ya;
    this.rfb = conectarRfb(this.socket);
    return this.rfb;
  }

  private guardarVista(img: Imagen): Bloque[] {
    const id = `p${++this.n}`;
    const vista = recortar(img, { x: 0, y: 0, ancho: img.ancho, alto: img.alto }, LADO);
    this.vista = { id, img, ancho: vista.ancho, alto: vista.alto };
    this.fotos.set(id, { n: this.n, foto: png(recortar(img, { x: 0, y: 0, ancho: img.ancho, alto: img.alto }, LADO_FOTO)) });
    return [texto(`Captura ${id}, ${vista.ancho}×${vista.alto}.`), { type: "image", data: png(vista).toString("base64"), mimeType: "image/png" }];
  }

  private async mirar({ zona }: z.infer<typeof Mirar>): Promise<Bloque[]> {
    const r = await this.conexion();
    const v = this.vista;
    if (!zona || !v) {
      let img = await r.capturar();
      if (img.ancho > SIN_VISTA) {
        r.ajustar(1440, 900);
        ({ img } = await this.asentar(r));
      }
      return this.guardarVista(img);
    }
    const k = v.img.ancho / v.ancho;
    const x = Math.min(Math.round(zona.x * k), v.img.ancho - 8);
    const y = Math.min(Math.round(zona.y * k), v.img.alto - 8);
    const parte = { x, y, ancho: Math.min(Math.round(zona.ancho * k), v.img.ancho - x), alto: Math.min(Math.round(zona.alto * k), v.img.alto - y) };
    return [texto(`De cerca, una parte de ${v.id}. Para actuar usa las coordenadas de la captura completa.`), { type: "image", data: png(recortar(v.img, parte, LADO)).toString("base64"), mimeType: "image/png" }];
  }

  /** Espera a que la persona suelte el programa. false si lo sigue usando. */
  private async esperarCalma(): Promise<boolean> {
    if (Date.now() - this.ultimoToque < CALMA_MS) this.avisar?.({ tipo: "cedido" });
    for (const fin = Date.now() + ESPERA_PERSONA_MS; Date.now() - this.ultimoToque < CALMA_MS;) {
      if (Date.now() > fin) return false;
      await pausa(200);
    }
    return true;
  }

  private async pedirPermiso(paso: string, riesgo: Riesgo, acciones: Accion[]): Promise<boolean> {
    const escribe = acciones.flatMap((a) => (a.accion === "escribir" && a.texto ? [a.texto] : [])).join("\n");
    this.avisar?.({ tipo: "permiso", texto: paso, riesgo, ...(escribe ? { escribe } : {}) });
    const si = await new Promise<boolean>((ok) => {
      const tarde = setTimeout(() => ok(false), ESPERA_PERMISO_MS);
      this.permiso = (r) => (clearTimeout(tarde), ok(r));
    });
    this.permiso = null;
    this.avisar?.({ tipo: "permiso-cerrado" });
    return si;
  }

  /** Espera a que la pantalla deje de moverse y devuelve la última captura. `quieta`: false si se cansó de esperar. */
  private async asentar(r: Rfb): Promise<{ img: Imagen; quieta: boolean }> {
    let antes = await r.capturar();
    for (const fin = Date.now() + 2500; Date.now() < fin;) {
      await pausa(150);
      const ahora = await r.capturar();
      if (distintos(antes, ahora) < RUIDO) return { img: ahora, quieta: true };
      antes = ahora;
    }
    return { img: antes, quieta: false };
  }

  /** Si lo que la IA vio ya no es lo que hay: donde va a tocar o, con el teclado, en buena parte de la pantalla. */
  private cambio(v: Vista, ahora: Imagen, a: Accion): boolean {
    const k = v.img.ancho / v.ancho;
    if (a.x === undefined || a.y === undefined) return distintos(v.img, ahora) > ahora.ancho * ahora.alto * 0.2;
    return distintos(v.img, ahora, { x: Math.round(a.x * k), y: Math.round(a.y * k), radio: 24 }) > 48 * 48 * 0.3;
  }

  /** La captura en la que se basa la IA, si sigue siendo la última; si no, qué decirle. */
  private vigente(pantalla: string): Vista | string {
    const v = this.vista;
    if (v?.id === pantalla) return v;
    return v ? `Esa captura ya no vale: la última es ${v.id}. Mira de nuevo si hace falta.` : "Primero mira la pantalla.";
  }

  /** Por qué no se puede hacer esta tanda, antes de molestar a la persona; null si se puede. Cuenta la tanda. */
  private negativa(acciones: Accion[], v: Vista, firma: string): string | null {
    for (const a of acciones) {
      const mal = problemaDe(a, v.ancho, v.alto);
      if (mal) return `No hice nada. ${mal}`;
    }
    if (++this.tandas > MAX_TANDAS) return "Llegaste al tope de pasos de este pedido. Usa terminar y dile a la persona qué falta.";
    if ((this.enVano.get(firma) ?? 0) >= INTENTOS_IGUALES) return "No hice nada: ya probaste exactamente esto y no cambió nada a la vista. Prueba otro camino (un menú, un atajo, mirar de cerca) o termina y dile a la persona qué no pudiste.";
    return null;
  }

  /** Hace las acciones en orden hasta terminar, hasta que la persona toque el programa o hasta que cambie dónde iba a tocar. */
  private async hacerTanda(r: Rfb, v: Vista, acciones: Accion[], turno: number): Promise<{ hechas: number; corte: "detenido" | "a-ciegas" | null }> {
    const k = v.img.ancho / v.ancho;
    for (const [i, a] of acciones.entries()) {
      if (this.turno !== turno) return { hechas: i, corte: "detenido" };
      if (Date.now() - this.ultimoToque < CALMA_MS) return { hechas: i, corte: null };
      if (i > 0 && (await this.seriaACiegas(r, v, a, acciones.slice(0, i)))) return { hechas: i, corte: "a-ciegas" };
      if (a.x !== undefined && a.y !== undefined) this.avisar?.({ tipo: "toque", x: a.x / v.ancho, y: a.y / v.alto });
      await hacer(r, a, k);
    }
    return { hechas: acciones.length, corte: null };
  }

  private async usar({ pantalla, paso, acciones, efecto }: z.infer<typeof Usar>): Promise<Bloque[]> {
    if (this.ensena) return [texto("La persona quiere aprender a hacerlo: no toques el programa. Señálale dónde con senalar y explícaselo.")];
    const turno = this.turno;
    const v = this.vigente(pantalla);
    if (typeof v === "string") return [texto(v)];
    const firma = JSON.stringify(acciones);
    const no = this.negativa(acciones, v, firma);
    if (no) return [texto(no)];
    const riesgo = riesgoDe(paso, acciones) ?? (efecto === "ninguno" ? null : efecto);
    if (riesgo && !(await this.pedirPermiso(paso, riesgo, acciones))) return [texto("La persona no lo aprobó. No lo hagas de otra forma: sigue con lo demás o termina y explícalo.")];
    if (!(await this.esperarCalma())) return [texto("No hice nada: la persona está usando el programa. Termina y dile en qué quedaste.")];
    const r = await this.conexion();
    const antes = await r.capturar();
    if (this.turno !== turno) return [texto("Pedido detenido.")];
    if (this.cambio(v, antes, acciones[0]!)) return [texto("No hice nada: la pantalla cambió desde que la viste. Así está ahora."), ...this.guardarVista(antes)];

    this.avisar?.({ tipo: "herramienta", texto: paso });
    this.desdeCambio ??= this.n + 1;
    this.comprobo = false;
    const { hechas, corte } = await this.hacerTanda(r, v, acciones, turno);
    if (corte === "detenido") return [texto("Pedido detenido.")];
    const { img: despues, quieta } = await this.asentar(r);
    const igual = distintos(antes, despues) < RUIDO;
    if (igual && hechas === acciones.length) this.enVano.set(firma, (this.enVano.get(firma) ?? 0) + 1);
    else this.enVano.clear();
    return [texto(notaDeTanda({ hechas, total: acciones.length, aCiegas: corte === "a-ciegas", igual, quieta })), ...this.guardarVista(despues)];
  }

  /** Si lo que hizo antes en esta tanda cambió el lugar donde va a tocar ahora: ese clic se decidió con otra pantalla. */
  private async seriaACiegas(r: Rfb, v: Vista, a: Accion, antes: Accion[]): Promise<boolean> {
    if ((a.accion !== "clic" && a.accion !== "arrastrar") || a.x === undefined || a.y === undefined) return false;
    const { x, y } = a;
    const junto = (px?: number, py?: number) => px !== undefined && py !== undefined && Math.hypot(px - x, py - y) <= CERCA;
    if (antes.some((b) => junto(b.x, b.y) || junto(b.hasta_x, b.hasta_y))) return false;
    await pausa(120); // Lo que tarda en dibujarse un menú.
    return this.cambio(v, await r.capturar(), a);
  }

  private senalar({ pantalla, marcas }: z.infer<typeof Senalar>): Bloque[] {
    const v = this.vigente(pantalla);
    if (typeof v === "string") return [texto(v)];
    const fuera = marcas.find((m) => m.x >= v.ancho || m.y >= v.alto);
    if (fuera) return [texto(`No señalé nada. «${fuera.texto}» cae fuera de ${v.ancho}×${v.alto}.`)];
    this.marcas = marcas.map((m, i) => ({ n: i + 1, x: m.x / v.ancho, y: m.y / v.alto, ancho: Math.min(m.ancho ?? 36, v.ancho) / v.ancho, alto: Math.min(m.alto ?? 36, v.alto) / v.alto, texto: m.texto }));
    this.avisar?.({ tipo: "senal", marcas: this.marcas });
    return [texto("La persona ya ve las marcas numeradas; cada una se quita cuando la toca.")];
  }

  /** Una orden de una sola tecla, sin IA. Dice si algo cambió a la vista, o null si «otra vez» no tiene qué repetir. */
  async directo(orden: OrdenDirecta | "repetir"): Promise<boolean | null> {
    const que = orden === "repetir" ? this.directa : orden;
    if (!que) return null;
    const r = await this.conexion();
    const antes = await r.capturar();
    await hacer(r, { ...que, x: antes.ancho / 2, y: antes.alto / 2 }, 1);
    this.directa = que;
    return distintos(antes, (await this.asentar(r)).img) >= RUIDO;
  }

  private terminar({ requisitos }: z.infer<typeof Terminar>): Bloque[] {
    const mal = requisitos.filter((r) => r.estado === "cumplido").flatMap((r) => {
      const f = this.fotos.get(r.pantalla ?? "");
      if (!f) return [`«${r.que}»: falta una captura que exista.`];
      return this.desdeCambio !== null && f.n < this.desdeCambio ? [`«${r.que}»: ${r.pantalla} es de antes de tus cambios.`] : [];
    });
    if (mal.length) return [texto(`Todavía no. ${mal.join(" ")} Mira la pantalla y cita dónde se ve, o márcalo sin_comprobar.`)];
    this.comprobo = true;
    this.avisar?.({
      tipo: "comprobado",
      requisitos: requisitos.map(({ que, estado, pantalla }) => {
        const foto = this.fotos.get(pantalla ?? "")?.foto;
        return { que, estado, ...(foto ? { foto: `data:image/png;base64,${foto.toString("base64")}` } : {}) };
      }),
    });
    return [texto("Anotado; la persona ya lo ve. Cierra con una frase corta, sin repetir la lista.")];
  }

  /** Llama a una herramienta por su nombre con lo que mandó la IA. */
  async llamar(nombre: string, args: unknown): Promise<{ content: Bloque[]; isError?: boolean }> {
    if (!this.avisar) return { content: [texto("No hay ningún pedido en curso.")], isError: true };
    try {
      if (nombre === "mirar") return { content: await this.mirar(Mirar.parse(args)) };
      if (nombre === "usar") return { content: await this.usar(Usar.parse(args)) };
      if (nombre === "senalar") return { content: this.senalar(Senalar.parse(args)) };
      if (nombre === "terminar") return { content: this.terminar(Terminar.parse(args)) };
      return { content: [texto(`No existe la herramienta ${nombre}.`)], isError: true };
    } catch (e) {
      const que = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : e instanceof Error ? e.message : String(e);
      return { content: [texto(que)], isError: true };
    }
  }
}

/** Lo que se le cuenta a la IA de lo que acaba de hacer. */
function notaDeTanda({ hechas, total, aCiegas, igual, quieta }: { hechas: number; total: number; aCiegas: boolean; igual: boolean; quieta: boolean }): string {
  if (aCiegas) return `Hice ${hechas} de ${total} acciones: donde ibas a tocar después ya cambió. Decide lo que sigue con esta captura.`;
  if (hechas < total) return `La persona tomó el control: hice ${hechas} de ${total} acciones. Revisa cómo quedó antes de seguir.`;
  if (igual) return "Hecho, pero no cambió nada a la vista: no lo repitas igual, revisa o prueba de otra forma.";
  return quieta ? "Hecho." : "Hecho, pero la pantalla todavía se mueve: si está cargando, espera y mira de nuevo.";
}

const RUEDA = { arriba: 8, abajo: 16, izquierda: 32, derecha: 64 } as const;
const BOTON = { izquierdo: 1, medio: 2, derecho: 4 } as const;

/** Hace una acción ya revisada. `k`: píxeles de la pantalla por cada píxel de la captura. */
async function hacer(r: Rfb, a: Accion, k: number): Promise<void> {
  const x = Math.round((a.x ?? 0) * k);
  const y = Math.round((a.y ?? 0) * k);
  const boton = BOTON[a.boton ?? "izquierdo"];
  const veces = a.veces ?? 1;
  if (a.accion === "esperar") return void (await pausa(a.ms ?? 500));
  if (a.accion === "mover") r.puntero(x, y, 0);
  if (a.accion === "clic" || a.accion === "desplazar") {
    const b = a.accion === "clic" ? boton : RUEDA[a.direccion!];
    r.puntero(x, y, 0);
    await pausa(40);
    for (let i = 0; i < (a.accion === "clic" ? veces : (a.veces ?? 3)); i++) {
      r.puntero(x, y, b);
      await pausa(30);
      r.puntero(x, y, 0);
      await pausa(50);
    }
  }
  if (a.accion === "arrastrar") {
    const [hx, hy] = [Math.round(a.hasta_x! * k), Math.round(a.hasta_y! * k)];
    r.puntero(x, y, 0);
    await pausa(40);
    r.puntero(x, y, boton);
    for (let i = 1; i <= 20; i++) {
      await pausa(20);
      r.puntero(Math.round(x + ((hx - x) * i) / 20), Math.round(y + ((hy - y) * i) / 20), boton);
    }
    await pausa(60);
    r.puntero(hx, hy, 0);
  }
  if (a.accion === "escribir") {
    for (const letra of a.texto!) {
      r.tecla(codigoLetra(letra), true);
      r.tecla(codigoLetra(letra), false);
      await pausa(12);
    }
  }
  if (a.accion === "tecla") {
    const codigos = codigosTecla(a.teclas!)!;
    for (let i = 0; i < veces; i++) {
      codigos.forEach((c) => r.tecla(c, true));
      await pausa(30);
      codigos.toReversed().forEach((c) => r.tecla(c, false));
      await pausa(30);
    }
  }
}

// ---- El servidor de herramientas (MCP por HTTP) ----

const ESQUEMAS = HERRAMIENTAS.map(({ name, description, args, readOnly }) => ({
  name, description, inputSchema: z.toJSONSchema(args, { io: "input" }), annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false },
}));

/** La respuesta a un mensaje de MCP; null si era un aviso que no se contesta. */
export async function responderMcp(c: Pick<ControlPantalla, "llamar">, m: { id?: unknown; method?: string; params?: Record<string, unknown> }): Promise<object | null> {
  if (m.id === undefined) return null;
  const bien = (result: unknown) => ({ jsonrpc: "2.0", id: m.id, result });
  switch (m.method) {
    case "initialize": return bien({ protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "pantalla", version: "1" } });
    case "ping": return bien({});
    case "tools/list": return bien({ tools: ESQUEMAS });
    case "tools/call": return bien(await c.llamar(String(m.params?.name), m.params?.arguments ?? {}));
    default: return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Método desconocido" } };
  }
}

/** Sirve las herramientas en 127.0.0.1, sólo a quien tenga la clave (la IA que Geeper lanzó). */
export async function servirControl(c: Pick<ControlPantalla, "llamar">): Promise<{ url: string; clave: string; cerrar: () => void }> {
  const clave = randomBytes(32).toString("hex");
  const espera = Buffer.from(`Bearer ${clave}`);
  const servidor = http.createServer((req, res) => {
    const trae = Buffer.from(req.headers.authorization ?? "");
    if (trae.length !== espera.length || !timingSafeEqual(trae, espera)) return void res.writeHead(401).end();
    if (req.method !== "POST") return void res.writeHead(405).end();
    let cuerpo = "";
    req.setEncoding("utf8");
    req.on("data", (d: string) => {
      cuerpo += d;
      if (cuerpo.length > 1_000_000) req.destroy();
    });
    req.on("end", () => {
      Promise.resolve()
        .then(() => responderMcp(c, JSON.parse(cuerpo) as Parameters<typeof responderMcp>[1]))
        .then((r) => (r ? res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(r)) : res.writeHead(202).end()), () => res.writeHead(400).end());
    });
  });
  await new Promise<void>((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(0, "127.0.0.1", ok);
  });
  servidor.unref();
  return { url: `http://127.0.0.1:${(servidor.address() as net.AddressInfo).port}/mcp`, clave, cerrar: () => (servidor.close(), servidor.closeAllConnections()) };
}
