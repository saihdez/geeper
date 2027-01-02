"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useDinamico } from "@/i18n/paneles";
import { BuscarLibre } from "./buscar-libre";
import { SONIDOS_MUSICA, type SonidoMusica } from "@/lib/sonido-musica";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, numero, postJson, useGuardeAntes, useSondeo } from "./comun";

interface Datos {
  listo: boolean;
  hayMusica?: boolean;
  actual?: { id: string; nombre: string; animo: string } | null;
  licencia?: string | null;
  /** Un anuncio: sólo música que no pida nombrar al autor. */
  comercial?: boolean;
  /** Cómo suena la música (sonido-musica.ts); null = como es. */
  sonido?: SonidoMusica | null;
  claveMuestra?: string | null;
  sugerido?: string;
  animos?: Record<string, string>;
  canciones?: { id: string; nombre: string; animo: string; segundos: number; muestra: string }[];
  /** La canción creada con IA que suena, si es una de ésas. */
  creada?: { nombre: string; animo: string } | null;
  /** Crear música con ACE-Step (Wan2GP instalado) y cuánto tiene que durar. */
  ia?: { listo: boolean; segundos: number };
  creando?: { id: string; estado: string; etapa: string | null; progreso: number; error: string | null } | null;
}

const INTENSIDADES = ["suave", "marcada"] as const;

/** «Que la imagen siga la música»: apagado de entrada; sin música o sin pulso estable, dice por qué. */
function SeguirMusica({ proyectoId, ocupado, alCambiar }: { proyectoId: string; ocupado: boolean; alCambiar: () => void }) {
  const t = useTranslations("paneles.musica.seguir");
  const { datos, recargar } = useSondeo<{ hayMusica: boolean; conPulso: boolean; intensidad: "suave" | "marcada" | null }>(`/api/proyectos/${proyectoId}/musica`, () => 60_000);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!datos) return null;
  const activa = datos.intensidad;
  const motivo = !datos.hayMusica ? t("primero") : !datos.conPulso ? t("sinRitmo") : null;

  async function fijar(intensidad: "suave" | "marcada" | null) {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/editar`, { edicion: { tipo: "fijarRitmo", intensidad } });
      await recargar();
      alCambiar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(activa)} disabled={ocupado || enviando || (!activa && Boolean(motivo))} onChange={(e) => void fijar(e.target.checked ? "suave" : null)} />
        {t("casilla")}
      </label>
      {motivo && <p className="text-xs text-tenue">{motivo}</p>}
      {activa && (
        <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={t("cuanto")}>
          {INTENSIDADES.map((i) => (
            <button key={i} type="button" role="radio" aria-checked={activa === i} disabled={ocupado || enviando} onClick={() => void fijar(i)}
              className={`rounded-full border px-3 py-1 text-sm ${activa === i ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
              {t(i)}
            </button>
          ))}
          <span className="text-xs text-tenue">{t(`${activa}Ayuda`)}</span>
        </div>
      )}
      {error && <p className="text-xs text-amber-200">{error}</p>}
    </div>
  );
}

/**
 * «Cómo suena la música»: se toca un sonido, se escucha con la canción del video y recién ahí se pone. Tocar
 * no guarda nada, para poder comparar sin llenar el historial de versiones.
 */
function SonidoDeMusica({ proyectoId, actual, clave, ocupado, alCambiar }: { proyectoId: string; actual: SonidoMusica | null; clave: string; ocupado: boolean; alCambiar: () => Promise<void> }) {
  const t = useTranslations("paneles.musica.sonido");
  const [elegido, setElegido] = useState<SonidoMusica | null>(actual);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const nombre = (s: SonidoMusica | null) => t(s ?? "original");

  async function poner() {
    setEnviando(true);
    setMsg(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/editar`, { edicion: { tipo: "fijarSonidoMusica", sonido: elegido } });
      await alCambiar();
      setMsg({ tipo: "ok", texto: t("listo") });
    } catch (e) {
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2">
      <p id="titulo-sonido-musica" className="etiqueta">{t("titulo")}</p>
      <div className="flex flex-wrap gap-1" role="group" aria-labelledby="titulo-sonido-musica">
        {[null, ...SONIDOS_MUSICA].map((s) => (
          <button key={s ?? "original"} type="button" aria-pressed={elegido === s} onClick={() => { setElegido(s); setMsg(null); }}
            className={`rounded-full border px-3 py-1 text-sm ${elegido === s ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
            {nombre(s)}{s === actual ? t("puesto") : ""}
          </button>
        ))}
      </div>
      <p className="text-sm text-tenue" role="status">{t(`${elegido ?? "original"}Ayuda`)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <audio key={`${clave}-${elegido}`} controls preload="none" className="h-9 w-full max-w-64" aria-label={t("escuchar", { nombre: nombre(elegido) })}
          src={`/api/proyectos/${proyectoId}/musica/muestra?v=${encodeURIComponent(clave)}${elegido ? `&sonido=${elegido}` : ""}`} />
        {elegido !== actual && (
          <button type="button" className="boton" disabled={ocupado || enviando} onClick={() => void poner()}>
            {enviando ? t("guardando") : elegido ? t("usar") : t("dejar")}
          </button>
        )}
      </div>
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
    </div>
  );
}

/**
 * Música del video en 2 pasos: qué ánimo (viene marcado el que encaja con el tema) y qué canción,
 * escuchándolas antes. Son las canciones libres que vienen con Geeper (CC0): entran al instante, sin
 * tarjeta de video, y se pueden usar en videos con fines comerciales. Si ninguna convence, un tercer paso
 * crea una canción del ánimo elegido y del largo del video (ACE-Step, en esta computadora).
 */
export function PanelMusica({ proyectoId, ocupado, alCambiar }: { proyectoId: string; ocupado: boolean; alCambiar: () => void }) {
  const t = useTranslations("paneles.musica");
  const tp = useTranslations("paneles.comun");
  const tl = useTranslations("mediosLibres");
  const dinamico = useDinamico("musica");
  const nombreAnimo = (id: string, reserva: string) => dinamico(`animos.${id}`, reserva);
  // Mientras se crea una canción, se mira seguido para mostrar el avance y ponerla al terminar.
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/musica-libre`, (d) => (d?.creando && d.creando.estado !== "fallido" ? 3000 : 60_000));
  const [descripcion, setDescripcion] = useState("");
  // Al terminar de crearse, el editor recarga una vez para que «En vivo» suene con la canción nueva.
  const creadaVista = useRef<string | null | undefined>(undefined);
  const creadaAhora = datos?.creada?.nombre ?? null;
  useEffect(() => {
    if (creadaVista.current !== undefined && creadaAhora && creadaAhora !== creadaVista.current) alCambiar();
    if (datos) creadaVista.current = creadaAhora;
  }, [creadaAhora, datos, alCambiar]);
  const guarde = useGuardeAntes();
  // Hasta que la persona toque otro, se ve el ánimo de la canción que suena o el que sugiere el tema.
  const [elegido, setAnimo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  if (!datos?.listo || !datos.canciones?.length || !datos.animos) return null;
  const animo = elegido ?? datos.actual?.animo ?? datos.sugerido ?? "upbeat";

  async function enviar(cuerpo: { cancion: string } | { quitar: true }, ok: string) {
    setEnviando(true);
    setMsg(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/musica-libre`, cuerpo);
      setMsg({ tipo: "ok", texto: ok });
      await recargar();
      alCambiar();
    } catch (e) {
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  async function crear() {
    setEnviando(true);
    setMsg(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/musica-ia`, { animo, descripcion: descripcion.trim() || undefined });
      setMsg({ tipo: "ok", texto: t("creando") });
      await recargar();
    } catch (e) {
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  const creandoAhora = !!datos.creando && datos.creando.estado !== "fallido";
  const faltaCrear = faltanConGuardar(guarde);
  const canciones = datos.canciones.filter((c) => c.animo === animo);

  const { animos } = datos;
  const cabeceraMusica = function () {
    const suena = datos.creada
      ? t("suenaCreada", { nombre: datos.creada.nombre })
      : datos.actual
      ? t("suenaActual", { nombre: datos.actual.nombre, animo: nombreAnimo(datos.actual.animo, animos[datos.actual.animo] ?? datos.actual.animo).toLowerCase() })
      : datos.hayMusica
        ? t("suenaEstilo")
        : t("sinMusica");
    return (
      <div>
        <h2 id="titulo-musica" className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("licenciaAqui", { suena })}</p>
        {datos.hayMusica && !datos.actual && datos.licencia && /desconocid|revisar/i.test(datos.licencia) && (
          <p className="mt-1 text-sm text-amber-200">{t("licenciaDudosa")}</p>
        )}
      </div>
    );
  };

  const selectorCancion = function () {
    return (
      <div className="space-y-1">
        <p className="etiqueta">{t("paso2")}</p>
        <ul className="space-y-2">
          {canciones.map((c) => {
            const es = datos.actual?.id === c.id;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-36 text-sm">{c.nombre} <span className="text-tenue">· {t("duracion", { s: numero(c.segundos, 0) })}</span></span>
                <audio controls preload="none" src={c.muestra} className="h-7 max-w-56" aria-label={t("escuchar", { nombre: c.nombre })} />
                {es
                  ? <span className="text-sm text-emerald-300">{t("esLaQueSuena")}</span>
                  : <button type="button" className="boton" disabled={ocupado || enviando}
                      onClick={() => void enviar({ cancion: c.id }, t("listoSuena", { nombre: c.nombre }))}>
                      {t("usarEsta")}
                    </button>}
              </li>
            );
          })}
        </ul>
        <BuscarLibre tipo="audio" uso="musica" texto={tl("enVideo")} usar={tl("usarMusica")} ocupado={ocupado || enviando} sinCredito={datos.comercial}
          elegir={async (m) => {
            await postJson(`/api/proyectos/${proyectoId}/medios-libres`, { busqueda: m.busqueda, medio: m.id, musica: true });
            setMsg({ tipo: "ok", texto: tl("musicaPuesta", { titulo: m.titulo || tl("sinTitulo") }) });
            await recargar();
            alCambiar();
          }} />
      </div>
    );
  };

  const crearMusica = function () {
    return (
      datos.ia?.listo && (
        <div className="space-y-2 rounded-lg border border-borde p-3">
          <p className="etiqueta">{t("paso3")}</p>
          <p className="text-sm text-tenue">{t("crearAyuda", { animo: nombreAnimo(animo, animos[animo] ?? animo).toLowerCase(), segundos: numero(datos.ia.segundos, 0) })}</p>
          {creandoAhora ? (
            <div className="space-y-1" role="status">
              <p className="text-sm">{datos.creando!.etapa ?? t("enFila")}</p>
              <Barra valor={datos.creando!.progreso} etiqueta={t("avance")} />
            </div>
          ) : (
            <>
              <label className="block space-y-1 text-sm" htmlFor="musica-descripcion">
                <span className="text-tenue">{t("imaginas")}</span>
                <input id="musica-descripcion" className="campo" maxLength={300} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
                  placeholder={t("ejemplo")} />
              </label>
              <AvisoTarjeta g={guarde} />
              <div className="space-y-1">
                <SelectorModelo tarea="musica" />
                <button type="button" className="boton boton-primario" disabled={ocupado || enviando || faltaCrear.length > 0}
                  aria-describedby={faltaCrear.length ? guarde.idFalta : undefined} onClick={() => void crear()}>
                  {enviando ? tp("enviando") : datos.creada ? t("crearOtra") : t("crearCancion")}
                </button>
                <LineaFalta id={guarde.idFalta} faltan={faltaCrear} />
              </div>
              {datos.creando?.estado === "fallido" && <Aviso tipo="error">{t("fallo", { error: datos.creando.error || t("falloSinMotivo") })}</Aviso>}
            </>
          )}
        </div>
      )
    );
  };

  const quitarMusica = function () {
    return (
      datos.hayMusica && (
        <button type="button" className="boton" disabled={ocupado || enviando}
          onClick={() => { if (confirm(t("confirmarQuitar"))) void enviar({ quitar: true }, t("quitada")); }}>
          {t("quitar")}
        </button>
      )
    );
  };

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="titulo-musica">
      {cabeceraMusica()}

      <div className="space-y-1">
        <p className="etiqueta">{t("paso1")}</p>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("animoMusica")}>
          {Object.entries(animos).map(([id, reserva]) => (
            <button key={id} type="button" aria-pressed={animo === id} onClick={() => setAnimo(id)}
              className={`rounded-full border px-3 py-1 text-sm ${animo === id ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
              {nombreAnimo(id, reserva)}{id === datos.sugerido ? t("recomendado") : ""}
            </button>
          ))}
        </div>
      </div>

      {selectorCancion()}

      <SeguirMusica key={`${datos.actual?.id ?? ""}-${datos.creada?.nombre ?? ""}-${datos.hayMusica}`} proyectoId={proyectoId} ocupado={ocupado || enviando} alCambiar={alCambiar} />

      {datos.hayMusica && datos.claveMuestra && (
        <SonidoDeMusica key={datos.claveMuestra} proyectoId={proyectoId} actual={datos.sonido ?? null} clave={datos.claveMuestra} ocupado={ocupado || enviando}
          alCambiar={async () => { await recargar(); alCambiar(); }} />
      )}

      {crearMusica()}

      {quitarMusica()}
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
    </section>
  );
}
