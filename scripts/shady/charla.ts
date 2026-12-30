/** La charla de ShadyAI: responde con el modelo elegido o, en automático, con el que mejor ha rendido. */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { reservarParaCharla } from "./gpu-charla";
import { SIN_MEMORIA_LMS } from "../../src/servicios/lmstudio-local";
import { DEEPSEEK_LIBRE, ESPERA_DEEPSEEK, llamaDisponible, preguntarLlama } from "../../src/servicios/llama-local";
import { recortarCharla } from "../../src/servicios/shady/charla";
import { claveNvidia, preguntarNemotron } from "../../src/servicios/nemotron";
import { PedidoCharla, promptCharla, sistemaConSkill, skillDelMensaje } from "../../src/servicios/shady/texto";
import { necesitaRepos } from "../../src/servicios/shady/ahorro";
import { contextoLocal } from "../../src/servicios/shady/harness-contexto";
import { dePack } from "../../src/servicios/shady/packs-disco";
import { leerSkill } from "../../src/servicios/shady/complementos";
import { modelosChatgpt, modelosClaude, modelosLocales, rutaDe } from "../../src/servicios/modelos-ia";
import { sinRedundancias } from "../../src/servicios/shady/duenos";
import { esNegativa, leerRendimiento, ordenarPorRendimiento, registrar } from "../../src/servicios/shady/rendimiento";
import { AUTO_SIN_CENSURA, clasificar, razonDe, rutaAutomatica, rutaSinCensura } from "../../src/servicios/shady/enrutador";
import { preguntarClaude } from "../../src/servicios/claude-texto";
import { preguntarChatgpt } from "../../src/servicios/chatgpt-texto";
import { relevo } from "./relevo";
import { esSinUso } from "../../src/servicios/cuentas-lista";
import { DATOS } from "./datos";
import { ErrorPedido } from "./error-pedido";
import { repos } from "./lista-repos";

/** Lo que sabe la charla con Claude de los repos que puede leer. */
function sistemaRepos(leer: Record<string, string>): string {
  const lista = Object.entries(leer).map(([n, r]) => `${n}: ${r}`).join("\n");
  return "Puedes leer (sólo leer) estos repos del dueño con Grep, Glob y Read. Si la pregunta es sobre su código, búscalo antes de responder " +
    "y cita archivo y línea; no adivines. Para ahorrar, busca primero con Grep/Glob y lee sólo las partes que necesitas. " +
    "Para cambiar algo, sugiere el modo «Cambiar un repo».\n" + lista;
}

/** Una respuesta con un modelo concreto (no «auto»). */
async function responderCon(motor: string, d: PedidoCharla, sistema: string, prompt: string, signal?: AbortSignal): Promise<{ texto: string; motor: string }> {
  const { claude, chatgpt } = rutaDe(motor, { ollama: "" });
  if (claude) {
    // Claude puede buscar y leer (sólo leer) en los repos: responde con el código real, no de memoria.
    const disponibles = repos();
    const leer = necesitaRepos(d.mensajes, disponibles) ? disponibles : {};
    return { texto: await preguntarClaude(prompt, claude, { sistema: Object.keys(leer).length ? `${sistema}\n\n${sistemaRepos(leer)}` : sistema, json: false, nivel: d.nivel, rapido: d.rapido, imagenes: d.imagenes, leer: Object.values(leer) }), motor };
  }
  if (chatgpt) return { texto: await preguntarChatgpt(prompt, chatgpt, { sistema, json: false, nivel: d.nivel, rapido: d.rapido, imagenes: d.imagenes }), motor };
  if (d.imagenes?.length || d.nivel) throw new ErrorPedido("Elige Claude o ChatGPT para usar imágenes o ajustar el nivel.");
  if (motor.startsWith("nvidia:")) {
    return { texto: await preguntarNemotron(prompt, "pensar", { sistema, modelo: motor.slice("nvidia:".length) }), motor };
  }
  if (motor === "nemotron-ultra" || motor === "nemotron-lightning") {
    return { texto: await preguntarNemotron(prompt, motor === "nemotron-ultra" ? "pensar" : "rapido", { sistema }), motor };
  }
  // «local» usa el de siempre; si no, el modelo elegido de esta PC.
  const modelo = rutaDe(motor, { ollama: "" }).gguf ?? undefined;
  if (!modelo && !llamaDisponible()) throw new ErrorPedido("No hay IA local en esta computadora (llama.cpp) ni conexión con Nemotron.");
  const candado = await reservarParaCharla();
  try {
    signal?.throwIfAborted();
    const extra = contextoLocal(d.mensajes.at(-1)?.texto ?? "");
    let sinMemoria = false;
    const log = (linea: string) => {
      console.log(`[shady] ${linea}`);
      sinMemoria ||= linea.includes(SIN_MEMORIA_LMS);
    };
    const texto = await preguntarLlama([sistema, extra, prompt].filter(Boolean).join("\n\n"), { timeout: modelo === DEEPSEEK_LIBRE ? ESPERA_DEEPSEEK : 300_000, modelo, json: false, signal, log });
    if (!texto && sinMemoria) throw new ErrorPedido("La IA de esta computadora se quedó sin memoria en la tarjeta de video, también al probar usando menos. Cierra juegos o programas que la usen y prueba otra vez, o elige otro modelo.");
    if (!texto) throw new ErrorPedido("La IA de esta computadora no respondió. Prueba otra vez; si la charla ya es larga, empieza una charla nueva.");
    return { texto, motor: modelo ? motor : "local" };
  } finally {
    candado.liberar();
  }
}

/** Los modelos que hay hoy, para el automático (los mismos de `/estado`). */
async function disponibles() {
  const [claude, chatgpt, locales] = await Promise.all([modelosClaude(), modelosChatgpt(), modelosLocales()]);
  return { modelos: sinRedundancias([...claude, ...chatgpt, ...locales]).map((m) => m.id), nube: !!claveNvidia(), local: llamaDisponible() };
}

// Cómo rinde cada modelo (src/servicios/shady/rendimiento.ts): se guarda en un archivo y el Automático aprende de él.
const RUTA_RENDIMIENTO = path.join(DATOS, "rendimiento.json");
export const rendimiento = leerRendimiento(existsSync(RUTA_RENDIMIENTO) ? readFileSync(RUTA_RENDIMIENTO, "utf8") : null);
export function guardarRendimiento() {
  try {
    mkdirSync(DATOS, { recursive: true });
    writeFileSync(RUTA_RENDIMIENTO, JSON.stringify(rendimiento));
  } catch (e) {
    console.warn("[shady] no pude guardar el rendimiento", e);
  }
}

/** Responde con un modelo y anota cómo le fue (tiempo, fallo o negativa). */
async function medir(motor: string, clave: string, d: PedidoCharla, sistema: string, prompt: string, signal?: AbortSignal) {
  const inicio = Date.now();
  try {
    const r = await responderCon(motor, d, sistema, prompt, signal);
    const negativa = esNegativa(r.texto);
    const id = randomUUID();
    registrar(rendimiento, { motor: r.motor, clave, resultado: negativa ? "negativa" : "ok", ms: Date.now() - inicio, id });
    guardarRendimiento();
    return { ...r, negativa, rid: negativa ? undefined : id };
  } catch (e) {
    if (signal?.aborted) throw e; // lo dejó la persona: no es un fallo del modelo
    registrar(rendimiento, { motor, clave, resultado: "fallo" });
    guardarRendimiento();
    throw e;
  }
}

type Respuesta = { texto: string; motor: string; razon?: string; rid?: string };

/** Responde con el modelo que eligió la persona; si se le acabó la cuota, con su relevo. */
async function conElElegido(d: PedidoCharla, clave: string, sistema: string, prompt: string, signal?: AbortSignal): Promise<Respuesta> {
  try {
    const { texto, motor, rid } = await medir(d.motor, clave, d, sistema, prompt, signal);
    return { texto, motor, rid };
  } catch (e) {
    if (!esSinUso(e instanceof Error ? e.message : String(e))) throw e;
    const otro = await relevo(d.motor, d.evitar).catch(() => null);
    if (!otro) throw e;
    const { texto, motor, rid } = await medir(otro.motor, clave, { ...d, nivel: undefined, rapido: undefined }, sistema, prompt, signal);
    return { texto, motor, rid, razon: `Se agotó la cuota. Respondió ${otro.nombre}.` };
  }
}

/** `signal`: quien preguntó ya no espera (canceló o cerró). La respuesta local se corta y suelta la tarjeta. */
export async function charlar(d: PedidoCharla, signal?: AbortSignal): Promise<Respuesta> {
  // Aunque la ventana ya recorta, la charla que llega se vuelve a ajustar para que quepa en el modelo.
  const mensajes = recortarCharla(d.mensajes).mensajes;
  const armado = promptCharla(mensajes);
  const { prompt } = armado;
  // «/nombre» al empezar: el modelo recibe las instrucciones de esa skill (los de charla no las cargan solos).
  const delaPersona = mensajes.at(-1);
  const pedida = delaPersona?.rol === "persona" ? skillDelMensaje(delaPersona.texto) : null;
  const pack = pedida && dePack(pedida.nombre);
  const skill = pack ?? (pedida ? leerSkill(pedida.nombre) : null);
  const sistema = skill ? sistemaConSkill(armado.sistema, skill) : armado.sistema;
  const c = clasificar(mensajes, d.imagenes?.length ?? 0);
  const clave = `${c.nivel}:${c.tipo}`;
  if (d.motor !== "auto" && d.motor !== AUTO_SIN_CENSURA) return conElElegido(d, clave, sistema, prompt, signal);
  // Automático: elige por pedido, en el orden que fue aprendiendo; si el elegido falla o se niega, salta al siguiente.
  const sinCensura = d.motor === AUTO_SIN_CENSURA;
  if (sinCensura) c.privado = false; // todo queda en esta PC: no hace falta avisarlo.
  if (sinCensura && c.imagenes) throw new ErrorPedido("Los modelos sin censura no ven imágenes: quita la imagen o elige Claude o ChatGPT.");
  const base = sinCensura ? rutaSinCensura(c, await disponibles(), d.evitar ?? []) : rutaAutomatica(c, await disponibles(), d.evitar ?? [], prompt.length);
  if (!base.length) {
    throw new ErrorPedido(sinCensura ? "No hay modelos sin censura en esta computadora: se agregan en LM Studio."
      : c.imagenes ? "Para ver imágenes conecta Claude o ChatGPT en «Cuentas»." : "No hay ningún modelo disponible: conecta una cuenta o prende la IA de esta computadora.");
  }
  const { ruta, aprendido, probando } = ordenarPorRendimiento(base, rendimiento, `${sinCensura ? "libre:" : ""}${clave}`);
  guardarRendimiento();
  const nota = [sinCensura ? "sin censura" : null, null, aprendido ? "por cómo ha rendido" : null, probando ? "probando otro para aprender" : null];
  async function probarMotores() {
    let ultimo: unknown;
    let negada: { texto: string; motor: string } | null = null;
    for (const [i, motor] of ruta.entries()) {
      try {
        // El nivel que eligió la persona sólo vale para Claude y ChatGPT; a los demás no se les pasa.
        const pedido = motor.startsWith("claude:") || motor.startsWith("chatgpt:") ? d : { ...d, nivel: undefined };
        const r = await medir(motor, clave, pedido, sistema, prompt, signal);
        // Si se negó y hay otro, se le pregunta al siguiente; si todos se niegan, se muestra la primera negativa.
        if (r.negativa && i < ruta.length - 1) { negada ??= r; continue; }
        nota[1] = razonDe(c, i);
        return { texto: r.texto, motor: r.motor, rid: r.rid, razon: [...nota, negada ? "el anterior se negó" : null].filter(Boolean).join(" · ") };
      } catch (e) {
        if (signal?.aborted) throw e;
        ultimo = e;
        if (!sinCensura && esSinUso(e instanceof Error ? e.message : String(e))) {
          const otro = await relevo(motor, d.evitar).catch(() => null);
          if (otro && !ruta.slice(0, i + 1).includes(otro.motor)) {
            const posicion = ruta.indexOf(otro.motor);
            if (posicion >= 0) ruta.splice(posicion, 1);
            ruta.splice(i + 1, 0, otro.motor);
          }
        }
        console.warn(`[shady] automático: ${motor} falló, sigo con el siguiente`, e instanceof Error ? e.message : e);
      }
    }
    if (negada) return { ...negada, razon: "todos se negaron" };
    throw ultimo instanceof Error ? ultimo : new ErrorPedido("Ningún modelo pudo responder.");
  }

  return probarMotores();
}
