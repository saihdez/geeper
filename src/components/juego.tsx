"use client";
/**
 * Un juego: jugarlo aquí (aislado, sin acceso a Geeper), grabar partidas para videos, pedir cambios con
 * palabras, arreglar lo que vio la revisión y descargarlo. Los cambios y arreglos van a la cola con toda la
 * tarjeta, como crearlo (lib/juegos.ts).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AvisoDictado, BotonDictar, useDictado } from "./dictado";
import { MOTORES_JUEGO, resumenRevision, TIPOS_JUEGO, type MetaJuego, type MotorJuego } from "@/lib/juegos-texto";
import { etapaSimple, explicarError } from "@/lib/textos";
import { Aviso, AvisoTarjeta, Barra, Cargando, LineaFalta, faltanConGuardar, fecha, haceCuanto, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import { enMarcha, NOMBRE_ESTADO_JUEGO, type Falta, type TrabajoJuego } from "./juegos";
import { ruta } from "@/lib/web";

interface Grabacion { nombre: string; bytes: number; cuando: string }
interface Datos { juego: MetaJuego; grabaciones: Grabacion[]; trabajos: TrabajoJuego[]; falta: Falta[] }

const QUE_HACE: Record<string, string> = {
  "juego.crear": "Creando el juego",
  "juego.cambiar": "Haciendo tu cambio",
  "juego.arreglar": "Arreglando el juego",
};

export function Juego({ id }: { id: string }) {
  const { datos, error, recargar } = useSondeo<Datos>(`/api/juegos/${id}`, (d) => (d?.trabajos.some(enMarcha) ? 3000 : 30_000), ["trabajos"]);
  const [msg, setMsg] = useState<{ tipo: "error" | "ok"; texto: string } | null>(null);
  const [version, setVersion] = useState(0);
  const router = useRouter();

  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <Cargando>Abriendo el juego…</Cargando>;
  const { juego, grabaciones, trabajos, falta } = datos;
  const activo = trabajos.find(enMarcha) ?? null;
  const ultimo = trabajos[0] ?? null;
  const jugable = juego.estado === "listo" || juego.estado === "con-problemas";

  async function accion(cuerpo: unknown, ok: string) {
    setMsg(null);
    try {
      await postJson(`/api/juegos/${id}`, cuerpo);
      setMsg({ tipo: "ok", texto: ok });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
    await recargar();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href="/juegos" className="text-sm text-tenue hover:underline">← Juegos</Link>
        <Titulo juego={juego} alGuardar={(titulo) => accion({ accion: "renombrar", titulo }, "Nombre guardado.")} />
        <p className="text-sm text-tenue">
          {NOMBRE_ESTADO_JUEGO[juego.estado] ?? juego.estado}
          {juego.tipo && TIPOS_JUEGO[juego.tipo] ? ` · ${TIPOS_JUEGO[juego.tipo]}` : ""} · hecho con «{MOTORES_JUEGO[juego.motor].nombre}» · cambiado {haceCuanto(juego.actualizado)}
        </p>
      </div>
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

      {activo && (
        <div className="tarjeta space-y-2 p-4">
          <p className="font-medium">{QUE_HACE[activo.tipo] ?? "Trabajando"}{activo.estado === "pendiente" ? " (esperando su turno)" : ""}</p>
          <p className="text-sm text-sky-200" role="status">{etapaSimple(activo.etapa, activo.estado)}</p>
          <Barra valor={activo.progreso} etiqueta="Avance del juego" />
          <p className="text-xs text-tenue">Puedes cerrar esta página: sigue en la fila. Lo detallado está en <Link className="underline" href="/trabajos">Trabajos</Link>.</p>
        </div>
      )}
      {!activo && ultimo && (ultimo.estado === "fallido" || ultimo.estado === "interrumpido") && (
        <Aviso tipo="error">
          {ultimo.estado === "interrumpido"
            ? "Lo último que se pidió quedó a medias (la computadora se apagó o se reinició). Vuelve a pedirlo cuando quieras."
            : explicarError(ultimo.error).simple}
        </Aviso>
      )}

      {jugable && <Jugar id={id} version={version} alReiniciar={() => setVersion((v) => v + 1)} alGuardar={recargar} />}

      {jugable && (
        <section aria-labelledby="titulo-revision" className="max-w-3xl space-y-1">
          <h2 id="titulo-revision" className="font-medium">Revisión</h2>
          <p className="text-sm">{resumenRevision(juego.revision)}</p>
          {!!juego.revision?.errores.length && (
            <details className="text-xs text-tenue">
              <summary className="cursor-pointer">Ver lo que vio</summary>
              <ul className="mt-1 list-disc pl-5">{juego.revision.errores.map((e) => <li key={e} className="break-words">{e}</li>)}</ul>
            </details>
          )}
        </section>
      )}

      {grabaciones.length > 0 && <Grabaciones id={id} grabaciones={grabaciones} alBorrar={(nombre) => accion({ accion: "borrar-grabacion", nombre }, "Partida borrada.")} />}

      {!activo && (
        <PedirCambio
          juego={juego} falta={falta}
          alCambiar={(cambio, motor) => accion({ accion: "cambiar", cambio, motor }, "Listo, tu cambio quedó en la fila.")}
          alArreglar={juego.estado === "con-problemas" ? () => accion({ accion: "arreglar" }, "Listo, quedó en la fila para arreglarse.") : null}
        />
      )}

      <section aria-labelledby="titulo-mas" className="max-w-3xl space-y-2">
        <h2 id="titulo-mas" className="font-medium">Más</h2>
        <div className="flex flex-wrap items-center gap-2">
          {jugable && <a className="boton" href={ruta(`/api/juegos/${id}/archivo?que=zip`)}>Descargar el juego (.zip)</a>}
          <BorrarJuego activo={!!activo} alBorrar={async () => {
            try {
              await pedir(`/api/juegos/${id}`, { method: "DELETE" });
              router.push("/juegos");
            } catch (e) {
              setMsg({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
            }
          }} />
        </div>
        {jugable && <p className="text-xs text-tenue">El .zip es una página web completa: súbelo tal cual a itch.io o a cualquier hosting para que otros lo jueguen.</p>}
        <details className="text-sm">
          <summary className="cursor-pointer text-tenue">Lo que pediste</summary>
          <p className="mt-1 whitespace-pre-wrap">{juego.descripcion}</p>
          {juego.cambios.map((c) => <p key={c.cuando} className="mt-1 whitespace-pre-wrap"><span className="text-tenue">{fecha(c.cuando)}:</span> {c.texto}</p>)}
        </details>
      </section>
    </div>
  );
}

function Titulo({ juego, alGuardar }: { juego: MetaJuego; alGuardar: (t: string) => Promise<void> }) {
  const [editando, setEditando] = useState(false);
  const [titulo, setTitulo] = useState(juego.titulo);
  if (!editando) {
    return (
      <div className="flex flex-wrap items-baseline gap-2">
        <h1 className="titulo-pagina">{juego.titulo}</h1>
        <button type="button" className="text-xs text-tenue underline" onClick={() => { setTitulo(juego.titulo); setEditando(true); }}>Cambiar nombre</button>
      </div>
    );
  }
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void alGuardar(titulo).then(() => setEditando(false)); }}>
      <input className="campo w-full max-w-md" aria-label="Nombre del juego" maxLength={80} value={titulo} onChange={(e) => setTitulo(e.target.value)} autoFocus />
      <button type="submit" className="boton boton-primario" disabled={!titulo.trim()}>Guardar</button>
      <button type="button" className="boton" onClick={() => setEditando(false)}>Cancelar</button>
    </form>
  );
}

type EstadoGrabacion = { fase: "quieto" } | { fase: "grabando"; desde: number } | { fase: "guardando" } | { fase: "error"; texto: string } | { fase: "hecho" };

/** El juego en un marco aislado y la grabación de partidas (el juego graba su lienzo y avisa por mensajes). */
function Jugar({ id, version, alReiniciar, alGuardar }: { id: string; version: number; alReiniciar: () => void; alGuardar: () => Promise<void> }) {
  const marco = useRef<HTMLIFrameElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const [listo, setListo] = useState(false);
  const [g, setG] = useState<EstadoGrabacion>({ fase: "quieto" });
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    const alMensaje = async (e: MessageEvent) => {
      if (e.source !== marco.current?.contentWindow) return;
      const d = e.data as { geeper?: boolean; estado?: string; video?: Blob };
      if (!d || d.geeper !== true) return;
      if (d.estado === "listo") setListo(true);
      else if (d.estado === "grabando") setG({ fase: "grabando", desde: Date.now() });
      else if (d.estado === "no-se-puede") setG({ fase: "error", texto: "Este juego no se deja grabar desde aquí (no dibuja en un lienzo). Puedes grabar la pantalla con otro programa." });
      else if (d.estado === "grabado" && d.video instanceof Blob) {
        setG({ fase: "guardando" });
        try {
          const r = await fetch(`/api/juegos/${id}/grabacion`, { method: "POST", headers: { "content-type": "video/webm" }, body: d.video });
          if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo guardar la partida.");
          setG({ fase: "hecho" });
          await alGuardar();
        } catch (err) {
          setG({ fase: "error", texto: err instanceof Error ? err.message : String(err) });
        }
      }
    };
    const oyente = (e: MessageEvent) => void alMensaje(e);
    window.addEventListener("message", oyente);
    return () => window.removeEventListener("message", oyente);
  }, [id, alGuardar]);

  useEffect(() => {
    if (g.fase !== "grabando") return;
    const t = setInterval(() => setAhora(Date.now()), 500);
    return () => clearInterval(t);
  }, [g.fase]);

  const pedirAlJuego = (pide: "grabar" | "parar") => {
    marco.current?.contentWindow?.postMessage({ geeper: true, pide }, "*");
    marco.current?.focus();
  };
  const segundos = g.fase === "grabando" ? Math.max(0, Math.floor((ahora - g.desde) / 1000)) : 0;

  return (
    <section aria-labelledby="titulo-jugar" className="space-y-2">
      <h2 id="titulo-jugar" className="font-medium">Jugar</h2>
      <div ref={caja} className="relative w-full max-w-5xl overflow-hidden rounded border border-borde bg-black" style={{ aspectRatio: "16 / 9" }}>
        <iframe
          key={version}
          ref={marco}
          title="El juego"
          src={ruta(`/api/juegos/${id}/jugar/index.html?v=${version}`)}
          sandbox="allow-scripts allow-pointer-lock"
          className="h-full w-full"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton" onClick={() => { setListo(false); setG({ fase: "quieto" }); alReiniciar(); }}>Empezar de nuevo</button>
        <button type="button" className="boton" onClick={() => void caja.current?.requestFullscreen?.()}>Pantalla completa</button>
        {g.fase === "grabando" ? (
          <button type="button" className="boton boton-primario" onClick={() => pedirAlJuego("parar")}>
            <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-red-500" />
            Parar y guardar ({Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, "0")})
          </button>
        ) : (
          <button type="button" className="boton" disabled={!listo || g.fase === "guardando"} onClick={() => pedirAlJuego("grabar")}>Grabar una partida</button>
        )}
      </div>
      <p className="text-xs text-tenue">Haz clic en el juego para usar el teclado. «Grabar una partida» graba lo que pasa en el juego, con su sonido, mientras juegas.</p>
      {g.fase === "guardando" && <p className="text-sm text-tenue" role="status">Guardando la partida en video…</p>}
      {g.fase === "hecho" && <Aviso tipo="ok">Partida guardada. Está abajo, en «Partidas grabadas».</Aviso>}
      {g.fase === "error" && <Aviso tipo="error">{g.texto}</Aviso>}
    </section>
  );
}

function Grabaciones({ id, grabaciones, alBorrar }: { id: string; grabaciones: Grabacion[]; alBorrar: (nombre: string) => Promise<void> }) {
  const url = (n: string, descargar = false) => `/api/juegos/${id}/archivo?que=grabacion&nombre=${encodeURIComponent(n)}${descargar ? "&descargar=1" : ""}`;
  return (
    <section aria-labelledby="titulo-partidas" className="space-y-2">
      <h2 id="titulo-partidas" className="font-medium">Partidas grabadas</h2>
      <p className="max-w-3xl text-xs text-tenue">
        Para ponerla en un video: descárgala y, en el editor del video, usa «Reemplazar clip…» en la escena donde quieras que aparezca.
      </p>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {grabaciones.map((g) => (
          <li key={g.nombre} className="tarjeta space-y-2 p-3">
            <video src={url(g.nombre)} controls preload="metadata" className="w-full rounded bg-black" aria-label={`Partida del ${fecha(g.cuando)}`} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-tenue">{fecha(g.cuando)} · {(g.bytes / 1024 ** 2).toFixed(1)} MB</span>
              <a className="boton ml-auto" href={url(g.nombre, true)}>Descargar</a>
              <button type="button" className="boton" onClick={() => void alBorrar(g.nombre)}>Borrar</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PedirCambio({ juego, falta, alCambiar, alArreglar }: {
  juego: MetaJuego;
  falta: Falta[];
  alCambiar: (cambio: string, motor: MotorJuego) => Promise<void>;
  alArreglar: (() => Promise<void>) | null;
}) {
  const [cambio, setCambio] = useState("");
  const campoCambio = useRef<HTMLTextAreaElement>(null);
  const voz = useDictado({ valor: cambio, cambiar: setCambio, campo: campoCambio, max: 2000 });
  const [motor, setMotor] = useState<MotorJuego>(juego.motor);
  const guarde = useGuardeAntes();
  const bloqueos = falta.map((f) => f.que);
  const faltanCambio = faltanConGuardar(guarde, [...bloqueos, ...(cambio.trim().length < 5 ? ["decir qué cambiar"] : [])]);
  const faltanArreglo = faltanConGuardar(guarde, bloqueos);
  const nuevo = juego.estado === "nuevo" || juego.estado === "fallido";

  return (
    <section aria-labelledby="titulo-cambio" className="tarjeta space-y-3 p-4">
      <h2 id="titulo-cambio" className="font-medium">{nuevo ? "Volver a intentarlo" : "Pedir un cambio"}</h2>
      {nuevo ? (
        <p className="text-sm text-tenue">El juego no llegó a quedar. Puedes pedirlo otra vez con más detalle: qué se ve, cómo se juega y cómo se gana.</p>
      ) : (
        <p className="text-sm text-tenue">Dilo como se lo dirías a una persona: «que el personaje salte más alto», «agrega un segundo nivel en la nieve», «la música más alegre».</p>
      )}
      <label className="block text-sm">
        {nuevo ? "Cómo debería ser" : "¿Qué cambio quieres?"}
        <textarea ref={campoCambio} className="campo mt-1 w-full" rows={3} maxLength={2000} value={cambio} onChange={(e) => setCambio(e.target.value)} />
      </label>
      <AvisoDictado aviso={voz.aviso} className="-mt-2" />
      <label className="flex items-center gap-2 text-sm">
        Hacerlo con
        <select className="campo" value={motor} onChange={(e) => setMotor(e.target.value as MotorJuego)}>
          {(Object.keys(MOTORES_JUEGO) as MotorJuego[]).map((m) => <option key={m} value={m}>{MOTORES_JUEGO[m].nombre}</option>)}
        </select>
      </label>
      <AvisoTarjeta g={guarde}>Un cambio puede dejar la tarjeta ocupada hasta una hora, según lo que pidas.</AvisoTarjeta>
      <div className="flex flex-wrap items-center gap-2">
        <BotonDictar {...voz.boton} />
        <button type="button" className="boton boton-primario" disabled={faltanCambio.length > 0}
          aria-describedby={faltanCambio.length ? guarde.idFalta : undefined}
          onClick={() => void alCambiar(cambio, motor).then(() => setCambio(""))}>
          {nuevo ? "Intentarlo otra vez" : "Hacer el cambio"}
        </button>
        {alArreglar && (
          <button type="button" className="boton" disabled={faltanArreglo.length > 0}
            aria-describedby={faltanArreglo.length ? guarde.idFalta : undefined}
            onClick={() => void alArreglar()}>
            Arréglalo (lo que vio la revisión)
          </button>
        )}
      </div>
      <LineaFalta id={guarde.idFalta} faltan={faltanCambio} />
    </section>
  );
}

function BorrarJuego({ activo, alBorrar }: { activo: boolean; alBorrar: () => Promise<void> }) {
  const [seguro, setSeguro] = useState(false);
  if (!seguro) return <button type="button" className="boton" disabled={activo} onClick={() => setSeguro(true)}>Borrar el juego</button>;
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      ¿Borrar el juego y sus partidas grabadas? No se puede deshacer.
      <button type="button" className="boton boton-peligro" onClick={() => void alBorrar()}>Sí, borrar</button>
      <button type="button" className="boton" onClick={() => setSeguro(false)}>No</button>
    </span>
  );
}
