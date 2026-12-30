"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useDeferredValue, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useDinamico } from "@/i18n/paneles";
import { buscarSonidos } from "@/lib/sonidos-palabras";
import { BuscarLibre } from "./buscar-libre";
import { Aviso, AvisoTarjeta, LineaFalta, archivo, faltanConGuardar, numero, postJson, useGuardeAntes, useSondeo } from "./comun";

interface Datos {
  instalado: boolean;
  grupos: Record<string, string>;
  libres: { id: string; nombre: string; grupo: string; segundos: number; busca: string; muestra: string }[];
  presets: { id: string; nombre: string; segundos: number }[];
  biblioteca: { id: string; nombre: string; segundos: number; muestra: string }[];
}
interface Solos {
  puestos: number;
  posibles: number;
  nombrados: { id: string; dicho: string; inicio: number; nombre: string; muestra: string }[];
}
type Eleccion =
  | { tipo: "libre"; id: string; nombre: string; muestra: string; fondo: boolean }
  | { tipo: "preset"; id: string; nombre: string }
  | { tipo: "biblioteca"; id: string; nombre: string }
  | { tipo: "propio" };

/** Cuántos se ven de una vez: el resto, con «Ver más». */
const DE_UNA_VEZ = 18;

type EscenaBreve = { numero: number; inicio: number };

const inicioDeEscena = (escenas: EscenaBreve[], cual: string) => escenas.find((e) => `escena-${e.numero}` === cual)?.inicio ?? 0;

/** Un ambiente dura lo que la persona diga, sin pasarse del final del video. */
function segundosDeFondo(durante: string, inicio: number, escenas: EscenaBreve[], total: number): number {
  const siguiente = escenas.find((e) => e.inicio > inicio + 0.05)?.inicio ?? total;
  return Math.max(0.5, Math.min(total - inicio, durante === "escena" ? siguiente - inicio : durante === "video" ? total - inicio : Number(durante)));
}

/** El último paso. `crea`: el sonido no existe todavía y se hace con la tarjeta de video. */
function Agregar({ crea, listo, enviando, guarde, agregar }: { crea: boolean; listo: boolean; enviando: boolean; guarde: ReturnType<typeof useGuardeAntes>; agregar: () => void }) {
  const t = useTranslations("paneles.efectosSonido");
  const faltaGuardar = crea ? faltanConGuardar(guarde) : [];
  return (
    <>
      {crea && <AvisoTarjeta g={guarde}>{t("tardaCrear")}</AvisoTarjeta>}
      <div className="space-y-1">
        {crea && <SelectorModelo tarea="efectos" />}
        <button type="button" className="boton boton-primario" disabled={!listo || enviando || faltaGuardar.length > 0}
          aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined} onClick={agregar}>
          {enviando ? t("agregando") : crea ? t("crearYAgregar") : t("agregar")}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
      </div>
    </>
  );
}

/** El paso 2: en qué momento suena y, si es un ambiente, hasta cuándo. */
function CuandoSuena({ escenas, total, cuando, setCuando, exacto, setExacto, fondo, durante, setDurante }: {
  escenas: EscenaBreve[]; total: number; cuando: string; setCuando: (v: string) => void; exacto: number; setExacto: (v: number) => void;
  fondo: boolean; durante: string; setDurante: (v: string) => void;
}) {
  const t = useTranslations("paneles.efectosSonido");
  return (
    <div className="space-y-1">
      <label className="etiqueta" htmlFor="cuando-efecto">{t("paso2")}</label>
      <div className="flex flex-wrap items-center gap-2">
        <select id="cuando-efecto" className="campo w-auto" value={cuando} onChange={(e) => setCuando(e.target.value)}>
          {escenas.map((e) => <option key={e.numero} value={`escena-${e.numero}`}>{t("alEmpezar", { numero: e.numero, inicio: numero(e.inicio, 1) })}</option>)}
          <option value="exacto">{t("exacto")}</option>
        </select>
        {cuando === "exacto" && (
          <label className="flex items-center gap-2 text-sm">
            <input type="number" className="campo w-24" min={0} max={Math.max(0, total - 0.5)} step={0.1} value={exacto} onChange={(e) => setExacto(Math.max(0, Number(e.target.value)))} />
            {t("segundosVideo", { total: numero(total, 1) })}
          </label>
        )}
        {fondo && (
          <label className="flex items-center gap-2 whitespace-nowrap text-sm">{t("durante")}
            <select className="campo w-auto" value={durante} onChange={(e) => setDurante(e.target.value)}>
              <option value="escena">{t("todaLaEscena")}</option>
              <option value="video">{t("hastaElFinal")}</option>
              {[5, 10, 20].map((n) => <option key={n} value={n}>{n} s</option>)}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}

/**
 * Efectos de sonido. Arriba, los que se ponen solos (cambios de escena, textos y las cosas que nombra la voz).
 * Abajo, uno por uno en 3 pasos: qué sonido (se busca escribiendo), cuándo suena y agregar. Los que vienen con
 * Geeper (audio-libre/) y los ya creados entran al instante; sólo lo que no existe se crea con la tarjeta de
 * video (~3 min) y se agrega solo al terminar.
 */
export function PanelEfectosSonido({ proyectoId, escenas, total, comercial, ocupado, alCambiar }: {
  proyectoId: string;
  escenas: EscenaBreve[];
  total: number;
  /** Un anuncio: sólo sonidos que no pidan nombrar al autor. */
  comercial: boolean;
  ocupado: boolean;
  alCambiar: () => void;
}) {
  const t = useTranslations("paneles.efectosSonido");
  const tl = useTranslations("mediosLibres");
  const dinamico = useDinamico("efectosSonido");
  const { datos } = useSondeo<Datos>("/api/efectos", 30_000);
  const solos = useSondeo<Solos>(`/api/proyectos/${proyectoId}/sonidos-solos`, 60_000);
  const [eleccion, setEleccion] = useState<Eleccion | null>(null);
  const [grupo, setGrupo] = useState("transicion");
  const [texto, setTexto] = useState("");
  const [todos, setTodos] = useState(false);
  /** Lo que nombra la voz y la persona no quiere que suene. */
  const [callados, setCallados] = useState<string[]>([]);
  const [muestra, setMuestra] = useState<{ nombre: string; ruta: string } | null>(null);
  const [durante, setDurante] = useState("escena");
  const [descripcion, setDescripcion] = useState("");
  const [segundos, setSegundos] = useState(3);
  const [cuando, setCuando] = useState<string>("escena-1");
  const [exacto, setExacto] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error" | "info"; texto: string } | null>(null);
  const guarde = useGuardeAntes();
  const nombrados = solos.datos?.nombrados ?? [];

  const pedido = useDeferredValue(texto);
  const libres = datos?.libres;
  const encontrados = useMemo(() => (pedido.trim() ? buscarSonidos(libres ?? [], pedido) : (libres ?? []).filter((l) => l.grupo === grupo)), [libres, pedido, grupo]);

  if (datos && !datos.instalado && !datos.biblioteca.length && !datos.libres.length) return null;
  const inicio = cuando === "exacto" ? exacto : inicioDeEscena(escenas, cuando);
  const fondo = eleccion?.tipo === "libre" && eleccion.fondo;

  function describirlo() {
    setEleccion({ tipo: "propio" });
    setDescripcion(texto.trim().slice(0, 300));
  }

  async function agregar() {
    if (!eleccion) return;
    setEnviando(true);
    setMsg(null);
    try {
      const cuerpo = eleccion.tipo === "libre" ? { libre: eleccion.id, inicio, ...(fondo ? { durante: segundosDeFondo(durante, inicio, escenas, total) } : {}) } : eleccion.tipo === "biblioteca" ? { biblioteca: eleccion.id, inicio } : eleccion.tipo === "preset" ? { preset: eleccion.id, inicio } : { descripcion, segundos, inicio };
      const r = await postJson<{ listo: boolean; efecto?: string }>(`/api/proyectos/${proyectoId}/efecto`, cuerpo);
      setMsg(r.listo
        ? { tipo: "ok", texto: t("listoSuena", { nombre: r.efecto ?? "", inicio: numero(inicio, 1) }) }
        : { tipo: "info", texto: t("creandoSonido") });
      alCambiar();
    } catch (e) {
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  async function sonidosSolos(quitar: boolean) {
    setEnviando(true);
    setMsg(null);
    try {
      const r = await postJson<{ puestos: number }>(`/api/proyectos/${proyectoId}/sonidos-solos`, quitar ? { quitar } : { nombrados: nombrados.filter((n) => !callados.includes(n.id)).map((n) => n.id) });
      setMsg({ tipo: "ok", texto: quitar ? t("quitados") : t("puestos", { n: r.puestos }) });
      await solos.recargar();
      alCambiar();
    } catch (e) {
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  const chip = (activo: boolean, texto: string, onClick: () => void, key: string) => (
    <button key={key} type="button" onClick={onClick} aria-pressed={activo}
      className={`rounded-full border px-3 py-1 text-sm ${activo ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>{texto}</button>
  );
  const listo = !!eleccion && (eleccion.tipo !== "propio" || descripcion.trim().length >= 3);
  // Uno libre o ya creado entra al instante; uno nuevo se crea con toda la tarjeta de video.
  const crea = !!eleccion && eleccion.tipo !== "biblioteca" && eleccion.tipo !== "libre";

  function efectosAutomaticos() {
    if (!datos?.libres.length || !solos.datos || (!solos.datos.posibles && !solos.datos.puestos && !nombrados.length)) return null;
    const { puestos, posibles } = solos.datos;
    const suenan = nombrados.filter((n) => !callados.includes(n.id)).length;
    return (
      <div className="space-y-3 rounded-lg border border-borde p-3">
        <p className="text-sm"><strong>{t("facil")}</strong> {t("facilTexto")}{" "}
          {puestos > 0 ? t("yaHay", { n: puestos }) : posibles > 0 ? t("serian", { n: posibles }) : null}</p>
        {nombrados.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-sm">{t("nombrados")}</legend>
            <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {nombrados.map((n) => (
                <li key={n.id} className="flex items-center gap-2 text-sm">
                  <label className="flex min-w-0 flex-1 items-center gap-2 py-1">
                    <input type="checkbox" checked={!callados.includes(n.id)}
                      onChange={(e) => setCallados(e.target.checked ? callados.filter((x) => x !== n.id) : [...callados, n.id])} />
                    <span className="min-w-0">{n.nombre} <span className="text-tenue">{t("alDecir", { dicho: n.dicho, inicio: numero(n.inicio, 1) })}</span></span>
                  </label>
                  <button type="button" className="boton shrink-0 py-0.5 text-xs" aria-label={t("escuchar", { nombre: n.nombre })} onClick={() => setMuestra({ nombre: n.nombre, ruta: n.muestra })}>{t("oir")}</button>
                </li>
              ))}
            </ul>
            {muestra && <audio key={muestra.ruta} controls autoPlay preload="auto" src={muestra.ruta} className="h-7 max-w-56" aria-label={t("escuchar", { nombre: muestra.nombre })} />}
          </fieldset>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton boton-primario" disabled={ocupado || enviando || !(posibles + suenan)} onClick={() => void sonidosSolos(false)}>
            {puestos > 0 ? t("ponerNuevo") : t("ponerSolos")}
          </button>
          {puestos > 0 && <button type="button" className="boton" disabled={ocupado || enviando} onClick={() => void sonidosSolos(true)}>{t("quitarAuto")}</button>}
        </div>
        <p className="text-xs text-tenue">{t("alInstante")}</p>
      </div>
    );
  }

  function buscador() {
    const visibles = todos ? encontrados : encontrados.slice(0, DE_UNA_VEZ);
    return (
      <div className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <input type="search" className="campo" maxLength={80} value={texto} onChange={(e) => { setTexto(e.target.value); setTodos(false); }}
            placeholder={t("buscarEjemplo")} aria-label={t("buscar")} />
          <select className="campo sm:w-auto" value={grupo} disabled={!!texto.trim()} aria-label={t("grupo")} onChange={(e) => { setGrupo(e.target.value); setTodos(false); }}>
            {Object.entries(datos!.grupos).map(([id, nombre]) => <option key={id} value={id}>{dinamico(`grupos.${id}`, nombre)}</option>)}
          </select>
        </div>
        <p className="sr-only" role="status">{texto.trim() ? t("hay", { n: encontrados.length }) : ""}</p>
        <div className="flex flex-wrap gap-1">
          {visibles.map((l) => chip(eleccion?.tipo === "libre" && eleccion.id === l.id, `${l.nombre} · ${numero(l.segundos, 1)} s`,
            () => setEleccion({ tipo: "libre", id: l.id, nombre: l.nombre, muestra: l.muestra, fondo: l.grupo === "fondo" }), l.id))}
          {visibles.length < encontrados.length && <button type="button" className="px-2 py-1 text-sm underline underline-offset-4" onClick={() => setTodos(true)}>{t("verMas", { n: encontrados.length - visibles.length })}</button>}
        </div>
        {texto.trim() && !encontrados.length && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t("noHay", { texto: texto.trim() })}</span>
            {datos!.instalado && <button type="button" className="boton py-1 text-sm" onClick={describirlo}>{t("crearlo")}</button>}
          </div>
        )}
        {eleccion?.tipo === "libre" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{eleccion.nombre}</span>
            <audio key={eleccion.id} controls autoPlay loop={eleccion.fondo} preload="auto" src={eleccion.muestra} className="h-7 max-w-56" aria-label={t("escuchar", { nombre: eleccion.nombre })} />
          </div>
        )}
        <p className="text-xs text-tenue">{t("listosAlInstante")}</p>
      </div>
    );
  }

  function efectosManuales() {
    return (
      <div className="space-y-3">
        <p className="etiqueta">{datos && datos.libres.length > 0 ? t("oUnoPorUno") : t("paso1")}</p>
        {datos && datos.libres.length > 0 && buscador()}
        {datos && datos.biblioteca.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs text-tenue">{t("yaCreados")}</p>
            <ul className="space-y-1">
              {datos.biblioteca.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-2">
                  {chip(eleccion?.tipo === "biblioteca" && eleccion.id === b.id, `${b.nombre} · ${b.segundos} s`, () => setEleccion({ tipo: "biblioteca", id: b.id, nombre: b.nombre }), b.id)}
                  <audio controls preload="none" src={archivo(b.muestra)} className="h-7 max-w-56" />
                </li>
              ))}
            </ul>
          </div>
        )}
        {datos?.instalado && (
          <details open={eleccion?.tipo === "propio" || undefined}>
            <summary className="cursor-pointer text-sm">{t("paraCrear")}</summary>
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-1">
                {datos.presets.filter((p) => !datos.biblioteca.some((b) => b.nombre === p.nombre)).map((p) =>
                  chip(eleccion?.tipo === "preset" && eleccion.id === p.id, p.nombre, () => setEleccion({ tipo: "preset", id: p.id, nombre: p.nombre }), p.id))}
                {chip(eleccion?.tipo === "propio", t("otro"), () => setEleccion({ tipo: "propio" }), "propio")}
              </div>
              {eleccion?.tipo === "propio" && (
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <input className="campo" maxLength={300} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
                    placeholder={t("ejemplo")} aria-label={t("describe")} />
                  <label className="flex items-center gap-2 text-sm">{t("dura")}
                    <select className="campo w-auto" value={segundos} onChange={(e) => setSegundos(Number(e.target.value))}>
                      {[1, 2, 3, 5, 8, 10, 15].map((s) => <option key={s} value={s}>{s} s</option>)}
                    </select>
                  </label>
                </div>
              )}
            </div>
          </details>
        )}
      </div>
    );
  }

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="titulo-efectos">
      <div>
        <h2 id="titulo-efectos" className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("intro")}</p>
      </div>

      {efectosAutomaticos()}

      {efectosManuales()}

      <CuandoSuena escenas={escenas} total={total} cuando={cuando} setCuando={setCuando} exacto={exacto} setExacto={setExacto} fondo={fondo} durante={durante} setDurante={setDurante} />

      <BuscarLibre tipo="audio" uso="efecto" texto={tl("enVideo")} usar={tl("usarSonido")} ocupado={ocupado || enviando} sugerida={texto.trim()} sinCredito={comercial}
        elegir={async (m) => {
          await postJson(`/api/proyectos/${proyectoId}/medios-libres`, { busqueda: m.busqueda, medio: m.id, inicio });
          setMsg({ tipo: "ok", texto: tl("sonidoPuesto", { titulo: m.titulo || tl("sinTitulo"), inicio: numero(inicio, 1) }) });
          alCambiar();
        }} />

      <Agregar crea={crea} listo={listo && !ocupado} enviando={enviando} guarde={guarde} agregar={() => void agregar()} />
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
    </section>
  );
}
