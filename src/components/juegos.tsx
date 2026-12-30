"use client";
/**
 * «Juegos»: describes un juego con tus palabras y Geeper lo programa, dibuja y prueba en esta computadora
 * (OpenGame con la IA local; servicios/juegos.ts). Aquí: preparar lo que falta, crear y la lista de juegos.
 */
import { Vacio } from "./vacio";
import { valoresPara } from "@/lib/presets";
import { usePerfil } from "./use-perfil";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { MOTORES_JUEGO, type MotorJuego } from "@/lib/juegos-texto";
import { libre } from "@/i18n/escenas";
import { useEtapaSimple, useFraseServidor } from "@/i18n/textos";
import { JuegosInstalados } from "./juegos-pc";
import { useDeNegocio } from "./de-negocio";
import { Aviso, AvisoTarjeta, Barra, Cargando, LineaFalta, faltanConGuardar, haceCuanto, postJson, useGuardeAntes, useSondeo } from "./comun";
import { VerEnBiblioteca } from "./ver-en-biblioteca";
import { mostrarLugar, Secciones, usePaginado } from "./ventanas";

export interface Falta { que: string; instalable: boolean }
export interface TrabajoJuego {
  id: string; tipo: string; estado: string; etapa: string; progreso: number; error: string | null; creado: string;
  payload: { juego?: string; cambio?: string } | null;
}
interface FilaJuego {
  negocioId?: string | null;
  id: string; titulo: string; descripcion: string; estado: string; motor: MotorJuego; actualizado: string;
  portada: boolean; jugable: boolean; grabaciones: number; tipo: string | null;
}
interface Datos { falta: Falta[]; faltaRapido: Falta[]; juegos: FilaJuego[]; trabajos: TrabajoJuego[] }

export const enMarcha = (t: { estado: string }) => t.estado === "pendiente" || t.estado === "corriendo" || t.estado === "pausado";

/** Ideas para empezar (se pueden cambiar antes de crear): el texto de cada una es «juegos.ideas.<n>». */
const IDEAS = [0, 1, 2, 3] as const;

export function Juegos() {
  const tr = useTranslations("escenas.juegos");
  const fr = useFraseServidor();
  const dic = libre(tr);
  const etapaSimple = useEtapaSimple();
  const { datos, error, recargar } = useSondeo<Datos>("/api/juegos", (d) => (d?.trabajos.some(enMarcha) ? 3000 : 20_000), ["trabajos"]);
  const { visibles, barra, vacio } = useDeNegocio(datos?.juegos);
  const { pagina, botones } = usePaginado(visibles ?? [], [6, 2], "", undefined, "geeper:por-ventana:juegos");
  const [msg, setMsg] = useState<string | null>(null);
  // Lo que se va a crear: lo escribe la persona o llega de una idea sacada de un juego instalado.
  const [descripcion, setDescripcion] = useState("");

  function usarIdea(texto: string) {
    setDescripcion(texto);
    mostrarLugar("#crear-juego");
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
  const titulo = (id?: string) => datos?.juegos.find((j) => j.id === id)?.titulo ?? tr("unJuego");

  function trabajosEnCurso() {
    return (
      activos.length > 0 && (
        <section aria-labelledby="titulo-en-marcha" className="space-y-2">
          <h2 id="titulo-en-marcha" className="font-medium">{tr("haciendose")}</h2>
          <ul className="space-y-2">
            {activos.map((t) => (
              <li key={t.id} className="tarjeta space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Link className="font-medium underline" href={`/juegos/${t.payload?.juego ?? ""}`}>{titulo(t.payload?.juego)}</Link>
                  <span className="ml-auto text-xs text-tenue">{tr("desde", { cuando: haceCuanto(t.creado) })}</span>
                </div>
                <p className="text-xs text-sky-200" role="status">{etapaSimple(t.etapa, t.estado)}</p>
                <Barra valor={t.progreso} etiqueta={tr("avanceDe", { titulo: titulo(t.payload?.juego) })} />
              </li>
            ))}
          </ul>
        </section>
      )
    );
  }

  function juegosCreados() {
    return (
      datos && datos.juegos.length > 0 && (
        <section aria-labelledby="titulo-mis-juegos" className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="titulo-mis-juegos" className="font-medium">{tr("creadosPorTi")}</h2><VerEnBiblioteca categoria="juegos" /></div>
          {barra}
          {vacio}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pagina.map((j) => (
              <li key={j.id} className="tarjeta flex flex-col overflow-hidden">
                <Link href={`/juegos/${j.id}`} className="block aspect-video bg-black/40">
                  {j.portada
                    // eslint-disable-next-line @next/next/no-img-element -- captura local
                    ? <img src={`/api/juegos/${j.id}/archivo?que=portada&v=${encodeURIComponent(j.actualizado)}`} alt={tr("capturaDe", { titulo: j.titulo })} className="h-full w-full object-contain" />
                    : <span className="flex h-full items-center justify-center text-sm text-tenue">{tr("sinCaptura")}</span>}
                </Link>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <Link href={`/juegos/${j.id}`} className="font-medium hover:underline">{j.titulo}</Link>
                  <p className="text-xs text-tenue">
                    {dic.tiene(`estado.${j.estado}`) ? dic(`estado.${j.estado}`) : j.estado}
                    {j.tipo && dic.tiene(`tipo.${j.tipo}`) ? ` · ${dic(`tipo.${j.tipo}`)}` : ""}
                    {j.grabaciones ? ` · ${tr("grabadas", { n: j.grabaciones })}` : ""}
                  </p>
                  <p className="mt-auto text-xs text-tenue">{tr("cambiado", { cuando: haceCuanto(j.actualizado) })}</p>
                  {j.jugable && <Link href={`/juegos/${j.id}`} className="boton mt-1 self-start text-sm">{tr("jugar")}</Link>}
                </div>
              </li>
            ))}
          </ul>
          {botones}
        </section>
      )
    );
  }

  return (
    <div className="space-y-3 lg:space-y-6">
      <div>
        <h1 className="titulo-pagina">{tr("titulo")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue max-sm:hidden">
          {tr("intro")}
        </p>
        <p className="mt-2 text-sm max-sm:mt-1 max-sm:text-xs">
          {tr.rich("ps2", { a: (c) => <Link className="underline" href="/juegos/consola">{c}</Link> })}
        </p>
        <p className="mt-1 text-sm max-sm:text-xs">
          {tr.rich("pc", { a: (c) => <Link className="underline" href="/juegos/pc">{c}</Link> })}
        </p>
      </div>
      {error && <Aviso tipo="error">{tr("errorLista", { error })}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {!datos && !error && <Cargando>{tr("cargando")}</Cargando>}

      {datos && aMano.length > 0 && (
        <Aviso tipo="alerta">
          <p className="font-medium">{tr("faltaEsto")}</p>
          <ul className="mt-1 list-disc pl-5">{aMano.map((f) => <li key={f.que}>{fr(f.que)}</li>)}</ul>
        </Aviso>
      )}

      {datos && (
        <Secciones grupo="juegos" etiqueta={tr("titulo")} items={[
          !aMano.length && { id: "crear", titulo: tr("crearNuevo"), contenido: (
            <>
              {instalables.length > 0 && (
        <div className="tarjeta space-y-2 p-4">
          <p>{tr("preparar")}</p>
          {preparando
            ? <p className="text-sm text-tenue" role="status">{tr("preparando")}</p>
            : <button type="button" className="boton boton-primario" onClick={() => void preparar()}>{tr("prepararBoton")}</button>}
        </div>
      )}
              {!datos.falta.length && <CrearJuego faltaRapido={datos.faltaRapido} alCrear={recargar} descripcion={descripcion} setDescripcion={setDescripcion} />}
            </>
          ) },
          { id: "mios", titulo: tr("creadosPorTi"), aviso: activos.length > 0, contenido: (
            <>
              {trabajosEnCurso()}
              {juegosCreados()}
              {!datos.juegos.length && <Vacio dibujo="keyboard" texto={tr("vacio")} ejemplo={tr("vacioEjemplo")} />}
            </>
          ) },
          { id: "instalados", titulo: tr("instalados"), contenido: <JuegosInstalados alElegirIdea={!datos.falta.length ? usarIdea : undefined} /> },
        ]} />
      )}
    </div>
  );
}

function CrearJuego({ faltaRapido, alCrear, descripcion, setDescripcion }: {
  faltaRapido: Falta[]; alCrear: () => Promise<void>; descripcion: string; setDescripcion: (texto: string) => void;
}) {
  const tr = useTranslations("escenas.juegos");
  const fr = useFraseServidor();
  const { perfil } = usePerfil();
  const ideas = perfil ? valoresPara(perfil, "juegos").plantillas : IDEAS.slice(0, 3).map((n) => tr(`ideas.${n}`));
  const [motor, setMotor] = useState<MotorJuego>("calidad");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creado, setCreado] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  const corta = descripcion.trim().length < 15;
  const faltan = faltanConGuardar(guarde, corta ? [tr("faltaContar")] : []);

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
    <section id="crear-juego" aria-labelledby="titulo-crear" className="tarjeta space-y-3 p-4 max-sm:space-y-2 max-sm:p-3">
      <h2 id="titulo-crear" className="font-medium max-sm:sr-only">{tr("crearTitulo")}</h2>
      <label className="block text-sm">
        {tr("comoEs")}
        <textarea className="campo mt-1 w-full max-sm:h-20" rows={4} maxLength={3000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
          placeholder={tr("ejemplo")} />
      </label>
      <div className="space-y-1">
        <p className="text-xs text-tenue max-sm:sr-only">{tr("sinIdeas")}</p>
        <ul className="flex flex-wrap gap-2">
          {ideas.map((i) => (
            <li key={i}><button type="button" className="boton text-xs" onClick={() => setDescripcion(i)}>{i.split(/[.:]/)[0]}</button></li>
          ))}
        </ul>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm">{tr("comoLoHago")}</legend>
        {(Object.keys(MOTORES_JUEGO) as MotorJuego[]).map((m) => {
          const apagado = m === "rapido" && faltaRapido.length > 0;
          return (
            <label key={m} className={`flex items-start gap-2 text-sm ${apagado ? "opacity-60" : ""}`}>
              <input type="radio" name="motor-juego" value={m} checked={motor === m} disabled={apagado} onChange={() => setMotor(m)} className="mt-1" />
              <span>
                <strong>{tr(`motor.${m}.nombre`)}</strong>{m === "calidad" ? ` ${tr("recomendado")}` : ""}<span className="max-sm:hidden">: {tr(`motor.${m}.descripcion`)}</span>
                {apagado && <span className="block text-xs text-amber-300">{fr(faltaRapido[0]!.que)}</span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      <AvisoTarjeta g={guarde}>
        {tr("avisoTarjeta")}
      </AvisoTarjeta>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton boton-primario" disabled={enviando || faltan.length > 0}
          aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void crear()}>
          {enviando ? tr("enviando") : tr("crearBoton")}
        </button>
        <span className="text-xs text-tenue">{tr("loHaceLaIa")}</span>
      </div>
      <LineaFalta id={guarde.idFalta} faltan={faltan} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {creado && <Aviso tipo="ok">{tr.rich("creado", { a: (c) => <Link className="underline" href={`/juegos/${creado}`}>{c}</Link> })}</Aviso>}
    </section>
  );
}
