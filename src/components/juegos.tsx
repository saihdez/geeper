"use client";
/**
 * «Juegos»: describes un juego con tus palabras y Geeper lo programa, dibuja y prueba en esta computadora
 * (OpenGame con la IA local; lib/juegos.ts). Aquí: preparar lo que falta, crear y la lista de juegos.
 */
import { Vacio } from "./vacio";
import { valoresPara } from "@/lib/presets";
import { usePerfil } from "./use-perfil";
import Link from "next/link";
import { useState } from "react";
import { MOTORES_JUEGO, TIPOS_JUEGO, type MotorJuego } from "@/lib/juegos-texto";
import { etapaSimple } from "@/lib/textos";
import { JuegosInstalados } from "./juegos-pc";
import { Aviso, AvisoTarjeta, Barra, Cargando, LineaFalta, faltanConGuardar, haceCuanto, postJson, useGuardeAntes, useSondeo } from "./comun";
import { VerEnBiblioteca } from "./ver-en-biblioteca";

export interface Falta { que: string; instalable: boolean }
export interface TrabajoJuego {
  id: string; tipo: string; estado: string; etapa: string; progreso: number; error: string | null; creado: string;
  payload: { juego?: string; cambio?: string } | null;
}
interface FilaJuego {
  id: string; titulo: string; descripcion: string; estado: string; motor: MotorJuego; actualizado: string;
  portada: boolean; jugable: boolean; grabaciones: number; tipo: string | null;
}
interface Datos { falta: Falta[]; faltaRapido: Falta[]; juegos: FilaJuego[]; trabajos: TrabajoJuego[] }

export const enMarcha = (t: { estado: string }) => t.estado === "pendiente" || t.estado === "corriendo" || t.estado === "pausado";

/** Ideas para empezar (se pueden cambiar antes de crear). */
const IDEAS = [
  "Un gato astronauta salta entre planetas flotantes y junta estrellas. Si cae al vacío pierde una vida; con 3 estrellas se abre la puerta al siguiente nivel.",
  "Defiende una panadería de una invasión de hormigas: pones panaderos que lanzan pan por el camino. Cada ronda llegan más hormigas y más rápidas.",
  "Preguntas de sumas y restas para niños de primaria: cada respuesta correcta hace avanzar un cohete hacia la Luna; tres errores y se acaba la partida.",
  "Una nave esquiva asteroides y dispara. Cada 30 segundos aparece un jefe más difícil. Estilo pixel art de los 90, con colores neón.",
];

export const NOMBRE_ESTADO_JUEGO: Record<string, string> = {
  nuevo: "Todavía no se hizo",
  listo: "Listo para jugar",
  "con-problemas": "Se juega, con detalles",
  fallido: "No salió",
};

export function Juegos() {
  const { datos, error, recargar } = useSondeo<Datos>("/api/juegos", (d) => (d?.trabajos.some(enMarcha) ? 3000 : 20_000), ["trabajos"]);
  const [msg, setMsg] = useState<string | null>(null);
  // Lo que se va a crear: lo escribe la persona o llega de una idea sacada de un juego instalado.
  const [descripcion, setDescripcion] = useState("");

  function usarIdea(texto: string) {
    setDescripcion(texto);
    document.getElementById("crear-juego")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function preparar() {
    setMsg(null);
    try {
      await postJson("/api/juegos", { accion: "instalar" });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  const instalables = datos?.falta.filter((f) => f.instalable) ?? [];
  const aMano = datos?.falta.filter((f) => !f.instalable) ?? [];
  const preparando = datos?.trabajos.some((t) => t.tipo === "juego.instalar" && enMarcha(t));
  const activos = datos?.trabajos.filter((t) => t.tipo !== "juego.instalar" && enMarcha(t)) ?? [];
  const titulo = (id?: string) => datos?.juegos.find((j) => j.id === id)?.titulo ?? "un juego";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">Juegos</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          Tu biblioteca: los juegos que creaste con Geeper y los que tienes instalados en esta computadora. Cuenta con tus palabras
          el juego que imaginas y Geeper lo programa, dibuja a sus personajes y lo prueba; después lo juegas aquí, grabas partidas
          para tus videos o lo descargas.
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a className="underline" href="#titulo-mis-juegos">Creados por ti</a>
          <a className="underline" href="#titulo-instalados">Instalados</a>
          <a className="underline" href="#crear-juego">Crear uno nuevo</a>
        </p>
        <p className="mt-2 text-sm">
          ¿Tienes un juego de PlayStation 2? <Link className="underline" href="/juegos/consola">Saca sus texturas y sonidos o cámbialos por los tuyos</Link>.
        </p>
        <p className="mt-1 text-sm">
          ¿Juegas en esta computadora? <Link className="underline" href="/juegos/pc">Haz que la cámara de tus juegos responda más rápido</Link>.
        </p>
      </div>
      {error && <Aviso tipo="error">No se pudo leer la lista: {error}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {!datos && !error && <Cargando>Cargando tus juegos…</Cargando>}

      {datos && aMano.length > 0 && (
        <Aviso tipo="alerta">
          <p className="font-medium">Para crear juegos falta esto:</p>
          <ul className="mt-1 list-disc pl-5">{aMano.map((f) => <li key={f.que}>{f.que}</li>)}</ul>
        </Aviso>
      )}

      {datos && instalables.length > 0 && (
        <div className="tarjeta space-y-2 p-4">
          <p>Para empezar, Geeper tiene que preparar el creador de juegos (unos 2 GB, una sola vez). No usa la tarjeta de video.</p>
          {preparando
            ? <p className="text-sm text-tenue" role="status">Preparando… puedes seguir en otra parte; el avance está en Trabajos.</p>
            : <button type="button" className="boton boton-primario" onClick={() => void preparar()}>Preparar Juegos</button>}
        </div>
      )}

      {datos && !datos.falta.length && <CrearJuego faltaRapido={datos.faltaRapido} alCrear={recargar} descripcion={descripcion} setDescripcion={setDescripcion} />}

      {activos.length > 0 && (
        <section aria-labelledby="titulo-en-marcha" className="space-y-2">
          <h2 id="titulo-en-marcha" className="font-medium">Haciéndose ahora</h2>
          <ul className="space-y-2">
            {activos.map((t) => (
              <li key={t.id} className="tarjeta space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Link className="font-medium underline" href={`/juegos/${t.payload?.juego ?? ""}`}>{titulo(t.payload?.juego)}</Link>
                  <span className="ml-auto text-xs text-tenue">desde {haceCuanto(t.creado)}</span>
                </div>
                <p className="text-xs text-sky-200" role="status">{etapaSimple(t.etapa, t.estado)}</p>
                <Barra valor={t.progreso} etiqueta={`Avance de ${titulo(t.payload?.juego)}`} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {datos && datos.juegos.length > 0 && (
        <section aria-labelledby="titulo-mis-juegos" className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="titulo-mis-juegos" className="font-medium">Creados por ti</h2><VerEnBiblioteca categoria="juegos" /></div>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {datos.juegos.map((j) => (
              <li key={j.id} className="tarjeta flex flex-col overflow-hidden">
                <Link href={`/juegos/${j.id}`} className="block aspect-video bg-black/40">
                  {j.portada
                    // eslint-disable-next-line @next/next/no-img-element -- captura local
                    ? <img src={`/api/juegos/${j.id}/archivo?que=portada&v=${encodeURIComponent(j.actualizado)}`} alt={`Captura de «${j.titulo}»`} className="h-full w-full object-contain" />
                    : <span className="flex h-full items-center justify-center text-sm text-tenue">Sin captura todavía</span>}
                </Link>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <Link href={`/juegos/${j.id}`} className="font-medium hover:underline">{j.titulo}</Link>
                  <p className="text-xs text-tenue">
                    {NOMBRE_ESTADO_JUEGO[j.estado] ?? j.estado}
                    {j.tipo && TIPOS_JUEGO[j.tipo] ? ` · ${TIPOS_JUEGO[j.tipo]}` : ""}
                    {j.grabaciones ? ` · ${j.grabaciones} ${j.grabaciones === 1 ? "partida grabada" : "partidas grabadas"}` : ""}
                  </p>
                  <p className="mt-auto text-xs text-tenue">Cambiado {haceCuanto(j.actualizado)}</p>
                  {j.jugable && <Link href={`/juegos/${j.id}`} className="boton mt-1 self-start text-sm">Jugar</Link>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <JuegosInstalados alElegirIdea={datos && !datos.falta.length ? usarIdea : undefined} />
      {datos && !datos.juegos.length && !datos.falta.length && <Vacio texto="Todavía no hay juegos. Crea el primero arriba." ejemplo="Una cafetería hace una trivia sobre su café: cinco preguntas, tres respuestas cada una y el puntaje al final. Se juega en el celular." />}
    </div>
  );
}

function CrearJuego({ faltaRapido, alCrear, descripcion, setDescripcion }: {
  faltaRapido: Falta[]; alCrear: () => Promise<void>; descripcion: string; setDescripcion: (texto: string) => void;
}) {
  const { perfil } = usePerfil();
  const ideas = perfil ? valoresPara(perfil, "juegos").plantillas : IDEAS.slice(0, 3);
  const [motor, setMotor] = useState<MotorJuego>("calidad");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creado, setCreado] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  const corta = descripcion.trim().length < 15;
  const faltan = faltanConGuardar(guarde, corta ? ["contar cómo es el juego"] : []);

  async function crear() {
    setError(null);
    setEnviando(true);
    try {
      const r = await postJson<{ juego: string }>("/api/juegos", { accion: "crear", descripcion, motor });
      setCreado(r.juego);
      setDescripcion("");
      await alCrear();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section id="crear-juego" aria-labelledby="titulo-crear" className="tarjeta space-y-3 p-4">
      <h2 id="titulo-crear" className="font-medium">Crear un minijuego para tu negocio</h2>
      <label className="block text-sm">
        ¿Cómo es tu juego? Cuenta qué haces, contra qué o quién, cómo se gana y cómo se ve.
        <textarea className="campo mt-1 w-full" rows={4} maxLength={3000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Por ejemplo: un perro que corre por la ciudad saltando charcos y juntando huesos…" />
      </label>
      <div className="space-y-1">
        <p className="text-xs text-tenue">¿Sin ideas? Toca una para usarla de base:</p>
        <ul className="flex flex-wrap gap-2">
          {ideas.map((i) => (
            <li key={i}><button type="button" className="boton text-xs" onClick={() => setDescripcion(i)}>{i.split(/[.:]/)[0]}</button></li>
          ))}
        </ul>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm">¿Cómo lo hago?</legend>
        {(Object.keys(MOTORES_JUEGO) as MotorJuego[]).map((m) => {
          const apagado = m === "rapido" && faltaRapido.length > 0;
          return (
            <label key={m} className={`flex items-start gap-2 text-sm ${apagado ? "opacity-60" : ""}`}>
              <input type="radio" name="motor-juego" value={m} checked={motor === m} disabled={apagado} onChange={() => setMotor(m)} className="mt-1" />
              <span>
                <strong>{MOTORES_JUEGO[m].nombre}</strong>{m === "calidad" ? " (recomendado)" : ""}: {MOTORES_JUEGO[m].descripcion}
                {apagado && <span className="block text-xs text-amber-300">{faltaRapido[0]!.que}</span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      <AvisoTarjeta g={guarde}>
        Aquí no son minutos: crear un juego deja la tarjeta ocupada de 1 a 3 horas con «Mejor resultado». Mientras, los demás
        trabajos que usan la tarjeta esperan su turno.
      </AvisoTarjeta>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton boton-primario" disabled={enviando || faltan.length > 0}
          aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void crear()}>
          {enviando ? "Enviando…" : "Crear el juego"}
        </button>
        <span className="text-xs text-tenue">Lo hace la IA de esta computadora; nada sale a internet.</span>
      </div>
      <LineaFalta id={guarde.idFalta} faltan={faltan} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {creado && <Aviso tipo="ok">Listo, quedó en la fila. Puedes seguir el avance aquí o <Link className="underline" href={`/juegos/${creado}`}>abrir el juego</Link>.</Aviso>}
    </section>
  );
}
