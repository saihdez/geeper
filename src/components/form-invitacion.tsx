"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useCatalogoInvitaciones } from "@/i18n/invitaciones";
import { ruta } from "@/lib/web";
import { PLANTILLAS_INFO, MUSICA_INVITACION, TIPOS_INFO } from "@/lib/invitaciones/catalogo";
import { EFECTOS_SOBRE, PLANTILLAS, TIPOS, type EfectoSobre, type EstiloId, type Invitacion, type Tipo } from "@/lib/invitaciones/esquema";
import { type Tema } from "@/lib/invitaciones/tema";
import { Aviso, postJson, LineaFalta } from "./comun";
import { valoresPara } from "@/lib/presets";
import { usePerfil } from "./use-perfil";
import { PartesAngosta, usePaginado } from "./ventanas";
import { MusicaVistaPrevia } from "./musica-vista-previa";
import { opcionesDeZona, recordarZona, zonaLocal, zonaRecordada } from "@/lib/invitaciones/zonas";
import { EditorCronograma, filasDe, momentosDe, type FilaMomento } from "./invitacion-cronograma";

const SIN_CAMBIOS = () => () => {};

/** Las secciones del formulario, en orden. */
const PASOS = ["evento", "lugar", "programa", "diseno", "estilo", "fotoMusica", "textos", "detalles", "confirmar"] as const;
type Paso = (typeof PASOS)[number];
/** Las que ya vienen listas: no tienen nada obligatorio. */
const OPCIONALES: readonly Paso[] = ["programa", "diseno", "estilo", "fotoMusica", "textos", "detalles"];

const IDEAS = ["bosque", "mar", "estrellas", "princesas", "gala", "jardin"] as const;

/** Muestra chiquita de un estilo: fondo, sobre y sello. */
function MuestraEstilo({ c }: { c: { fondo: string; fondo2: string; sobre: string; sello: string } }) {
  return (
    <div className="flex h-24 items-center justify-center rounded-lg" style={{ background: `radial-gradient(circle at 50% 0%, ${c.fondo2}, ${c.fondo})` }} aria-hidden>
      <div className="relative h-12 w-[4.5rem] rounded" style={{ background: c.sobre }}>
        <div className="absolute inset-x-0 top-0 h-7" style={{ background: c.sobre, filter: "brightness(1.15)", clipPath: "polygon(0 0,100% 0,50% 100%)" }} />
        <div className="absolute left-1/2 top-7 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: c.sello }} />
      </div>
    </div>
  );
}

/** Lo que llegó de un formulario de Google con algún dato por corregir (formularios.ts). */
export interface BorradorFormulario {
  formulario: string;
  datos: Partial<Omit<Invitacion, "lugar" | "dressCode">> & { lugar?: Partial<Invitacion["lugar"]>; dressCode?: Partial<Invitacion["dressCode"]> };
}

type DatosIniciales = BorradorFormulario["datos"] | undefined;

function useEvento(ini: DatosIniciales) {
  const [tipo, setTipo] = useState<Tipo>(ini?.tipo ?? "boda");
  const [nombres, setNombres] = useState(ini?.nombres ?? "");
  const [titulo, setTitulo] = useState(ini?.titulo ?? "");
  const [fecha, setFecha] = useState(ini?.fecha ?? "");
  const [hora, setHora] = useState(ini?.hora ?? "18:00");
  // Al crear: la última que eligió aquí; si nunca eligió, la del equipo.
  const recordada = useSyncExternalStore(SIN_CAMBIOS, zonaRecordada, () => null);
  const [zonaElegida, setZona] = useState<string | null>(null);
  const zona = zonaElegida ?? ini?.zona ?? recordada ?? zonaLocal();
  const [lugarNombre, setLugarNombre] = useState(ini?.lugar?.nombre ?? "");
  const [direccion, setDireccion] = useState(ini?.lugar?.direccion ?? "");
  const [mapa, setMapa] = useState(ini?.lugar?.mapa ?? "");
  const [waze, setWaze] = useState(ini?.lugar?.waze ?? "");
  const [cronograma, setCronograma] = useState<FilaMomento[]>(() => filasDe(ini?.cronograma));
  const [formatoHora, setFormatoHora] = useState<"12" | "24">(ini?.formatoHora ?? "12");
  const [whatsapp, setWhatsapp] = useState(ini?.whatsapp ?? "");
  const [mensaje, setMensaje] = useState(ini?.mensaje ?? "");
  // «Tu negocio» da el tipo de partida y el WhatsApp, sólo en una invitación nueva y sin pisar lo que ya se escribió.
  const { perfil } = usePerfil();
  const [aplicadoPerfil, setAplicadoPerfil] = useState(false);
  if (perfil && !aplicadoPerfil && !ini) {
    setAplicadoPerfil(true);
    const v = valoresPara(perfil, "invitaciones");
    setTipo(v.tipo);
    setMensaje((m) => m || TIPOS_INFO[v.tipo].mensajes[0]);
    if (/^[+\d\s().-]{8,}$/.test(v.whatsapp)) setWhatsapp((w) => w || v.whatsapp);
  }
  const [ideasIa, setIdeasIa] = useState<string[]>([]);
  const [pensando, setPensando] = useState(false);
  const [duracion, setDuracion] = useState(String(ini?.duracionHoras ?? 5));
  const digitos = whatsapp.replace(/\D/g, "");
  return {
    tipo, setTipo, nombres, setNombres, titulo, setTitulo, fecha, setFecha, hora, setHora, zona, setZona,
    lugarNombre, setLugarNombre, direccion, setDireccion, mapa, setMapa, waze, setWaze,
    cronograma, setCronograma, formatoHora, setFormatoHora, duracion, setDuracion,
    whatsapp, setWhatsapp, digitos, perfil, mensaje, setMensaje, ideasIa, setIdeasIa, pensando, setPensando,
  };
}

type Evento = ReturnType<typeof useEvento>;

function useDiseno(ini: DatosIniciales, tipo: Tipo) {
  const [colorBoton, setColorBoton] = useState<string | undefined>(ini?.colorBoton);
  const [plantilla, setPlantilla] = useState<EstiloId | "">(ini?.plantilla ?? "");
  const [tema, setTema] = useState<Tema | null>(ini?.tema ?? null);
  const [idea, setIdea] = useState(ini?.tema?.idea ?? "");
  const [disenando, setDisenando] = useState(false);
  const [avisoTema, setAvisoTema] = useState<string | null>(null);
  const [efectoSobre, setEfectoSobre] = useState<EfectoSobre>(ini?.efectoSobre ?? "auto");
  const info = TIPOS_INFO[tipo];
  const estilo: EstiloId = plantilla === "tema" && !tema ? info.plantilla : plantilla || info.plantilla;
  const base = PLANTILLAS_INFO[estilo === "tema" ? info.plantilla : estilo];
  const dressSugerido = estilo === "tema" && tema?.dress.length ? tema.dress : base.dress;
  return {
    colorBoton, setColorBoton, setPlantilla, tema, setTema, idea, setIdea,
    disenando, setDisenando, avisoTema, setAvisoTema, efectoSobre, setEfectoSobre,
    info, estilo, dressSugerido,
  };
}

type Diseno = ReturnType<typeof useDiseno>;

function useFoto(ini: DatosIniciales) {
  const [textoFoto, setTextoFoto] = useState<{ titulo?: string; nombres?: string; fecha?: string } | undefined>(ini?.textoFoto);
  const [foto, setFoto] = useState<File | null>(null);
  const [quitarFoto, setQuitarFoto] = useState(false);
  const [fotoIdea, setFotoIdea] = useState("");
  return { foto, setFoto, quitarFoto, setQuitarFoto, fotoIdea, setFotoIdea, textoFoto, setTextoFoto };
}

function useMusica(inicial: Invitacion | undefined, tipo: Tipo, enlace = "") {
  const [musicaModo, setMusicaModo] = useState<"libre" | "enlace" | "archivo" | "ninguna">(
    !inicial ? (enlace ? "enlace" : "libre") : inicial.musicaLibre ? "libre" : inicial.musica.tipo === "archivo" ? "archivo" : inicial.musica.tipo === "ninguna" ? "ninguna" : "enlace",
  );
  // Vacía = la canción que va con el tipo de evento.
  const [pistaElegida, setPistaElegida] = useState(inicial?.musicaLibre ?? "");
  const [musicaEnlace, setMusicaEnlace] = useState(enlace);
  const [audio, setAudio] = useState<File | null>(null);
  const [audioInicio, setAudioInicio] = useState(0);
  const [permiso, setPermiso] = useState(false);
  const pista = pistaElegida || TIPOS_INFO[tipo].musica;
  const tieneAudioPropio = inicial?.musica.tipo === "archivo";
  return {
    musicaModo, setMusicaModo, pista, setPistaElegida, musicaEnlace, setMusicaEnlace,
    audio, setAudio, audioInicio, setAudioInicio, permiso, setPermiso, tieneAudioPropio,
  };
}

function useDetalles(ini: DatosIniciales, diseno: Diseno) {
  const { dressSugerido } = diseno;
  const [dressEstilo, setDressEstilo] = useState(ini?.dressCode?.estilo ?? "");
  const [usarColores, setUsarColores] = useState((ini?.dressCode?.colores?.length ?? 0) > 0);
  const [colores, setColores] = useState<string[]>(ini?.dressCode?.colores?.length ? ini.dressCode.colores : []);
  const [evitar, setEvitar] = useState(ini?.dressCode?.evitar ?? "");
  const [confirmarAntes, setConfirmarAntes] = useState(ini?.confirmarAntes ?? "");
  const [pases, setPases] = useState(ini?.pases ? String(ini.pases) : "");
  const [regalos, setRegalos] = useState(ini?.regalos ?? "");
  const [hashtag, setHashtag] = useState(ini?.hashtag ?? "");
  const coloresDress = usarColores ? (colores.length ? colores : dressSugerido) : [];
  return {
    dressEstilo, setDressEstilo, usarColores, setUsarColores, colores, setColores, coloresDress,
    evitar, setEvitar, confirmarAntes, setConfirmarAntes, pases, setPases,
    regalos, setRegalos, hashtag, setHashtag,
  };
}

type Detalles = ReturnType<typeof useDetalles>;
type VistaPrevia = { setPrevia: (html: string | null) => void };

function CamposEvento({ evento, inicial, setPrevia }: VistaPrevia & { evento: Evento; inicial?: Invitacion }) {
  const t = useTranslations("invitaciones.form");
  const idioma = useLocale();
  const cat = useCatalogoInvitaciones();
  const {
    tipo, setTipo, nombres, setNombres, titulo, setTitulo, fecha, setFecha, hora, setHora, zona, setZona,
    duracion, setDuracion, setIdeasIa,
  } = evento;
  const hoy = useMemo(() => new Date().toISOString().slice(0, 10), []);

  return (
    <>
      <section>
        <h2 className="mb-2 font-medium">{t("p1")}</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t("tipoEvento")}>
          {TIPOS.map((k) => (
            <label key={k} className={`boton cursor-pointer justify-center max-sm:px-1! max-sm:text-center max-sm:text-xs ${tipo === k ? "boton-primario" : ""}`}>
              <input type="radio" name="inv-tipo" className="sr-only" checked={tipo === k} onChange={() => { setTipo(k); setIdeasIa([]); }} />
              {cat.tipo(k)}
            </label>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-medium max-sm:hidden">{t("p2")}</h2>
        <label className="etiqueta" htmlFor="inv-nombres">{tipo === "boda" ? t("nombresBoda") : t("nombres")}</label>
        <input id="inv-nombres" className="campo" value={nombres} maxLength={80} onChange={(e) => setNombres(e.target.value)} placeholder={tipo === "boda" ? t("ejemploBoda") : t("ejemploNombre")} required />
        <label className="etiqueta mt-3" htmlFor="inv-titulo">{t("titulo")}</label>
        <input id="inv-titulo" className="campo" maxLength={60} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={TIPOS_INFO[tipo].titulo} />
      </section>

      <section>
        <h2 className="mb-2 font-medium max-sm:hidden">{t("p3")}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_8rem_1.4fr]">
          <div>
            <label className="etiqueta" htmlFor="inv-fecha">{t("dia")}</label>
            <input id="inv-fecha" type="date" className="campo" min={inicial ? undefined : hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} required />
          </div>
          <div>
            <label className="etiqueta" htmlFor="inv-hora">{t("hora")}</label>
            <input id="inv-hora" type="time" className="campo" value={hora} onChange={(e) => setHora(e.target.value)} required />
          </div>
          <div>
            <label className="etiqueta" htmlFor="inv-duracion">{t("duracion")}</label>
            <input id="inv-duracion" type="number" min={1} max={24} className="campo" value={duracion} onChange={(e) => setDuracion(e.target.value)} />
          </div>
          <div className="min-w-0">
        <label className="etiqueta" htmlFor="inv-zona">{t("zona")}</label>
        <select id="inv-zona" className="campo" value={zona} onChange={(e) => { setZona(e.target.value); recordarZona(e.target.value); setPrevia(null); }}>
          {opcionesDeZona(zona, idioma).map((z) => <option key={z.zona} value={z.zona}>{z.nombre}</option>)}
        </select>
          </div>
        </div>
        <p className="mt-1 text-xs text-tenue">{t("zonaAyuda")}</p>
      </section>
    </>
  );
}

function CamposLugar({ evento }: { evento: Evento }) {
  const t = useTranslations("invitaciones.form");
  const { lugarNombre, setLugarNombre, direccion, setDireccion, mapa, setMapa, waze, setWaze } = evento;
  return (
      <section>
        <h2 className="mb-2 font-medium">{t("p4")}</h2>
        <label className="etiqueta" htmlFor="inv-lugar">{t("lugar")}</label>
        <input id="inv-lugar" className="campo" value={lugarNombre} maxLength={100} onChange={(e) => setLugarNombre(e.target.value)} placeholder={t("lugarEjemplo")} required />
        <label className="etiqueta mt-3" htmlFor="inv-direccion">{t("direccion")}</label>
        <input id="inv-direccion" className="campo" value={direccion} maxLength={200} onChange={(e) => setDireccion(e.target.value)} placeholder={t("direccionEjemplo")} />
        <label className="etiqueta mt-3" htmlFor="inv-mapa">{t("mapa")}</label>
        <input id="inv-mapa" className="campo" inputMode="url" value={mapa} onChange={(e) => setMapa(e.target.value)} placeholder="https://maps.app.goo.gl/…" />
        <p className="mt-1 text-xs text-tenue">{t("mapaAyuda")}</p>
        <label className="etiqueta mt-3" htmlFor="inv-waze">{t("waze")}</label>
        <input id="inv-waze" className="campo" inputMode="url" value={waze} onChange={(e) => setWaze(e.target.value)} placeholder="https://waze.com/ul/…" />
        <p className="mt-1 text-xs text-tenue">{t("wazeAyuda")}</p>
      </section>
  );
}

function CamposPrograma({ evento, setPrevia }: VistaPrevia & { evento: Evento }) {
  const t = useTranslations("invitaciones.form");
  const { tipo, nombres, hora, setHora, lugarNombre, cronograma, setCronograma, formatoHora, setFormatoHora, duracion } = evento;
  return (
    <section>
      <h2 className="mb-2 font-medium">{t("cronograma")}</h2>
      <EditorCronograma filas={cronograma} cambiar={(f) => { setCronograma(f); setPrevia(null); }}
            contexto={{ tipo, hora, duracionHoras: Number(duracion) || 5, nombres, lugar: lugarNombre }}
            alCambiarHora={(h) => { setHora(h); setPrevia(null); }}
            formato={formatoHora} alCambiarFormato={(f) => { setFormatoHora(f); setPrevia(null); }} />
    </section>
  );
}

function CamposConfirmar({ evento, detalles }: { evento: Evento; detalles: Detalles }) {
  const t = useTranslations("invitaciones.form");
  const { fecha, whatsapp, setWhatsapp, digitos } = evento;
  const { confirmarAntes, setConfirmarAntes, pases, setPases } = detalles;
  return (
    <>
      <section>
        <h2 className="mb-2 font-medium">{t("p5")}</h2>
        <label className="etiqueta" htmlFor="inv-wa">{t("whatsapp")}</label>
        <input id="inv-wa" className="campo" inputMode="tel" autoComplete="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="52 55 1234 5678" required />
        <p className={`mt-1 text-xs ${whatsapp && digitos.length < 8 ? "text-red-400" : "text-tenue"}`}>
          {t("whatsappAyuda")}
        </p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="etiqueta" htmlFor="inv-limite">{t("confirmarAntes")}</label>
          <input id="inv-limite" type="date" className="campo" value={confirmarAntes} max={fecha || undefined} onChange={(e) => setConfirmarAntes(e.target.value)} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="inv-pases">{t("pases")}</label>
          <input id="inv-pases" type="number" min={1} max={20} className="campo" value={pases} onChange={(e) => setPases(e.target.value)} placeholder={t("sinLimite")} />
        </div>
      </div>
    </>
  );
}

function EditorTema({ evento, diseno, detalles, setPrevia }: VistaPrevia & {
  evento: Evento; diseno: Diseno; detalles: Detalles;
}) {
  const t = useTranslations("invitaciones.form");
  const cat = useCatalogoInvitaciones();
  const { tipo, nombres, perfil, mensaje, setMensaje } = evento;
  const { dressEstilo, setDressEstilo, colores, setUsarColores } = detalles;
  const {
    setPlantilla, tema, setTema, idea, setIdea, disenando, setDisenando, avisoTema, setAvisoTema,
    info, estilo,
  } = diseno;

  /** Pone el tema y, si la persona no los escribió, su mensaje y su dress code. */
  function usarTema(nuevo: Tema) {
    setTema(nuevo);
    setPlantilla("tema");
    setPrevia(null);
    if (nuevo.mensaje && (!mensaje.trim() || mensaje === tema?.mensaje || info.mensajes.includes(mensaje))) setMensaje(nuevo.mensaje);
    if (nuevo.dress.length && !colores.length) setUsarColores(true);
    if (nuevo.dressEstilo && (!dressEstilo.trim() || dressEstilo === tema?.dressEstilo)) setDressEstilo(nuevo.dressEstilo);
  }

  async function disenarTema(sinIa = false) {
    setDisenando(true);
    setAvisoTema(null);
    try {
      const r = await postJson<{ tema: Tema; conIa: boolean; aviso?: string }>("/api/invitaciones/tema", { idea, tipo, nombres, sinIa });
      usarTema(r.tema);
      setAvisoTema(r.aviso ?? null);
    } catch (e) {
      setAvisoTema(e instanceof Error ? e.message : String(e));
    } finally {
      setDisenando(false);
    }
  }

  /** Sólo los adornos: los colores de texto y fondo se quedan, para que se siga leyendo. */
  function coloresDelNegocio(c: { principal: string; secundario?: string }) {
    if (!tema) return;
    setTema({ ...tema, colores: { ...tema.colores, acento: c.principal, sello: c.principal, sobre: c.secundario ?? tema.colores.sobre } });
    setPrevia(null);
  }

  function cambiarColorTema(clave: keyof Tema["colores"], valor: string) {
    if (!tema) return;
    setTema({ ...tema, colores: { ...tema.colores, [clave]: valor } });
    setPrevia(null);
  }

  return (
    <section>
      <h2 className="mb-2 font-medium">{t("p6")}</h2>
      <label className="etiqueta" htmlFor="inv-idea">{t("idea")}</label>
      <textarea id="inv-idea" className="campo min-h-20" maxLength={300} value={idea} onChange={(e) => setIdea(e.target.value)}
        placeholder={t("ideaEjemplo")} />
      <div className={`mt-2 flex flex-wrap gap-2 ${tema ? "max-sm:hidden" : ""}`} aria-label={t("ideasEjemplo")}>
        {IDEAS.slice(0, 3).map((k) => <button key={k} type="button" className="rounded-full border border-borde px-3 py-1 text-xs text-tenue hover:text-white" onClick={() => setIdea(t(`ideas.${k}`))}>{t(`ideas.${k}`)}</button>)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <SelectorModelo tarea="invitacion" />
        <button type="button" className="boton boton-primario" disabled={disenando || idea.trim().length < 3} onClick={() => disenarTema()}>
          {disenando ? t("disenando") : tema && estilo === "tema" ? t("otraVersion") : t("disenar")}
        </button>
        {tema && estilo === "tema" && <button type="button" className="boton" onClick={() => setPlantilla(info.plantilla)}>{t("quitarTema")}</button>}
      </div>
      <p className="mt-1 text-xs text-tenue">{t("temaIa")}</p>
      {avisoTema && <div className="mt-2"><Aviso tipo="alerta">{avisoTema}</Aviso></div>}
      {tema && estilo === "tema" && (
        <div className="tarjeta mt-3 flex flex-wrap items-center gap-4 p-3">
          <div className="w-28 shrink-0"><MuestraEstilo c={tema.colores} /></div>
          <div className="min-w-0 flex-1 space-y-1 text-sm">
            <p className="font-medium">{tema.nombre}</p>
            <p className="text-xs text-tenue">{t("temaResumen", { adornos: cat.adorno(tema.adorno), animacion: tema.particulas === "ninguna" ? cat.particulas("ninguna") : t("fondoCon", { que: cat.particulas(tema.particulas) }), letras: tema.letras.titulos })}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {(["fondo", "tarjeta", "acento", "sobre", "sello"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1 text-xs text-tenue">
                  <input type="color" aria-label={t("colorDe", { que: t(`colores.${k}`) })} value={tema.colores[k]} onChange={(e) => cambiarColorTema(k, e.target.value)} className="h-7 w-9 cursor-pointer rounded" />{t(`colores.${k}`)}
                </label>
              ))}
              {perfil?.colores && (
                <button type="button" className="boton py-0.5 text-xs" onClick={() => coloresDelNegocio(perfil.colores!)}>{t("coloresNegocio", { nombre: perfil.nombre })}</button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function AjustesEstilo({ diseno, inicial, setPrevia }: VistaPrevia & { diseno: Diseno; inicial?: Invitacion }) {
  const t = useTranslations("invitaciones.form");
  const cat = useCatalogoInvitaciones();
  const { tema, estilo, setPlantilla, info, colorBoton, setColorBoton, efectoSobre, setEfectoSobre } = diseno;
  return (
    <>
      <fieldset>
        <legend className="etiqueta">{t("estilo")}</legend>
        <div className={`grid grid-cols-2 gap-3 ${tema ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
          {tema && (
            <label className={`tarjeta cursor-pointer p-2 ${estilo === "tema" ? "ring-2 ring-cyan-600" : ""}`}>
              <input type="radio" name="inv-estilo" className="sr-only" checked={estilo === "tema"} onChange={() => setPlantilla("tema")} />
              <MuestraEstilo c={tema.colores} />
              <span className="mt-2 block text-sm font-medium">{tema.nombre}</span>
              <span className="block text-xs text-tenue">{t("tuTema")}</span>
            </label>
          )}
          {PLANTILLAS.map((p) => (
            <label key={p} className={`tarjeta cursor-pointer p-2 ${estilo === p ? "ring-2 ring-cyan-600" : ""}`}>
              <input type="radio" name="inv-estilo" className="sr-only" checked={estilo === p} onChange={() => { setPlantilla(p); setPrevia(null); }} />
              <MuestraEstilo c={PLANTILLAS_INFO[p].colores} />
              <span className="mt-2 block text-sm font-medium">{cat.plantilla(p)}{p === info.plantilla ? ` ${t("recomendado")}` : ""}</span>
              <span className="block text-xs text-tenue max-sm:hidden">{cat.plantillaDesc(p)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
      <div>
        <p className="etiqueta">{t("colorBoton")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!colorBoton}
              onChange={(e) => { setColorBoton(e.target.checked ? ((estilo === "tema" && tema ? tema.colores : PLANTILLAS_INFO[estilo as keyof typeof PLANTILLAS_INFO]?.colores)?.tinta ?? "#333333") : undefined); setPrevia(null); }} />
            {t("colorBotonAuto")}
          </label>
          {colorBoton && (
            <input type="color" aria-label={t("colorBoton")} value={colorBoton} className="h-9 w-12 cursor-pointer rounded"
              onChange={(e) => { setColorBoton(e.target.value); setPrevia(null); }} />
          )}
        </div>
        <p className="mt-1 text-xs text-tenue max-sm:hidden">{t("colorBotonAyuda")}</p>
      </div>

      <div>
        <label className="etiqueta" htmlFor="inv-efecto">{t("efecto")}</label>
        <select id="inv-efecto" className="campo" value={efectoSobre} onChange={(e) => setEfectoSobre(e.target.value as EfectoSobre)}>
          {EFECTOS_SOBRE.filter((k) => k !== "propio" || inicial?.efectoPropio).map((k) => <option key={k} value={k}>{cat.efecto(k)}</option>)}
        </select>
        <p className="mt-1 text-xs text-tenue">{t("efectoAyuda")}</p>
      </div>
      </div>
    </>
  );
}

function CamposFoto({ imagen, diseno, inicial, setPrevia }: VistaPrevia & {
  imagen: ReturnType<typeof useFoto>; diseno: Diseno; inicial?: Invitacion;
}) {
  const t = useTranslations("invitaciones.form");
  const { tema, estilo } = diseno;
  const { foto, setFoto, quitarFoto, setQuitarFoto, fotoIdea, setFotoIdea, textoFoto, setTextoFoto } = imagen;
  return (
    <div>
      <label className="etiqueta" htmlFor="inv-foto">{t("foto")}</label>
      <input id="inv-foto" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/avif" className="campo" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
      {inicial?.foto && !foto && (
        <label className="mt-1 flex items-center gap-2 text-sm"><input type="checkbox" checked={quitarFoto} onChange={(e) => setQuitarFoto(e.target.checked)} />{t("quitarFoto")}</label>
      )}
      <p className="mt-1 text-xs text-tenue">{t("fotoAyuda")}</p>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!textoFoto} onChange={(e) => { setTextoFoto(e.target.checked ? {} : undefined); setPrevia(null); }} />
        {t("textoFoto")}
      </label>
      {textoFoto && (
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {(["titulo", "nombres", "fecha"] as const).map((k) => (
            <input key={k} className="campo" aria-label={t(`textoFoto_${k}`)} maxLength={k === "titulo" ? 60 : 80}
              placeholder={t(`textoFoto_${k}`)} value={textoFoto[k] ?? ""}
              onChange={(e) => setTextoFoto({ ...textoFoto, [k]: e.target.value })} />
          ))}
        </div>
      )}
      {textoFoto && <p className="mt-1 text-xs text-tenue">{t("textoFotoAyuda")}</p>}
      {!foto && (
        <>
          <label className="etiqueta mt-3" htmlFor="inv-foto-ia">{t("fotoIa")}</label>
          <input id="inv-foto-ia" className="campo" maxLength={400} value={fotoIdea} onChange={(e) => setFotoIdea(e.target.value)}
            placeholder={tema && estilo === "tema" ? t("fotoEjemploTema", { idea: tema.idea || tema.nombre }) : t("fotoEjemplo")} />
          <p className="mt-1 text-xs text-tenue">{t("fotoIaAyuda")}</p>
        </>
      )}
    </div>
  );
}

function CamposMensaje({ evento, diseno, setError }: {
  evento: Evento; diseno: Diseno; setError: (error: string | null) => void;
}) {
  const t = useTranslations("invitaciones.form");
  const { tipo, nombres, mensaje, setMensaje, ideasIa, setIdeasIa, pensando, setPensando } = evento;
  const { tema, estilo, info } = diseno;
  async function ideasConIa() {
    setPensando(true);
    setError(null);
    try {
      const r = await postJson<{ mensajes: string[] }>("/api/invitaciones/mensaje", { tipo, nombres: nombres.trim() || info.nombre });
      setIdeasIa(r.mensajes);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(false);
    }
  }

  const { pagina, botones } = usePaginado([...new Set([...(estilo === "tema" && tema?.mensaje ? [tema.mensaje] : []), ...info.mensajes, ...ideasIa])], [4, 2]);

  return (
    <fieldset>
      <legend className="etiqueta">{t("mensaje")}</legend>
      <div className="space-y-2">
        {pagina.map((m) => (
          <label key={m} className={`tarjeta flex cursor-pointer gap-2 p-3 text-sm ${mensaje === m ? "ring-2 ring-cyan-600" : ""}`}>
            <input type="radio" name="inv-mensaje" className="mt-1" checked={mensaje === m} onChange={() => setMensaje(m)} />
            <span>{m}</span>
          </label>
        ))}
        {botones}
      </div>
      <label className="etiqueta mt-3" htmlFor="inv-mensaje">{t("mensajeEscribe")}</label>
      <textarea id="inv-mensaje" className="campo min-h-20" maxLength={600} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder={info.mensajes[0]} />
      <SelectorModelo tarea="invitacion" />
      <button type="button" className="boton mt-2" onClick={ideasConIa} disabled={pensando}>{pensando ? t("pensando") : t("conIa")}</button>
      <p className="mt-1 text-xs text-tenue">{t("conIaAyuda")}</p>
    </fieldset>
  );
}

function CamposMusica({ musica }: { musica: ReturnType<typeof useMusica> }) {
  const t = useTranslations("invitaciones.form");
  const cat = useCatalogoInvitaciones();
  const {
    musicaModo, setMusicaModo, pista, setPistaElegida, musicaEnlace, setMusicaEnlace,
    audio, setAudio, audioInicio, setAudioInicio, permiso, setPermiso, tieneAudioPropio,
  } = musica;
  return (
    <fieldset>
      <legend className="etiqueta">{t("musica")}</legend>
      <div className="flex flex-wrap gap-2">
        {(["libre", "enlace", "archivo", "ninguna"] as const).map((v) => (
          <label key={v} className={`boton cursor-pointer ${musicaModo === v ? "boton-primario" : ""}`}>
            <input type="radio" name="inv-musica" className="sr-only" checked={musicaModo === v} onChange={() => setMusicaModo(v)} />{t(`musicaModo.${v}`)}
          </label>
        ))}
      </div>
      {musicaModo === "libre" && (
        <div className="mt-2 space-y-2">
          <select aria-label={t("elegirCancion")} className="campo" value={pista} onChange={(e) => setPistaElegida(e.target.value)}>
            {MUSICA_INVITACION.map((m) => <option key={m.id} value={m.id}>{cat.musica(m.id)}</option>)}
          </select>
          <audio key={pista} controls preload="none" className="w-full" src={ruta(`/api/audio-libre/${pista}`)} aria-label={t("escuchar")} />
          <p className="text-xs text-tenue">{t("cancionLibre")}</p>
        </div>
      )}
      {musicaModo === "enlace" && (
        <>
          <input aria-label={t("enlaceCancion")} className="campo mt-2" inputMode="url" value={musicaEnlace} onChange={(e) => setMusicaEnlace(e.target.value)} placeholder="https://open.spotify.com/track/…" />
          <p className="mt-1 text-xs text-tenue">{t("enlaceAyuda")}</p>
        </>
      )}
      {musicaModo === "archivo" && (
        <div className="mt-2 space-y-2">
          {tieneAudioPropio && !audio && <p className="text-xs text-tenue">{t("yaTieneAudio")}</p>}
          <input aria-label={t("archivoAudio")} type="file" accept="audio/*" className="campo" onChange={(e) => setAudio(e.target.files?.[0] ?? null)} />
          {audio && (
            <>
              <label className="etiqueta" htmlFor="inv-inicio">{t("desdeSegundo")}</label>
              <input id="inv-inicio" type="number" min={0} max={600} className="campo w-32" value={audioInicio} onChange={(e) => setAudioInicio(Number(e.target.value))} />
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={permiso} onChange={(e) => setPermiso(e.target.checked)} />
                <span>{t("permiso")}
                  <span className="block text-xs text-tenue">{t("permisoAyuda")}</span></span>
              </label>
            </>
          )}
        </div>
      )}
    </fieldset>
  );
}

function CamposDetalles({ evento, diseno, detalles, setPrevia }: VistaPrevia & {
  evento: Evento; diseno: Diseno; detalles: Detalles;
}) {
  const t = useTranslations("invitaciones.form");
  const { tipo, nombres, fecha } = evento;
  const { tema, estilo, idea } = diseno;
  const {
    dressEstilo, setDressEstilo, usarColores, setUsarColores, setColores, coloresDress,
    evitar, setEvitar, regalos, setRegalos, hashtag, setHashtag,
  } = detalles;
  const [mejorandoTextos, setMejorandoTextos] = useState(false);
  const [textosAntes, setTextosAntes] = useState<{ dressEstilo: string; evitar: string; regalos: string; hashtag: string } | null>(null);
  const [notaTextos, setNotaTextos] = useState<{ texto: string; aviso: boolean } | null>(null);

  async function mejorarTextos() {
    setMejorandoTextos(true);
    setNotaTextos(null);
    const antes = { dressEstilo, evitar, regalos, hashtag };
    try {
      const r = await postJson<{ textos: typeof antes; nota?: string; aviso?: string }>("/api/invitaciones/textos", {
        tipo, nombres: nombres.trim(), fecha, idea: (estilo === "tema" && tema ? tema.idea || tema.nombre : idea).trim() || undefined, textos: antes,
      });
      setTextosAntes(antes);
      setDressEstilo(r.textos.dressEstilo);
      setEvitar(r.textos.evitar);
      setRegalos(r.textos.regalos);
      setHashtag(r.textos.hashtag);
      setPrevia(null);
      if (r.aviso || r.nota) setNotaTextos({ texto: (r.aviso ?? r.nota)!, aviso: !!r.aviso });
    } catch (e) {
      setNotaTextos({ texto: e instanceof Error ? e.message : String(e), aviso: true });
    } finally {
      setMejorandoTextos(false);
    }
  }

  function deshacerTextos() {
    if (!textosAntes) return;
    setDressEstilo(textosAntes.dressEstilo);
    setEvitar(textosAntes.evitar);
    setRegalos(textosAntes.regalos);
    setHashtag(textosAntes.hashtag);
    setTextosAntes(null);
    setNotaTextos(null);
    setPrevia(null);
  }

  return (
    <>
      <fieldset>
        <legend className="etiqueta">{t("vestimenta")}</legend>
        <input aria-label={t("vestimentaEstilo")} className="campo" value={dressEstilo} maxLength={40} onChange={(e) => setDressEstilo(e.target.value)} placeholder={t("vestimentaEjemplo")} />
        <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={usarColores} onChange={(e) => setUsarColores(e.target.checked)} />{t("sugerirColores")}</label>
        {usarColores && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {coloresDress.map((c, i) => (
              <input key={i} type="color" aria-label={t("colorN", { n: i + 1 })} value={c} className="h-10 w-12 cursor-pointer rounded"
                onChange={(e) => setColores(coloresDress.map((x, j) => (j === i ? e.target.value : x)))} />
            ))}
            {coloresDress.length < 4 && <button type="button" className="boton" onClick={() => setColores([...coloresDress, "#cccccc"])}>{t("masColor")}</button>}
            {coloresDress.length > 1 && <button type="button" className="boton" onClick={() => setColores(coloresDress.slice(0, -1))}>{t("menosColor")}</button>}
          </div>
        )}
        <input aria-label={t("coloresEvitar")} className="campo mt-2" value={evitar} maxLength={120} onChange={(e) => setEvitar(e.target.value)} placeholder={t("evitarEjemplo")} />
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="etiqueta" htmlFor="inv-regalos">{t("regalos")}</label>
          <textarea id="inv-regalos" className="campo min-h-16" maxLength={300} value={regalos} onChange={(e) => setRegalos(e.target.value)} placeholder={t("regalosEjemplo")} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="inv-hashtag">{t("hashtag")}</label>
          <input id="inv-hashtag" className="campo" maxLength={40} value={hashtag} onChange={(e) => setHashtag(e.target.value)} placeholder="#AnaYLuis2026" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton" disabled={mejorandoTextos} onClick={() => void mejorarTextos()}>
            {mejorandoTextos ? t("mejorandoTextos") : t("mejorarTextos")}
          </button>
          {textosAntes && !mejorandoTextos && <button type="button" className="boton" onClick={deshacerTextos}>{t("deshacerTextos")}</button>}
        </div>
        <p className="text-xs text-tenue">{t("mejorarTextosAyuda")}</p>
        {notaTextos && <Aviso tipo={notaTextos.aviso ? "alerta" : "info"}>{notaTextos.texto}</Aviso>}
      </div>
    </>
  );
}

function useValidacion(evento: Evento, musica: ReturnType<typeof useMusica>) {
  const t = useTranslations("invitaciones.form");
  const { nombres, fecha, hora, lugarNombre, digitos } = evento;
  const { musicaModo, audio, permiso } = musica;
  const faltan: { paso: Paso; que: string }[] = [];
  if (!nombres.trim()) faltan.push({ paso: "evento", que: t("faltaNombres") });
  if (!fecha) faltan.push({ paso: "evento", que: t("faltaDia") });
  if (!hora) faltan.push({ paso: "evento", que: t("faltaHora") });
  if (!lugarNombre.trim()) faltan.push({ paso: "lugar", que: t("faltaLugar") });
  if (musicaModo === "archivo" && audio && !permiso) faltan.push({ paso: "fotoMusica", que: t("faltaPermiso") });
  if (digitos.length < 8) faltan.push({ paso: "confirmar", que: t("faltaWhatsapp") });
  return { listo: faltan.length === 0, faltan };
}

export function FormInvitacion({ inicial, desde }: { inicial?: Invitacion; desde?: BorradorFormulario }) {
  const t = useTranslations("invitaciones.form");
  const router = useRouter();
  const ini = inicial ?? desde?.datos;
  const evento = useEvento(ini);
  const diseno = useDiseno(ini, evento.tipo);
  const imagen = useFoto(ini);
  const musica = useMusica(inicial, evento.tipo, ini?.musicaEnlace);
  const detalles = useDetalles(ini, diseno);
  const {
    tipo, nombres, titulo, fecha, hora, zona, lugarNombre, direccion, mapa, waze, cronograma,
    formatoHora, duracion, whatsapp, mensaje,
  } = evento;
  const { colorBoton, tema, efectoSobre, estilo } = diseno;
  const { foto, quitarFoto, fotoIdea, textoFoto } = imagen;
  const { musicaModo, pista, musicaEnlace, audio, audioInicio, permiso, tieneAudioPropio } = musica;
  const { dressEstilo, coloresDress, evitar, confirmarAntes, pases, regalos, hashtag } = detalles;
  const [previa, setPrevia] = useState<string | null>(null);
  const [cargandoPrevia, setCargandoPrevia] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { listo, faltan } = useValidacion(evento, musica);
  // Al completar la respuesta de un cliente se abre donde falta algo.
  const [paso, setPaso] = useState<Paso>(() => (desde && faltan[0]?.paso) || "evento");
  const arriba = useRef<HTMLFormElement>(null);
  const siguiente = PASOS[PASOS.indexOf(paso) + 1];
  const anterior = PASOS[PASOS.indexOf(paso) - 1];

  function irA(p: Paso) {
    setPaso(p);
    requestAnimationFrame(() => document.getElementById(`inv-tab-${p}`)?.scrollIntoView({ block: "nearest", inline: "center" }));
    if ((arriba.current?.getBoundingClientRect().top ?? 0) < 0) arriba.current?.scrollIntoView();
  }

  function datosFormulario() {
    return {
      tipo, nombres, titulo, fecha, hora, zona, duracionHoras: Number(duracion) || 5,
      lugar: { nombre: lugarNombre, direccion, mapa, waze },
      whatsapp, plantilla: estilo, tema: estilo === "tema" && tema ? tema : undefined, mensaje,
      musicaEnlace: musicaModo === "enlace" ? musicaEnlace : "",
      dressCode: { estilo: dressEstilo, colores: coloresDress, evitar },
      confirmarAntes, pases: pases ? Number(pases) : undefined, regalos, hashtag, efectoSobre,
      cronograma: momentosDe(cronograma),
      formatoHora: formatoHora === "24" ? "24" : undefined,
      colorBoton,
      textoFoto: textoFoto ? { titulo: textoFoto.titulo?.trim() || undefined, nombres: textoFoto.nombres?.trim() || undefined, fecha: textoFoto.fecha?.trim() || undefined } : undefined,
    };
  }

  async function verPrevia() {
    setCargandoPrevia(true);
    setError(null);
    try {
      const r = await postJson<{ html: string }>("/api/invitaciones/vista-previa", { ...datosFormulario(), whatsapp: whatsapp || undefined });
      setPrevia(r.html);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargandoPrevia(false);
    }
  }

  /** Los datos con la foto y el audio elegidos, como los recibe la API. */
  function paraGuardar() {
    const fd = new FormData();
    fd.set("datos", JSON.stringify(datosFormulario()));
    if (desde && !inicial) fd.set("formulario", desde.formulario);
    if (inicial) fd.set("base", inicial.actualizada);
    if (foto) fd.set("foto", foto);
    if (quitarFoto) fd.set("quitarFoto", "1");
    if (musicaModo === "archivo" && audio) {
      fd.set("audio", audio);
      fd.set("audioInicio", String(audioInicio));
      if (permiso) fd.set("permisoAudio", "1");
    }
    if (musicaModo !== "archivo" && tieneAudioPropio) fd.set("quitarAudio", "1");
    if (musicaModo === "libre") fd.set("musicaLibre", pista);
    return fd;
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    // «Siguiente» es el primer botón de enviar: con Enter se avanza en vez de crear a medias.
    if (siguiente && (e.nativeEvent as SubmitEvent).submitter?.hasAttribute("data-siguiente")) return irA(siguiente);
    setEnviando(true);
    setError(null);
    const fd = paraGuardar();
    try {
      const r = await fetch(inicial ? `/api/invitaciones/${inicial.slug}` : "/api/invitaciones", { method: inicial ? "PUT" : "POST", body: fd });
      const d = (await r.json().catch(() => ({}))) as { slug?: string; avisos?: string[]; error?: string };
      if (!r.ok || !d.slug) throw new Error(d.error ?? t("errorHttp", { status: r.status }));
      // La foto con IA se pide en la página de la invitación (usa la tarjeta: ahí está el aviso de guardar antes).
      const q = new URLSearchParams();
      if (d.avisos?.length) q.set("avisos", JSON.stringify(d.avisos));
      if (!foto && fotoIdea.trim()) q.set("foto", fotoIdea.trim());
      router.push(`/invitaciones/${d.slug}${q.size ? `?${q}` : ""}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  const secciones: Record<Paso, React.ReactNode> = {
    evento: <CamposEvento evento={evento} inicial={inicial} setPrevia={setPrevia} />,
    lugar: <CamposLugar evento={evento} />,
    programa: <CamposPrograma evento={evento} setPrevia={setPrevia} />,
    diseno: <EditorTema evento={evento} diseno={diseno} detalles={detalles} setPrevia={setPrevia} />,
    estilo: <AjustesEstilo diseno={diseno} inicial={inicial} setPrevia={setPrevia} />,
    fotoMusica: (
      <PartesAngosta grupo="inv-foto-musica" etiqueta={t("pasos.fotoMusica")} items={[
        { id: "foto", titulo: t("parteFoto"), contenido: <CamposFoto imagen={imagen} diseno={diseno} inicial={inicial} setPrevia={setPrevia} /> },
        { id: "musica", titulo: t("musica"), contenido: <CamposMusica musica={musica} /> },
      ]} />
    ),
    textos: <CamposMensaje evento={evento} diseno={diseno} setError={setError} />,
    detalles: <CamposDetalles evento={evento} diseno={diseno} detalles={detalles} setPrevia={setPrevia} />,
    confirmar: <CamposConfirmar evento={evento} detalles={detalles} />,
  };

  function botones() {
    return (
      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 sm:gap-3 sm:pt-4">
        {anterior && <button type="button" className="boton max-sm:hidden!" onClick={() => irA(anterior)}>{t("atras")}</button>}
        {siguiente && <button data-siguiente className={`boton ${inicial ? "" : "boton-primario"}`}><span>{t.rich("siguiente", { seccion: t(`pasos.${siguiente}`), largo: (c) => <span className="max-sm:hidden">{c}</span> })}</span></button>}
        <button type="button" className="boton" disabled={cargandoPrevia} onClick={verPrevia}>{cargandoPrevia ? t("armando") : previa ? t("actualizarVista") : <span>{t.rich("verComoQueda", { largo: (c) => <span className="max-sm:hidden">{c}</span> })}</span>}</button>
        {(inicial || !siguiente || listo) && (
          <button className={`boton ${inicial || !siguiente ? "boton-primario" : ""}`} disabled={enviando || !listo} aria-describedby={listo ? undefined : "inv-falta"}>{enviando ? t("creando") : inicial ? t("guardarCambios") : t("crear")}</button>
        )}
        {(inicial || !siguiente) && <LineaFalta id="inv-falta" faltan={faltan.map((x) => x.que)} />}
        {!siguiente && <span className="text-xs text-tenue">{t("tarda")}</span>}
      </div>
    );
  }

  return (
    // noValidate: el navegador no puede señalar un campo de una sección que no se ve; lo que falta se dice abajo.
    <form ref={arriba} onSubmit={enviar} noValidate className={`scroll-mt-20 ${previa ? "grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_auto]" : ""}`}>
      <div className="min-w-0 space-y-3 lg:space-y-6">
        <div className="segmentado" role="tablist" aria-label={t("secciones")}>
          {PASOS.map((p) => (
            <button key={p} type="button" role="tab" id={`inv-tab-${p}`} aria-controls={`inv-sec-${p}`} aria-selected={paso === p} className="segmento" onClick={() => irA(p)}>
              {t(`pasos.${p}`)}
              {faltan.some((x) => x.paso === p) && <span className="size-1.5 rounded-full bg-amber-400" role="img" aria-label={t("faltaAlgo")} />}
            </button>
          ))}
        </div>
        {/* Todas siguen montadas: la foto y el audio elegidos no se pierden al cambiar de sección. */}
        {PASOS.map((p) => (
          <div key={p} role="tabpanel" id={`inv-sec-${p}`} aria-labelledby={`inv-tab-${p}`} className={paso === p ? "space-y-3 lg:space-y-6" : "hidden"}>
            {!inicial && OPCIONALES.includes(p) && <p className="text-xs text-tenue sm:text-sm">{t("yaListo")}</p>}
            {secciones[p]}
          </div>
        ))}

        {error && <Aviso tipo="error">{error}</Aviso>}
        {botones()}
      </div>

      {previa && (
        <section className="space-y-2 lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">{t("asiVa")}</h2>
            <button type="button" className="boton" onClick={() => setPrevia(null)}>{t("cerrarVista")}</button>
          </div>
          <div className="mx-auto max-w-full rounded-[2.2rem] border-[8px] border-neutral-800 bg-black" style={{ width: 406, height: 760 }}>
            <iframe title={t("vistaPrevia")} srcDoc={previa} className="h-full w-full rounded-[1.7rem] bg-white" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" />
            <MusicaVistaPrevia />
          </div>
          <p className="text-center text-xs text-tenue">{t("vistaAyuda")}</p>
        </section>
      )}
    </form>
  );
}
