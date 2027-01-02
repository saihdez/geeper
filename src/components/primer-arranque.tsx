"use client";
import { KOKORO } from "@/lib/voces-kokoro";
import { MarcaDeWeb } from "./editor-plantilla";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useState } from "react";
import { useTextoNegocio } from "@/i18n/ajustes";
import { UBICACIONES } from "@/lib/anuncios/catalogo";
import type { NegocioDesdeLink } from "@/lib/negocio-desde-link";
import { esNombreDeRelleno, NOMBRE_PERSONAL, SIN_ENLACE, usoDe, USOS, type IdPreset, type PerfilNegocio, type Uso } from "@/lib/perfil";
import { LISTA_PRESETS, PRESETS } from "@/lib/presets";
import { Chip } from "./anuncios/ui";
import { Aviso, postJson } from "./comun";
import { PantallaGuiada } from "./pantalla-guiada";
import { ruta } from "@/lib/web";
import { usePasoNegocio } from "./use-paso-negocio";
import type { PasoNegocio } from "@/lib/avance-negocio";

/**
 * Un perfil, una sola vez: para quién se crea (un negocio, uno mismo o un grupo), su nombre y su tipo. El enlace y lo
 * demás son opcionales. Nadie necesita una empresa: «Saltar por ahora» deja un perfil personal sin nombre.
 */
export function PrimerArranque({
  alGuardar, alSaltar, alCancelar, subtitulo = false, inicial, titulo, accion, empresas = [], anfitriones = [],
}: {
  /** `letras`: la de la página leída con «Rellenar por mí»; no es parte del perfil. */
  alGuardar: (p: Pick<PerfilNegocio, "nombre" | "preset" | "enlace" | "redes"> & Partial<Pick<PerfilNegocio, "colores" | "logo" | "ciudad" | "idioma" | "voz">> & { empresa?: string; clienteDe?: string }, letras?: NegocioDesdeLink["letras"]) => Promise<unknown>;
  alSaltar?: () => Promise<unknown>;
  alCancelar?: () => void;
  titulo?: string;
  accion?: string;
  subtitulo?: boolean;
  inicial?: Inicial;
  /** De cuáles puede ser un producto; sin ninguno, no se pregunta. */
  empresas?: { id: string; nombre: string }[];
  /** De cuáles puede ser un cliente. */
  anfitriones?: { id: string; nombre: string }[];
}) {
  const t = useTranslations("ajustes.primerArranque");
  const f = useFormulario(inicial);
  const link = useLinkNegocio(f, inicial);
  // Quien llega con «Agregar producto» o «Agregar cliente» lo ve arriba; los demás, en lo opcional.
  const deOtro = !!(inicial?.empresa || inicial?.clienteDe);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Qué falta para poder guardar, en el orden en que se piden. A una persona no se le exige un nombre.
  const falta = [!f.uso && t("falta.uso"), f.uso && f.uso !== "persona" && !f.nombre.trim() && t("falta.nombre"), f.uso && !f.preset && t("falta.tipo")].filter((x): x is string => !!x);

  async function correr(hacer: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await hacer();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("noSePudoGuardar"));
      setOcupado(false);
    }
  }

  return (
    <PantallaGuiada
      subtitulo={subtitulo}
      titulo={titulo ?? t("titulo")}
      intro={alCancelar ? t("introEditar") : t("intro")}
      falta={falta}
      accion={accion ?? t("accion")}
      ocupado={ocupado}
      error={error}
      onAccion={() => void correr(() => alGuardar(datosParaGuardar(f, inicial?.colores?.secundario), link.leido?.letras))}
      obligatorio={
        <>
          <ImportarEnlace f={f} link={link} falta={falta} />
          <DatosObligatorios f={f} />
          {deOtro && <DeQuienEs f={f} empresas={empresas} anfitriones={anfitriones} />}
        </>
      }
      ajustes={
        <>
          {!deOtro && f.uso && f.uso !== "persona" && <DeQuienEs f={f} empresas={empresas} anfitriones={anfitriones} />}
          <SeleccionRedes f={f} />
          <IdentidadVisual f={f} />
          <Preferencias f={f} />
        </>
      }
      ajustesTitulo={t("ajustesTitulo")}
    >
      {alCancelar && (
        <button type="button" className="text-sm text-tenue underline hover:text-white" disabled={ocupado} onClick={alCancelar}>
          {t("cancelar")}
        </button>
      )}
      {alSaltar && (
        <button type="button" className="text-sm text-tenue underline hover:text-white" disabled={ocupado} onClick={() => void correr(alSaltar)}>
          {t("saltar")}
        </button>
      )}
    </PantallaGuiada>
  );
}

type Inicial = Partial<PerfilNegocio> & { empresa?: string; clienteDe?: string };
/** En la lista de «parte de otra marca», los clientes se distinguen de los productos con este prefijo. */
const CLIENTE = "cliente:";
type Formulario = ReturnType<typeof useFormulario>;
type LinkNegocio = ReturnType<typeof useLinkNegocio>;

const VACIO = { nombre: "", preset: "" as IdPreset | "", redes: [] as string[], empresa: "", logo: "", ciudad: "", idioma: "es", voz: "" };

/** Lo que la persona va poniendo. Lo opcional que no se toca no se guarda y manda el tipo de negocio. */
function useFormulario(inicial?: Inicial) {
  const de = <C extends keyof typeof VACIO>(campo: C) => (inicial?.[campo] ?? VACIO[campo]) as (typeof VACIO)[C];
  const [nombre, setNombre] = useState(esNombreDeRelleno(de("nombre")) ? "" : de("nombre"));
  const [preset, ponerPreset] = useState(de("preset"));
  // Un producto o un cliente de otra marca es, de partida, un negocio.
  const [uso, setUso] = useState<Uso | "">(inicial?.preset ? usoDe(inicial.preset) : inicial?.empresa || inicial?.clienteDe ? "negocio" : "");
  const [enlace, setEnlace] = useState(enlaceInicial(inicial?.enlace));
  const [redes, setRedes] = useState(de("redes"));
  const [empresa, setEmpresa] = useState(inicial?.clienteDe ? CLIENTE + inicial.clienteDe : de("empresa"));
  const [color, setColor] = useState(inicial?.colores?.principal ?? "");
  const [logo, setLogo] = useState(de("logo"));
  const [ciudad, setCiudad] = useState(de("ciudad"));
  const [idioma, setIdioma] = useState(de("idioma"));
  const [voz, setVoz] = useState(de("voz"));
  function setPreset(p: IdPreset) {
    ponerPreset(p);
    setUso(usoDe(p));
  }
  /** Al cambiar para quién es, el tipo vuelve a empezar; una persona no es un producto de nadie. */
  function elegirUso(u: Uso) {
    if (u === uso) return;
    setUso(u);
    ponerPreset(u === "persona" ? "personal" : u === "grupo" ? "organizacion" : "");
    if (u === "persona") setEmpresa("");
  }
  const alternarRed = (u: string) => setRedes((r) => (r.includes(u) ? r.filter((x) => x !== u) : [...r, u]));
  /** Cada idioma tiene sus voces: al cambiarlo vuelve la recomendada. */
  function cambiarIdioma(nuevo: string) {
    setIdioma(nuevo);
    setVoz("");
  }
  return {
    nombre, setNombre, uso, elegirUso, preset, setPreset, enlace, setEnlace, redes, setRedes, alternarRed, empresa, setEmpresa,
    color, setColor, logo, setLogo, ciudad, setCiudad, idioma, cambiarIdioma, voz, setVoz,
  };
}

/** «Pega tu link»: lee la página y llena el formulario; `leido` cuenta qué se llenó y qué falta. */
function useLinkNegocio(f: Formulario, inicial?: Inicial) {
  const [texto, setTexto] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [leido, setLeido] = useState<NegocioDesdeLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function analizar() {
    setLeyendo(true);
    setError(null);
    setLeido(null);
    try {
      const d = await postJson<NegocioDesdeLink>("/api/perfil/analizar", { url: texto });
      ponerLeido(f, d, inicial);
      setLeido(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLeyendo(false);
    }
  }
  return { texto, setTexto, leyendo, leido, error, analizar };
}

/** Lo encontrado se pone; lo que no, se queda como estaba. */
function ponerLeido(f: Formulario, d: NegocioDesdeLink, inicial?: Inicial) {
  if (d.nombre) f.setNombre(d.nombre);
  if (d.preset) f.setPreset(d.preset);
  f.setEnlace(d.enlace);
  if (d.redes.length) f.setRedes(d.redes);
  f.setColor(d.color ?? inicial?.colores?.principal ?? "");
  f.setLogo(d.logo ?? inicial?.logo ?? "");
  if (d.ciudad) f.setCiudad(d.ciudad);
  if (d.idioma && d.idioma !== f.idioma) f.cambiarIdioma(d.idioma);
}

function datosParaGuardar(f: Formulario, secundario?: string) {
  return {
    nombre: f.nombre.trim() || NOMBRE_PERSONAL, preset: f.preset as IdPreset, enlace: f.enlace.trim() || SIN_ENLACE, redes: f.redes, idioma: f.idioma,
    ciudad: f.ciudad.trim() || undefined, voz: f.voz || undefined, logo: f.logo || undefined,
    colores: f.color ? { principal: f.color, secundario } : undefined, ...(f.empresa.startsWith(CLIENTE) ? { clienteDe: f.empresa.slice(CLIENTE.length) } : f.empresa ? { empresa: f.empresa } : {}),
  };
}

function ImportarEnlace({ f, link, falta }: { f: Formulario; link: LinkNegocio; falta: string[] }) {
  const t = useTranslations("ajustes.primerArranque");
  const { enlace, setEnlace, redes, color, logo, ciudad } = f;
  const { leido } = link;
  const whatsapp = leido?.whatsapp;
  return (
    <div className="space-y-2 rounded-lg border border-cyan-900 bg-cyan-950/20 p-3">
      <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); if (link.texto.trim() && !link.leyendo) void link.analizar(); }}>
        <label className="etiqueta" htmlFor="link-negocio">{t("link.pregunta")}</label>
        <div className="flex flex-wrap gap-2">
          <input id="link-negocio" className="campo min-w-0 flex-1" value={link.texto} maxLength={2000} placeholder={t("link.placeholder")} inputMode="url" autoComplete="url" onChange={(e) => link.setTexto(e.target.value)} />
          <button type="submit" className="boton" disabled={!link.texto.trim() || link.leyendo}>{link.leyendo ? t("link.leyendo") : t("link.rellenar")}</button>
        </div>
      </form>
      {link.error && <Aviso tipo="error">{link.error}</Aviso>}
      {leido && (
        <ResumenLeido
          leido={leido}
          faltan={[...falta, ...(color ? [] : [t("faltaExtra.color")]), ...(logo ? [] : [t("faltaExtra.logo")]), ...(ciudad ? [] : [t("faltaExtra.ciudad")]), ...(redes.length ? [] : [t("faltaExtra.redes")])]}
          alUsarWhatsapp={whatsapp && enlace !== whatsapp ? () => setEnlace(whatsapp) : undefined}
        />
      )}
    </div>
  );
}

function DatosObligatorios({ f }: { f: Formulario }) {
  const t = useTranslations("ajustes.primerArranque");
  const texto = useTextoNegocio();
  const { nombre, setNombre, uso, elegirUso, preset, setPreset, enlace, setEnlace } = f;
  const tipos = LISTA_PRESETS.filter((p) => usoDe(p.id) === uso);
  return (
    <>
      <div>
        <p className="etiqueta" id="para-quien">{t("paraQuien")}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="para-quien">
          {USOS.map((u) => <Chip key={u} activo={uso === u} onClick={() => elegirUso(u)}>{t(`usos.${u}`)}</Chip>)}
        </div>
      </div>
      {uso && (
        <>
          <label className="block text-sm">
            <span className="etiqueta">{t(`nombre.${uso}`)}</span>
            <input className="campo" value={nombre} maxLength={80} placeholder={t(`ejemploNombre.${uso}`)} autoComplete={uso === "persona" ? "name" : "organization"} onChange={(e) => setNombre(e.target.value)} />
          </label>
          {tipos.length > 1 && (
            <div>
              <p className="etiqueta" id="tipo-negocio">{t(`tipo.${uso as "negocio" | "persona"}`)}</p>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="tipo-negocio">
                {tipos.map((p) => <Chip key={p.id} activo={preset === p.id} onClick={() => setPreset(p.id)}>{texto.preset(p.id)}</Chip>)}
              </div>
              {preset && <p className="mt-1 text-sm text-tenue">{texto.queEs(preset)}</p>}
            </div>
          )}
          <label className="block text-sm">
            <span className="etiqueta">{t("enlace")}</span>
            <input className="campo" value={enlace} maxLength={300} placeholder={t("ejemploEnlace")} onChange={(e) => setEnlace(e.target.value)} />
          </label>
        </>
      )}
    </>
  );
}

/** Si es un producto o un cliente de otro perfil. Sin otros perfiles no se pregunta. */
function DeQuienEs({ f, empresas, anfitriones }: { f: Formulario; empresas: { id: string; nombre: string }[]; anfitriones: { id: string; nombre: string }[] }) {
  const t = useTranslations("ajustes.primerArranque");
  if (!empresas.length && !anfitriones.length) return null;
  return (
    <label className="block text-sm">
      <span className="etiqueta">{t("esProducto")}</span>
      <select className="campo" value={f.empresa} onChange={(e) => f.setEmpresa(e.target.value)}>
        <option value="">{t("porSuCuenta")}</option>
        {empresas.map((x) => <option key={x.id} value={x.id}>{t("productoDe", { nombre: x.nombre })}</option>)}
        {anfitriones.map((x) => <option key={CLIENTE + x.id} value={CLIENTE + x.id}>{t("clienteDe", { nombre: x.nombre })}</option>)}
      </select>
      <span className="mt-1 block text-xs text-tenue">{t("esProductoAyuda")}</span>
    </label>
  );
}

function SeleccionRedes({ f }: { f: Formulario }) {
  const t = useTranslations("ajustes.primerArranque");
  const fr = useFraseServidor();
  const { preset, redes, alternarRed } = f;
  const recomendadas = preset ? PRESETS[preset].plataformas : [];
  return (
    <div>
      <p className="etiqueta">{t("dondePublicas")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("dondePublicasAria")}>
        {UBICACIONES.map((u) => (
          <Chip key={u.id} activo={redes.includes(u.id)} onClick={() => alternarRed(u.id)}>
            {fr(u.nombre)}{!redes.length && recomendadas.includes(u.id) ? t("recomendado") : ""}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function IdentidadVisual({ f }: { f: Formulario }) {
  const t = useTranslations("ajustes.primerArranque");
  const { preset, color, setColor, logo, setLogo } = f;
  return (
    <div className="space-y-2">
      <p className="etiqueta">{t("colorLogo")}</p>
      <MarcaDeWeb textoUsar={t("usarMarca")} alUsar={(r) => { setColor(r.lectura.marca.roles.acento1 ?? color); setLogo(r.logo?.ruta ?? logo); }} />
      <label className="flex items-center gap-2 text-sm">
        <input type="color" className="h-9 w-14 rounded border border-borde bg-transparent" value={color || (preset ? PRESETS[preset].color : "#0369a1")} onChange={(e) => setColor(e.target.value)} />
        {t("colorPrincipal")}{color || !preset ? "" : t("colorDelTipo")}
      </label>
      {logo && <p className="text-sm text-emerald-300" role="status">{t("logoGuardado")}</p>}
    </div>
  );
}

function Preferencias({ f }: { f: Formulario }) {
  const t = useTranslations("ajustes.primerArranque");
  const fr = useFraseServidor();
  const { ciudad, setCiudad, idioma, cambiarIdioma, voz, setVoz } = f;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block text-sm"><span className="etiqueta">{t("ciudad")}</span><input className="campo" value={ciudad} maxLength={80} onChange={(e) => setCiudad(e.target.value)} /></label>
      <label className="block text-sm"><span className="etiqueta">{t("idioma")}</span>
        <select className="campo" value={idioma} onChange={(e) => cambiarIdioma(e.target.value)}>
          <option value="es">{t("idiomas.es")}</option><option value="en">{t("idiomas.en")}</option><option value="pt">{t("idiomas.pt")}</option>
        </select>
      </label>
      <label className="block text-sm"><span className="etiqueta">{t("voz")}</span>
        <select className="campo" value={voz} onChange={(e) => setVoz(e.target.value)}>
          <option value="">{t("vozRecomendada")}</option>
          {(KOKORO[idioma] ?? []).map((v) => <option key={v.voz} value={v.voz}>{v.nombre} · {fr(v.detalle)}</option>)}
        </select>
      </label>
    </div>
  );
}

/** Qué se llenó solo desde el link y qué le toca poner a la persona. */
function ResumenLeido({ leido, faltan, alUsarWhatsapp }: { leido: NegocioDesdeLink; faltan: string[]; alUsarWhatsapp?: () => void }) {
  const t = useTranslations("ajustes.primerArranque.leido");
  const puesto = [
    leido.nombre && t("nombre"),
    leido.preset && t("tipo"),
    t("enlace"),
    leido.color && t("color"),
    leido.logo && t("logo"),
    leido.redes.length > 0 && t("redes"),
    leido.ciudad && t("ciudad"),
    leido.idioma && t("idioma"),
  ].filter(Boolean);
  return (
    <div className="space-y-1 text-sm" role="status">
      <p className="text-emerald-300">{t("pusimos", { lista: puesto.join(", ") })}</p>
      {faltan.length > 0 && <p className="text-amber-300">{t("noLoEncontramos", { lista: faltan.join(", ") })}</p>}
      {leido.avisos.map((a) => <p key={a} className="text-xs text-tenue">{a}</p>)}
      {alUsarWhatsapp && <button type="button" className="boton" onClick={alUsarWhatsapp}>{t("whatsapp", { whatsapp: leido.whatsapp ?? "" })}</button>}
    </div>
  );
}

/** Portada de quien ya contó de su negocio y todavía no tiene videos: un tema listo y a crear (≤ 3 clics). */
export function PrimerVideo({ perfil }: { perfil: PerfilNegocio }) {
  const t = useTranslations("ajustes.primerArranque.primerVideo");
  const texto = useTextoNegocio();
  const pr = PRESETS[perfil.preset];
  const pendiente = usePasoNegocio();
  const idPaso = pendiente?.href.split("#paso-")[1] as PasoNegocio | undefined;
  return (
    <div className="tarjeta space-y-3 p-6">
      <h2 className="text-lg font-semibold">{t("titulo")}</h2>
      <p className="text-sm text-tenue">
        {t("intro", { tipo: texto.preset(perfil.preset), negocio: !esNombreDeRelleno(perfil.nombre) ? ` · ${perfil.nombre}` : "" })}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label={t("temas")}>
        {pr.temas.slice(0, 4).map((t) => (
          <li key={t}>
            <a className="boton" href={`/nuevo?tema=${encodeURIComponent(t)}`}>{t}</a>
          </li>
        ))}
      </ul>
      <a className="boton boton-primario" href="/nuevo">{t("crear")}</a>
      {pendiente && (
        <p className="text-sm text-tenue">
          {t.rich("antes", { paso: idPaso ? texto.paso(idPaso).nombre : pendiente.paso, enlace: (c) => <a className="text-acento underline" href={ruta(pendiente.href)}>{c}</a> })}
        </p>
      )}
    </div>
  );
}

function enlaceInicial(enlace?: string) {
  return enlace && enlace !== SIN_ENLACE ? enlace : "";
}
