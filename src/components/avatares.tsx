"use client";
import { AsignarNegocio, useDeNegocio } from "./de-negocio";
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { KOKORO } from "@/lib/voces-kokoro";
import { SelectorModelo } from "@/components/selector-modelo";
import { Vacio } from "./vacio";
import { valoresPara } from "@/lib/presets";
import { usePerfil } from "./use-perfil";
import { SoloAvanzado } from "./solo-avanzado";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar3d, type Modelo3dAvatar } from "./avatar-3d";
import { Ventana } from "./ventana";
import { cancelarAlSalir, escribirEstadoAsistente, leerEstadoAsistente, pedidoAvatar, puedeCrearAvatar, volverSeguro, type EstadoAsistente, type TextosAvatar } from "@/lib/asistente-avatar";
import { Aviso, AvisoTarjeta, Barra, CIRCULO_PASO, CLASE_PASO, LineaFalta, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import { crecer } from "./crecer";
import { MenuOpciones } from "./menu-opciones";
import { ElegirVozAvatar, type VozElegida } from "./elegir-voz-avatar";
import { ruta } from "@/lib/web";
import { useIrAlAncla } from "./ir-al-ancla";
import { GrupoVentanas, PartesAngosta, usePaginado } from "./ventanas";

export interface AvatarV {
  negocioId?: string | null;
  id: string;
  nombre: string;
  descripcion: string;
  estilo: string;
  estiloNombre: string;
  origen: "descripcion" | "foto";
  retrato: string;
  puedeDeshacer: boolean;
  /** Retoque hecho que espera la elección de la persona. */
  retoque: { nota: string; opciones: string[] } | null;
  voz?: VozElegida;
  /** Puede salir en «Video de modelo» (personaDe, video-modelo.ts). */
  posa: boolean;
  versiones: { nota: string; fecha: string }[];
  modelo3d?: Modelo3dAvatar;
}
interface Opcion { id: string; nombre: string; detalle?: string }
interface TrabajoV { id: string; tipo: string; estado: string; etapa: string; progreso: number; error: string | null; avatar: string | null; propuesta: string | null }
interface Datos {
  wan2gp: { listo: boolean; falta: string | null; instalando: boolean };
  avatares: AvatarV[];
  estilos: Opcion[];
  fondos: Opcion[];
  luces: Opcion[];
  looks: Opcion[];
  consentimiento: string;
  maxDescripcion: number;
  trabajos: TrabajoV[];
}
interface Avance { estado: string; etapa: string; progreso: number; error: string | null; conFoto: boolean; tomas: { numero: number; url: string }[] }

const EJEMPLOS = ["mujer", "profesor", "robot", "chica"] as const;
const RETOQUES = ["lentes", "sonria", "traje", "fondo", "pelo", "nitido"] as const;
/** Cuánto se amplía el retrato al mejorarlo (los mismos pasos que acepta Wan2GP). */
const AMPLIAR_POR = [1.5, 2] as const;

const enCurso = (e?: string) => e === "pendiente" || e === "corriendo";

/** Guarda en la URL por dónde va el asistente, para retomarlo al recargar o volver (UX-13). */
function guardarEnUrl(e: EstadoAsistente | null) {
  try {
    const q = escribirEstadoAsistente(window.location.search, e);
    if (q !== window.location.search) window.history.replaceState(window.history.state, "", `${window.location.pathname}${q}${window.location.hash}`);
  } catch {
    /* sin URL que tocar */
  }
}

/** La página para hacer un video, con este avatar ya elegido. */
const videoCon = (id: string, pagina = "/nuevo") => `${pagina}?avatar=${encodeURIComponent(id)}`;

/** Avatares: crear (describirlo o desde una foto), elegir entre varias tomas, nombrarlo y retocarlo. */
export function PaginaAvatares() {
  const t = useTranslations("voces.avatares");
  const tComun = useTranslations("comun");
  const { datos, error, recargar } = useSondeo<Datos>("/api/avatares", 5000, ["trabajos"]);
  useIrAlAncla(!!datos?.avatares.length);
  const { visibles, barra, vacio, abierto } = useDeNegocio(datos?.avatares, { siVacio: "todo" });
  const { pagina, botones } = usePaginado(visibles ?? [], [12, 2], "", (a) => `avatar-${a.id}`, "geeper:por-ventana:avatares");
  const [creando, setCreando] = useState(false);
  const [inicial, setInicial] = useState<EstadoAsistente | null>(null);
  // Al llegar los datos: retomar lo que dice la URL o, si no, las opciones que se están dibujando (UX-13).
  // Se hace una vez, durante el render (los datos sólo llegan en el navegador).
  const [retomado, setRetomado] = useState(false);
  // Si se llegó desde un video («Presentador»), el enlace para volver a él (UX-32).
  const [volver, setVolver] = useState<string | null>(null);
  const [guardado, setGuardado] = useState<string | null>(null);
  function retomar(datos: Datos) {
    setRetomado(true);
    setVolver(volverSeguro(new URLSearchParams(window.location.search).get("volver")));
    const enDibujo = datos.trabajos.find((x) => x.tipo === "avatar.proponer" && enCurso(x.estado) && x.propuesta);
    const e = leerEstadoAsistente(window.location.search) ?? (enDibujo ? { propuesta: enDibujo.propuesta!, trabajo: enDibujo.id } : null);
    if (e && datos.wan2gp.listo) {
      setInicial(e);
      setCreando(true);
    } else if (datos.wan2gp.listo && !window.location.hash && datos.avatares.length === 0) {
      // Sin avatares se entra directo a crear; con avatares se ven primero (crear está junto al título).
      // Desde la Biblioteca («#avatar-…») se muestra ese avatar, sin el asistente.
      setCreando(true);
    }
  }
  if (datos && !retomado) retomar(datos);
  if (error && !datos) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <p className="text-tenue">{tComun("cargando")}</p>;

  function creacionAvatar(datos: Datos) {
    return (
      !datos.wan2gp.listo ? (
        <div className="space-y-2">
          <Aviso tipo="info">
            {datos.wan2gp.instalando
              ? t("instalando")
              : t("faltaPrograma")}
          </Aviso>
          <a className="boton boton-primario inline-block" href={ruta("/sistema#wan2gp")}>{t("irASistema")}</a>
        </div>
      ) : creando ? (
        <Crear datos={datos} inicial={inicial} alGuardar={setGuardado} cerrar={() => { guardarEnUrl(null); setInicial(null); setCreando(false); void recargar(); }} />
      ) : datos.avatares.length > 0 ? null : (
        <Vacio texto={t("vacioTexto")} accion={{ texto: t("crearAvatar"), alPulsar: () => { setGuardado(null); setCreando(true); } }} ejemplo={t("vacioEjemplo")} />
      )
    );
  }

  function avataresGuardados(datos: Datos) {
    return (
      datos.avatares.length > 0 ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{t("tusAvatares")} <span className="text-sm font-normal text-tenue">{datos.avatares.length}</span></h2>
            <Link href="/biblioteca?c=avatares" className="text-sm text-tenue underline">{t("verEnBiblioteca")}</Link>
          </div>
          {barra}
          {vacio}
          <div className="grid grid-cols-2 gap-3 sm:[grid-template-columns:repeat(auto-fill,minmax(12.5rem,1fr))]">
            {pagina.map((a) => (
              <Tarjeta key={a.id} avatar={a} conMarca={abierto} listo={datos.wan2gp.listo} trabajo={datos.trabajos.find((x) => (x.tipo === "avatar.retocar" || x.tipo === "avatar.mejorar") && x.avatar === a.id) ?? null} trabajo3d={datos.trabajos.find((x) => x.tipo === "avatar.3d" && x.avatar === a.id) ?? null} cambio={() => void recargar()} />
            ))}
          </div>
          {botones}
        </section>
      ) : null
    );
  }

  return (
    <div className="space-y-3 lg:space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="w-full min-w-0 max-w-3xl space-y-1 sm:w-auto sm:flex-1">
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          {!creando && <p className="text-sm text-tenue">{t("descripcion")}</p>}
          {volver && !guardado && <a className="inline-block text-sm text-acento underline" href={volver}>{t("volverAtras")}</a>}
          {!creando && <EnlaceWorkflows categoria="Personajes y moda" />}
        </div>
        {datos.wan2gp.listo && !creando && datos.avatares.length > 0 && (
          <button className="boton boton-primario shrink-0" onClick={() => { setGuardado(null); setCreando(true); }}>{t("crearAvatar")}</button>
        )}
      </header>
      {guardado && (
        <Aviso tipo="ok">
          {t("guardado")}{" "}
          {volver ? <>{t("guardadoConVolver")} <a className="boton boton-primario ml-2 inline-block" href={volver}>{t("volverBoton")}</a></> : <>{t("guardadoSinVolver")} <Link className="boton boton-primario ml-2" href={videoCon(guardado)}>{t("tarjeta.crearVideo")}</Link></>}
        </Aviso>
      )}
      {/* Mientras se crea uno, los guardados van en otra pestaña: juntos no entran en la pantalla. */}
      {creando ? (
        <GrupoVentanas grupo="avatares" etiqueta={t("titulo")} arriba items={[
          { id: "crear", titulo: t("pestanaCrear"), contenido: creacionAvatar(datos) },
          datos.avatares.length > 0 && { id: "tuyos", titulo: t("tusAvatares"), contenido: avataresGuardados(datos) },
        ]} />
      ) : <>{creacionAvatar(datos)}{avataresGuardados(datos)}</>}
    </div>
  );
}

function Paso({ actual, n, titulo }: { actual: number; n: number; titulo: string }) {
  return (
    <li className={`flex items-center gap-2 ${CLASE_PASO[actual === n ? "actual" : actual > n ? "hecho" : "pendiente"]}`} aria-current={actual === n ? "step" : undefined}>
      <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${CIRCULO_PASO[actual === n ? "actual" : actual > n ? "hecho" : "pendiente"]}`}>{actual > n ? "✓" : n}</span>
      <span className={actual === n ? "" : "hidden sm:inline"}>{titulo}</span>
    </li>
  );
}

function Crear({ datos, inicial, cerrar, alGuardar }: { datos: Datos; inicial: EstadoAsistente | null; cerrar: () => void; alGuardar: (id: string) => void }) {
  const t = useTranslations("voces.avatares");
  const fr = useFraseServidor();
  const [paso, setPaso] = useState<1 | 2 | 3>(inicial ? 2 : 1);
  const { perfil } = usePerfil();
  // Tres presentadores listos según el tipo de negocio; sin perfil, los de siempre.
  const ejemplos = perfil ? valoresPara(perfil, "avatares").ejemplos : EJEMPLOS.map((x) => t(`ejemplos.${x}`));
  const [conFoto, setConFoto] = useState(false);
  const [estilo, setEstilo] = useState("realista");
  // Un texto por modo (UX-23): lo escrito para «Describirlo» no viaja como cambio sobre la foto de alguien.
  const [textos, setTextos] = useState<TextosAvatar>({ palabras: "", foto: "" });
  const descripcion = conFoto ? textos.foto : textos.palabras;
  const setDescripcion = (v: string) => setTextos((x) => (conFoto ? { ...x, foto: v } : { ...x, palabras: v }));
  const [fondo, setFondo] = useState("liso");
  const [luz, setLuz] = useState("");
  const [look, setLook] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const vistaFoto = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto]);
  useEffect(() => () => {
    if (vistaFoto) URL.revokeObjectURL(vistaFoto);
  }, [vistaFoto]);
  const [consiento, setConsiento] = useState(false);
  const [pedido, setPedido] = useState<{ propuesta: string; trabajo: string } | null>(inicial ? { propuesta: inicial.propuesta, trabajo: inicial.trabajo } : null);
  const [avance, setAvance] = useState<Avance | null>(null);
  const [elegida, setElegida] = useState<number | null>(inicial?.toma ?? null);

  useEffect(() => {
    if (pedido) guardarEnUrl({ ...pedido, ...(elegida ? { toma: elegida } : {}) });
  }, [pedido, elegida]);
  const [nombre, setNombre] = useState("");
  const [voz, setVoz] = useState<VozElegida | null>(null);
  // La voz de «Tu negocio» viene elegida; se puede cambiar.
  const [aplicadaVoz, setAplicadaVoz] = useState(false);
  if (perfil && !aplicadaVoz) {
    setAplicadaVoz(true);
    const id = valoresPara(perfil, "avatares").voz;
    const k = (KOKORO[perfil.idioma] ?? []).find((v) => v.voz === id) ?? KOKORO[perfil.idioma]?.[0];
    if (k) setVoz((v) => v ?? { motor: "kokoro", voz: k.voz, nombre: k.nombre });
  }
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const guarde = useGuardeAntes();
  const faltaGuardar = faltanConGuardar(guarde);

  useEffect(() => {
    if (!pedido) return;
    let vivo = true;
    let espera: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const d = await pedir<Avance>(`/api/avatares/propuestas?propuesta=${pedido.propuesta}&trabajo=${pedido.trabajo}`);
        if (!vivo) return;
        setAvance(d);
        if (enCurso(d.estado)) espera = setTimeout(() => void tick(), 3000);
      } catch (e) {
        if (!vivo) return;
        const m = (e as Error).message;
        if (/No existe esa propuesta/.test(m)) {
          // Lo que guardaba la URL ya no existe (se borró, es de otra PC…): se empieza de nuevo.
          guardarEnUrl(null);
          setPedido(null);
          setPaso(1);
          setError(t("opcionesYaNoEstan"));
        } else setError(m);
      }
    };
    void tick();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` sólo traduce un aviso; no debe reiniciar la consulta
  }, [pedido]);

  const puede = puedeCrearAvatar(conFoto, textos, !!foto, consiento);
  const retratoElegido = avance?.tomas.find((x) => x.numero === elegida)?.url ?? null;

  async function empezar() {
    setError(null);
    setEnviando(true);
    try {
      const f = new FormData();
      f.set("pedido", JSON.stringify(pedidoAvatar({ conFoto, textos, estilo, fondo, luz, look })));
      if (conFoto && foto) {
        f.set("foto", foto);
        f.set("consiento", consiento ? "si" : "no");
      }
      const r = await pedir<{ propuesta: string; trabajo: string }>("/api/avatares", { method: "POST", body: f });
      setAvance(null);
      setElegida(null);
      setPedido(r);
      setPaso(2);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function otras() {
    if (!pedido) return;
    setError(null);
    try {
      const r = await postJson<{ propuesta: string; trabajo: string }>("/api/avatares/propuestas", { accion: "otras", propuesta: pedido.propuesta });
      setPedido(r);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** Con las opciones dibujándose, «Cancelar» lo pregunta y para el trabajo (no deja la tarjeta ocupada a escondidas). */
  async function cancelar() {
    if (pedido && cancelarAlSalir(pedido, avance?.estado)) {
      if (!confirm(t("dejarDeDibujar"))) return;
      try {
        await postJson(`/api/trabajos/${pedido.trabajo}`, { accion: "cancelar" });
      } catch {
        /* ya había terminado */
      }
    }
    cerrar();
  }

  async function guardar() {
    if (!pedido || !elegida) return;
    setError(null);
    setEnviando(true);
    try {
      const r = await postJson<{ avatar: { id: string } }>("/api/avatares/propuestas", { accion: "guardar", propuesta: pedido.propuesta, toma: elegida, nombre, ...(voz ? { voz } : {}) });
      alGuardar(r.avatar.id);
      cerrar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  function descripcionAvatar() {
    return (
      <div className="space-y-4">
        <div className="segmentado" role="radiogroup" aria-label={t("deDondeSale")}>
          <button type="button" role="radio" aria-checked={!conFoto} className="segmento" onClick={() => setConFoto(false)}>{t("conPalabras")}</button>
          <button type="button" role="radio" aria-checked={conFoto} className="segmento" onClick={() => setConFoto(true)}>{t("desdeFoto")}</button>
        </div>
        {conFoto ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("fotoDeFrente")}</p>
            <div className="flex flex-wrap items-center gap-3">
              {vistaFoto && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={vistaFoto} alt={t("fotoElegida")} className="h-24 w-24 rounded-lg object-cover" />
              )}
              <label className="boton cursor-pointer">
                {foto ? t("cambiarFoto") : t("elegirFoto")}
                <input type="file" accept=".png,.jpg,.jpeg,.webp" className="sr-only" onChange={(ev) => setFoto(ev.target.files?.[0] ?? null)} />
              </label>
              {foto && <span className="text-xs text-tenue">{t("mirarFoto")}</span>}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={consiento} onChange={(ev) => setConsiento(ev.target.checked)} />
              <span>{datos.consentimiento}</span>
            </label>
            <p className="text-xs text-tenue">{t("consentimientoNota")}</p>
          </div>
        ) : null}

        <div className="space-y-2">
          <label className="block text-sm font-medium" htmlFor="desc-avatar">{conFoto ? t("algoQueCambiar") : t("comoEs")}</label>
          <textarea id="desc-avatar" className="campo min-h-20 sm:min-h-24" maxLength={datos.maxDescripcion} value={descripcion} onChange={(ev) => setDescripcion(ev.target.value)}
            placeholder={conFoto ? t("placeholderFoto") : t("placeholderPalabras")} />
          {!conFoto && (
            <div className="flex flex-wrap gap-2">
              {ejemplos.map((x) => <button key={x} type="button" className="boton max-w-full text-xs" title={x} onClick={() => setDescripcion(x)}><span className="truncate">{x}</span></button>)}
            </div>
          )}
        </div>

      </div>
    );
  }

  function estiloAvatar() {
    return (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium max-lg:sr-only">{t("estilo")}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
          {datos.estilos.map((e) => (
            <button key={e.id} type="button" aria-pressed={estilo === e.id} onClick={() => setEstilo(e.id)}
              className="opcion-tarjeta px-2 py-1.5 sm:p-3">
              <span className="block font-medium">{fr(e.nombre)}</span>
              <span className="block text-xs text-tenue max-sm:truncate">{fr(e.detalle ?? "")}</span>
            </button>
          ))}
        </div>
      </fieldset>
    );
  }

  function fondoAvatar() {
    return (
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium max-lg:sr-only">{t("fondo")}</legend>
          <div className="flex flex-wrap gap-2">
            {datos.fondos.map((f) => <button key={f.id} type="button" aria-pressed={fondo === f.id} className="opcion" onClick={() => setFondo(f.id)}>{fr(f.nombre)}</button>)}
          </div>
        </fieldset>

        <SoloAvanzado>
        <details className="text-sm">
          <summary className="cursor-pointer text-tenue">{t("masOpciones")}</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("luz")}</span>
              <select className="campo" value={luz} onChange={(ev) => setLuz(ev.target.value)}>
                <option value="">{t("luzRecomendada")}</option>
                {/* «estudio» es la misma luz que la recomendada: no se repite (UX-32). */}
                {datos.luces.filter((l) => l.id !== "estudio").map((l) => <option key={l.id} value={l.id}>{fr(l.nombre)}</option>)}
              </select>
            </label>
            <label className="space-y-1"><span className="block text-xs text-tenue">{t("look")}</span>
              <select className="campo" value={look} onChange={(ev) => setLook(ev.target.value)}>
                <option value="">{t("lookNatural")}</option>
                {datos.looks.map((l) => <option key={l.id} value={l.id}>{fr(l.nombre)}</option>)}
              </select>
            </label>
          </div>
        </details>
        </SoloAvanzado>
      </div>
    );
  }

  function seleccionDeToma() {
    return (
      <div className="space-y-3">
        {avance && enCurso(avance.estado) && (
          <div className="space-y-1">
            <p className="text-sm">{avance.estado === "pendiente" ? t("enEspera") : avance.etapa || t("dibujando")}</p>
            <Barra valor={avance.progreso} />
          </div>
        )}
        {avance?.estado === "fallido" && <Aviso tipo="error">{t("noSePudoCrear", { error: avance.error?.split("\n")[0] ?? "" })}</Aviso>}
        {avance && avance.tomas.length > 0 && (
          <>
            <p className="text-sm">{t("tocaElQueMasGuste")}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {avance.tomas.map((toma) => (
                <button key={toma.url} type="button" aria-pressed={elegida === toma.numero} onClick={() => setElegida(toma.numero)}
                  className="opcion-tarjeta overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={toma.url} alt={t("opcion", { n: toma.numero })} className="aspect-[832/1216] w-full object-cover object-top max-sm:aspect-square" />
                </button>
              ))}
            </div>
          </>
        )}
        {avance && !enCurso(avance.estado) && <AvisoTarjeta g={guarde} />}
        <div className="flex flex-wrap gap-2 border-t border-borde pt-4">
          <button className="boton" onClick={() => setPaso(1)}>{t("cambiarDescripcion")}</button>
          <button className="boton" disabled={!avance || enCurso(avance.estado) || faltaGuardar.length > 0}
            aria-describedby={avance && !enCurso(avance.estado) && faltaGuardar.length ? guarde.idFalta : undefined}
            onClick={() => void otras()}>{avance?.conFoto ? t("otras2") : t("otras4")}</button>
          <button className="boton boton-primario sm:ml-auto" disabled={!elegida} onClick={() => setPaso(3)}>{t("usarEste")}</button>
        </div>
        {avance && !enCurso(avance.estado) && <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />}
      </div>
    );
  }

  function nombreYVoz() {
    return (
      <div className="space-y-4">
        <PartesAngosta grupo="avatar-final" etiqueta={t("paso3")} columnas="lg:grid-cols-[14rem_minmax(0,1fr)]" items={[
          { id: "nombre", titulo: t("parteNombre"), aviso: !nombre.trim(), contenido: <>
            {retratoElegido && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={retratoElegido} alt={t("opcion", { n: elegida ?? 1 })} className="mx-auto aspect-[832/1216] w-full max-w-48 rounded-lg object-cover md:max-w-none" />
            )}
            <label className="block space-y-1">
              <span className="text-sm font-medium">{t("comoSeLlama")}</span>
              <input className="campo" maxLength={60} value={nombre} onChange={(ev) => setNombre(ev.target.value)} placeholder={t("ejemploNombre")} />
            </label>
          </> },
          { id: "voz", titulo: t("parteVoz"), aviso: !voz, contenido: <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-medium">{t("conQueVoz")} <span className="font-normal text-tenue max-sm:hidden">{t("conQueVozNota")}</span></legend>
            <ElegirVozAvatar valor={voz} cambiar={setVoz} nombreAvatar={nombre} />
          </fieldset> },
        ]} />
        <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-4">
          <button className="boton" onClick={() => setPaso(2)}>{t("elegirOtro")}</button>
          {(!nombre.trim() || !voz) && <p className="text-xs text-tenue max-sm:order-last max-sm:basis-full sm:ml-auto">{!nombre.trim() && !voz ? t("faltaNombreYVoz") : !nombre.trim() ? t("faltaNombre") : t("faltaVoz")}</p>}
          <button className={`boton boton-primario ${nombre.trim() && voz ? "sm:ml-auto" : ""}`} disabled={!nombre.trim() || !voz || enviando} onClick={() => void guardar()}>{t("guardarEnBiblioteca")}</button>
        </div>
      </div>
    );
  }

  function pasoDescripcion() {
    return (
      paso === 1 && (
        <div className="space-y-3 sm:space-y-5">
          <PartesAngosta grupo="avatar-nuevo" etiqueta={t("paso1")} columnas="lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:[&>:first-child]:row-span-2" items={[
            { id: "persona", titulo: t("partePersona"), contenido: descripcionAvatar() },
            { id: "estilo", titulo: t("estilo"), contenido: estiloAvatar() },
            { id: "fondo", titulo: t("fondo"), contenido: fondoAvatar() },
          ]} />

          <AvisoTarjeta g={guarde}>
            {t("avisoTarjeta")}
          </AvisoTarjeta>
          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-borde pt-4">
            <SelectorModelo tarea="retrato" />
            <button className="boton boton-primario ml-auto" disabled={!puede || enviando || faltaGuardar.length > 0} aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined}
              onClick={() => void empezar()}>
              {enviando ? t("enviando") : conFoto ? t("crear2") : t("crear4")}
            </button>
            <div className="basis-full"><LineaFalta id={guarde.idFalta} faltan={faltaGuardar} /></div>
          </div>
        </div>
      )
    );
  }

  return (
    <section className="tarjeta space-y-3 p-3 sm:space-y-4 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <ol className="flex items-center gap-x-2 sm:flex-wrap sm:gap-x-4 gap-y-2 text-sm">
          <Paso actual={paso} n={1} titulo={t("paso1")} />
          <Paso actual={paso} n={2} titulo={t("paso2")} />
          <Paso actual={paso} n={3} titulo={t("paso3")} />
        </ol>
        <button className="boton" onClick={() => void cancelar()}>{t("cancelar")}</button>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}

      {pasoDescripcion()}

      {paso === 2 && seleccionDeToma()}
      {paso === 3 && nombreYVoz()}
    </section>
  );
}

function Tarjeta({ avatar: a, conMarca, listo, trabajo, trabajo3d, cambio }: { avatar: AvatarV; conMarca: boolean; listo: boolean; trabajo: TrabajoV | null; trabajo3d: TrabajoV | null; cambio: () => void }) {
  const t = useTranslations("voces.avatares.tarjeta");
  const tr = useTranslations("voces.avatares.retoque");
  const fr = useFraseServidor();
  const tRet = useTranslations("voces.avatares.retoques");
  const [ventana, setVentana] = useState<"ver" | "retocar" | "mejorar" | "voz" | "retoque" | "video" | "3d" | null>(null);
  const [vozGuardada, setVozGuardada] = useState(false);
  const [ampliar, setAmpliar] = useState<number>(AMPLIAR_POR[1]);
  const [renombrando, setRenombrando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState(a.nombre);
  const [instruccion, setInstruccion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const guarde = useGuardeAntes();
  const faltaGuardar = faltanConGuardar(guarde);

  async function hacer(fn: () => Promise<unknown>): Promise<boolean> {
    setError(null);
    setOcupado(true);
    try {
      await fn();
      cambio();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }

  const patch = (cuerpo: unknown) => pedir(`/api/avatares/${a.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
  const retocando = trabajo && enCurso(trabajo.estado);
  const mejorando = trabajo?.tipo === "avatar.mejorar";
  const abrir = (v: typeof ventana) => { setError(null); setVozGuardada(false); setVentana(v); };
  // El retrato de la tarjeta crece hasta ser el de la ventana, y al cerrar vuelve a su lugar.
  const chico = useRef<HTMLImageElement>(null);
  const grande = useRef<HTMLImageElement>(null);
  const verGrande = () => crecer(chico.current, () => abrir("ver"), () => grande.current);
  const cerrarGrande = () => crecer(grande.current, () => setVentana(null), () => chico.current);
  const renombrar = async () => {
    const n = nuevoNombre.trim();
    if (!n || n === a.nombre) return setRenombrando(false);
    if (await hacer(() => patch({ nombre: n }))) setRenombrando(false);
  };

  function encabezadoAvatar() {
    return (
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {renombrando ? (
            <form onSubmit={(ev) => { ev.preventDefault(); void renombrar(); }}>
              <input autoFocus className="campo py-1 text-base sm:text-sm" maxLength={60} value={nuevoNombre} aria-label={t("nombreDelAvatar")}
                onChange={(ev) => setNuevoNombre(ev.target.value)} onBlur={() => void renombrar()}
                onKeyDown={(ev) => { if (ev.key === "Escape") { setNuevoNombre(a.nombre); setRenombrando(false); } }} />
            </form>
          ) : (
            <h3 className="truncate font-semibold" title={a.nombre}>{a.nombre}</h3>
          )}
          <p className="truncate text-xs text-tenue">{[fr(a.estiloNombre), a.origen === "foto" && t("desdeFoto"), a.versiones.length > 0 && t("retoquesHechos", { n: a.versiones.length })].filter(Boolean).join(" · ")}</p>
        </div>
        <MenuOpciones etiqueta={t("masOpciones", { nombre: a.nombre })} opciones={[
          { texto: t("renombrar"), alPulsar: () => { setNuevoNombre(a.nombre); setRenombrando(true); }, desactivada: ocupado },
          ...(a.puedeDeshacer ? [{ texto: t("deshacer"), alPulsar: () => { if (confirm(t("confirmarDeshacer"))) void hacer(() => patch({ deshacer: true })); }, desactivada: ocupado || !!retocando }] : []),
          { texto: t("borrar"), peligro: true, desactivada: ocupado || !!retocando, alPulsar: () => {
            if (confirm(t("confirmarBorrar", { nombre: a.nombre }))) void hacer(() => pedir(`/api/avatares/${a.id}`, { method: "DELETE" }));
          } },
        ]} />
      </div>
    );
  }

  function ventanaRetocar() {
    return (
      <Ventana abierta={ventana === "retocar"} cerrar={() => setVentana(null)} titulo={t("retocarA", { nombre: a.nombre })} ancho="40rem">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.retrato} alt={t("retrato", { nombre: a.nombre })} className="hidden aspect-[832/1216] w-full rounded-lg object-cover sm:block" />
          <form className="space-y-3" onSubmit={(ev) => {
            ev.preventDefault();
            void hacer(() => postJson(`/api/avatares/${a.id}`, { instruccion })).then((ok) => { if (ok) { setVentana(null); setInstruccion(""); } });
          }}>
            <label className="block text-sm" htmlFor={`ret-${a.id}`}>{t("queLeCambias")}</label>
            <input id={`ret-${a.id}`} autoFocus className="campo" maxLength={400} value={instruccion} onChange={(ev) => setInstruccion(ev.target.value)} placeholder={t("placeholderRetoque")} />
            <div className="flex flex-wrap gap-1.5">
              {RETOQUES.map((x) => <button key={x} type="button" className="opcion text-xs" aria-pressed={instruccion === tRet(x)} onClick={() => setInstruccion(tRet(x))}>{tRet(x)}</button>)}
            </div>
            <AvisoTarjeta g={guarde} />
            {error && <Aviso tipo="error">{error}</Aviso>}
            <div className="flex justify-end">
              <button type="submit" className="boton boton-primario" disabled={ocupado || instruccion.trim().length < 3 || faltaGuardar.length > 0} aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined}>{t("retocar")}</button>
            </div>
            <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
          </form>
        </div>
      </Ventana>
    );
  }

  /** Mejorar el retrato: lo amplía sin cambiar la cara. Sale como una opción más, y se elige mirando. */
  function ventanaMejorar() {
    return (
      <Ventana abierta={ventana === "mejorar"} cerrar={() => setVentana(null)} titulo={t("mejorarA", { nombre: a.nombre })} ancho="40rem">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.retrato} alt={t("retrato", { nombre: a.nombre })} className="hidden aspect-[832/1216] w-full rounded-lg object-cover sm:block" />
          <form className="space-y-3" onSubmit={(ev) => {
            ev.preventDefault();
            void hacer(() => postJson(`/api/avatares/${a.id}`, { mejorar: { factor: ampliar } })).then((ok) => { if (ok) setVentana(null); });
          }}>
            <p className="text-sm text-tenue">{t("queHaceMejorar")}</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("cuantoAmpliar")}>
              {AMPLIAR_POR.map((x) => (
                <button key={x} type="button" role="radio" aria-checked={ampliar === x} className="opcion text-xs" onClick={() => setAmpliar(x)}>{t("ampliarX", { n: x })}</button>
              ))}
            </div>
            <AvisoTarjeta g={guarde} />
            {error && <Aviso tipo="error">{error}</Aviso>}
            <div className="flex justify-end">
              <button type="submit" className="boton boton-primario" disabled={ocupado || faltaGuardar.length > 0} aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined}>{t("mejorar")}</button>
            </div>
            <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
          </form>
        </div>
      </Ventana>
    );
  }

  function retratoAvatar() {
    return (
      <div className="relative">
        <button type="button" className="block w-full cursor-zoom-in" aria-label={t("verGrande", { nombre: a.nombre })} onClick={verGrande}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={chico} src={a.retrato} alt="" className={`aspect-[832/1216] w-full object-cover ${retocando ? "opacity-60" : ""}`} />
        </button>
        {retocando && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 space-y-1 bg-black/60 p-2 text-white">
            <p className="text-xs">{mejorando ? t("mejorando") : trabajo.estado === "pendiente" ? t("retoqueEnEspera") : trabajo.etapa || t("retocando")}</p>
            <Barra valor={trabajo.progreso} />
          </div>
        )}
      </div>
    );
  }

  function accionesAvatar() {
    return (
      <div className="mt-auto space-y-1.5">
        {!a.retoque && (a.origen === "foto"
          ? <Link className="boton boton-primario w-full" href={videoCon(a.id)}>{t("crearVideo")}</Link>
          : <button type="button" className="boton boton-primario w-full" onClick={() => abrir("video")}>{t("crearVideo")}</button>)}
        <button type="button" className="boton w-full" onClick={() => abrir("3d")}>
          {enCurso(trabajo3d?.estado) ? t("haciendo3d", { n: Math.round(trabajo3d!.progreso * 100) }) : t(a.modelo3d ? "ver3d" : "hacer3d")}
        </button>
        {a.retoque && !retocando ? (
          <button type="button" className="boton boton-primario w-full" onClick={() => abrir("retoque")}>{t("elegirRetoque")}</button>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            <SoloAvanzado><button type="button" className="boton w-full" disabled={!!retocando} onClick={() => abrir("mejorar")}>{t("mejorar")}</button></SoloAvanzado>
            <SoloAvanzado><button type="button" className="boton w-full" disabled={!listo || !!retocando} onClick={() => abrir("retocar")}>{t("retocar")}</button></SoloAvanzado>
          </div>
        )}
      </div>
    );
  }

  return (
    <article id={`avatar-${a.id}`} className="tarjeta flex flex-col overflow-hidden">
      {retratoAvatar()}
      <div className="flex flex-1 flex-col gap-2 p-3">
        {encabezadoAvatar()}

        <button type="button" className={`flex w-full items-center gap-2 rounded-[var(--radius-control)] border px-2 py-1.5 text-left text-xs hover:bg-white/5 ${a.voz ? "border-borde" : "border-amber-500/50 text-amber-300"}`}
          disabled={ocupado} onClick={() => abrir("voz")} aria-label={a.voz ? t("cambiarVozDe", { nombre: a.voz.nombre }) : t("elegirVoz")}>
          <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          <span className="min-w-0 flex-1 truncate">{a.voz ? a.voz.nombre : t("sinVoz")}</span>
          <span className="text-tenue" aria-hidden="true">›</span>
        </button>

        {trabajo?.estado === "fallido" && !a.retoque && (
          <Aviso tipo="error">{mejorando ? t("noSePudoMejorar") : trabajo.error ? t("noSePudoRetocarConError", { error: trabajo.error }) : t("noSePudoRetocar")}</Aviso>
        )}
        {error && !ventana && <Aviso tipo="error">{error}</Aviso>}

        {accionesAvatar()}
      </div>
      {conMarca && <AsignarNegocio clave={`avatares:${a.id}`} negocioId={a.negocioId} alCambiar={async () => cambio()} />}

      <Ventana abierta={ventana === "ver"} cerrar={cerrarGrande} titulo={a.nombre} ancho="34rem">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={grande} src={a.retrato} alt={t("retrato", { nombre: a.nombre })} className="mx-auto max-h-[70dvh] rounded-lg object-contain" />
      </Ventana>

      <Ventana abierta={ventana === "voz"} cerrar={() => setVentana(null)} titulo={t("vozDe", { nombre: a.nombre })}>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <ElegirVozAvatar valor={a.voz ?? null} nombreAvatar={a.nombre} cambiar={(v) => { setVozGuardada(false); void hacer(() => patch({ voz: v })).then(setVozGuardada); }} />
        <div className="sticky -bottom-5 -mx-5 -mb-5 flex items-center justify-between gap-3 border-t border-borde bg-panel px-5 py-3">
          <p role="status" className="min-w-0 text-sm text-verde">{vozGuardada && a.voz ? t("vozGuardada", { nombre: a.voz.nombre }) : ""}</p>
          <button type="button" className="boton boton-primario shrink-0" onClick={() => setVentana(null)}>{t("listo")}</button>
        </div>
      </Ventana>

      <Ventana abierta={ventana === "video"} cerrar={() => setVentana(null)} titulo={t("queVideo", { nombre: a.nombre })}>
        <ul className="space-y-2">
          {([["/nuevo", "habla"], ["/video-modelo", "posa"], ["/one-shot", "clip"]] as const).filter(([, tipo]) => tipo !== "posa" || a.posa).map(([pagina, tipo]) => (
            <li key={tipo}>
              <Link href={videoCon(a.id, pagina)} className="opcion-tarjeta p-3">
                <span className="block font-medium">{t(`videos.${tipo}.titulo`)}</span>
                <span className="block text-sm text-tenue">{t(`videos.${tipo}.detalle`)}</span>
              </Link>
            </li>
          ))}
        </ul>
        {!a.posa && <p className="text-xs text-tenue">{t("noPosa")}</p>}
      </Ventana>

      <Ventana abierta={ventana === "3d"} cerrar={() => setVentana(null)} titulo={t("en3d", { nombre: a.nombre })} ancho={a.modelo3d ? "60rem" : "40rem"}>
        <Avatar3d nombre={a.nombre} retrato={a.retrato} modelo={a.modelo3d} trabajo={trabajo3d} listo={listo} ocupado={ocupado} error={error} pedir={() => void hacer(() => postJson(`/api/avatares/${a.id}`, { en3d: true }))} />
      </Ventana>

      {ventanaRetocar()}

      {ventanaMejorar()}

      <Ventana abierta={ventana === "retoque" && !!a.retoque} cerrar={() => setVentana(null)} titulo={tr(a.retoque && esMejora(a.retoque.nota) ? "eligeMejora" : "elige")} ancho="52rem">
        {a.retoque && <ElegirRetoque avatar={a} ocupado={ocupado} elegir={(toma) => void hacer(() => patch({ elegirRetoque: toma })).then((ok) => { if (ok) setVentana(null); })} />}
      </Ventana>
    </article>
  );
}

/**
 * Después de retocar: el retrato actual y las opciones, lado a lado. Nada cambia hasta que la persona
 * elige; «Quedarme con el actual» descarta el retoque (por si salió raro: imagen doble, otro encuadre…).
 */
/** «Ampliar ×2»: la nota que deja mejorarAvatar (avatares.ts). */
const esMejora = (nota: string) => nota.startsWith("Ampliar ×");

function ElegirRetoque({ avatar: a, ocupado, elegir }: { avatar: AvatarV; ocupado: boolean; elegir: (toma: number | null) => void }) {
  const t = useTranslations("voces.avatares");
  const tr = useTranslations("voces.avatares.retoque");
  const r = a.retoque!;
  const mejora = esMejora(r.nota);
  // Con una sola opción, viene elegida: es lo que la persona pidió.
  const [elegida, setElegida] = useState<number | null>(r.opciones.length === 1 ? 1 : null);
  // Mejorar no se nota en chiquito: el tamaño dice qué cambió.
  const [medidas, setMedidas] = useState<Record<string, string>>({});
  return (
    <div className="space-y-3">
      <p className="text-sm text-tenue">{mejora ? tr("comparaMejora") : tr("pediste", { nota: r.nota })}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label={tr("opciones")}>
        {[{ toma: null as number | null, url: a.retrato, titulo: tr("actual") }, ...r.opciones.map((url, i) => ({ toma: i + 1 as number | null, url, titulo: mejora ? tr("mejorado") : t("opcion", { n: i + 1 }) }))].map((o) => (
          <button key={o.titulo} type="button" role="radio" aria-checked={elegida === o.toma}
            className="opcion-tarjeta overflow-hidden text-xs"
            onClick={() => setElegida(o.toma)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={o.url} alt="" className="aspect-[832/1216] w-full object-cover" onLoad={(ev) => { const { naturalWidth: w, naturalHeight: h } = ev.currentTarget; setMedidas((m) => ({ ...m, [o.url]: `${w} × ${h}` })); }} />
            <span className="block px-2 py-1 text-sm">{o.titulo}{mejora && medidas[o.url] && <span className="block text-xs tabular-nums text-tenue">{medidas[o.url]}</span>}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {elegida !== null && <button className="boton" disabled={ocupado} onClick={() => elegir(null)}>{tr(mejora ? "quedarmeActual" : "ninguna")}</button>}
        <button className="boton boton-primario" disabled={ocupado} onClick={() => elegir(elegida)}>{elegida === null ? tr("quedarmeActual") : mejora ? tr("usarMejorado") : tr("usarOpcion", { n: elegida })}</button>
      </div>
    </div>
  );
}
