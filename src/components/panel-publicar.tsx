"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { CuandoSale, horaElegida, paraCampo, type Cuando, type HoraSugerida } from "./cuando-sale";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useEffect, useState } from "react";
import { useNombreForma, type Traductor } from "@/i18n/ajustes";
import { AVISO_DESPERTANDO, Aviso, Estado, archivo, fecha, numero, pedir, postJson, useSondeo } from "./comun";
import { PRODUCTOS_DIMERSO, ProductoDimerso } from "@/lib/anuncios/esquema";
import { textoVpn, type CuentaInfo, type DatosCuentas, type RedInfo } from "./cuentas";
import { FormCifras } from "./estadisticas";
import { textoCreditos, type DatosCreditos } from "@/lib/creditos-texto";
import { descripcionPara, enlaceUsable, REDES_CON_ENLACE, textoParaOtrasRedes } from "@/lib/texto-redes";
import { usePerfil } from "./use-perfil";
import { MensajesClientes } from "./mensajes-clientes";
import { TextoParaLinkedIn } from "./texto-linkedin";
import { arreglar, bloquea, LIMITES, revisarTexto, type Problema, type TextoPublicacion } from "@/servicios/redes/revision-texto";
import { UsarDatos } from "./usar-datos";
import { conPie, esBorradorDeGeeper, leerOpciones, privacidadEfectiva, type OpcionesPublicar } from "@/servicios/redes/opciones";
import type { Privacidad } from "@/servicios/redes/tipos";
import { NotaPrivacidad, OpcionesRed, SelectorPrivacidad } from "./opciones-publicar";

export interface PublicacionV {
  id: string;
  estado: string;
  titulo: string;
  privacidad: string;
  programada: string | null;
  urlExterna: string | null;
  error: string | null;
  renderId: string;
  trabajoId?: string | null;
  idExterno?: string | null;
  creado: string;
  cuenta: { id: string; red: string; usuario: string; alias: string | null };
  /** Cómo le fue (sólo publicadas): null si nadie lo midió ni lo anotó. */
  vistas?: number | null;
  meGusta?: number | null;
  comentarios?: number | null;
  compartidos?: number | null;
  estadisticasFuente?: string | null;
}

/** «1.234 vistas · 56 me gusta», sólo lo que hay. */
function textoCifras(p: PublicacionV, t: Traductor<"ajustes.publicar">): string | null {
  const partes = [
    p.vistas != null ? t("cifras.vistas", { n: numero(p.vistas) }) : null,
    p.meGusta != null ? t("cifras.meGusta", { n: numero(p.meGusta) }) : null,
    p.comentarios != null ? t("cifras.comentarios", { n: numero(p.comentarios) }) : null,
    p.compartidos != null ? t("cifras.compartidos", { n: numero(p.compartidos) }) : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

interface ReglaQc { id: string; nombre: string; ok: boolean; aviso?: boolean; detalle?: string }

interface Campos { titulo: string; descripcion: string; privacidad: string; portada: boolean; opciones: OpcionesPublicar }

/** Portada elegida del proyecto (panel «Portada del video»). */
interface PortadaV { archivo: string; titulo: string; creada: string }

/** El nombre de una privacidad («publico», «no_listado»…); una que no conoce se deja como viene. */
const nombrePrivacidad = (t: Traductor<"ajustes.publicar">, x: string) => (t.has(`privacidad.${x}` as never) ? t(`privacidad.${x}` as never) : x);
const NOMBRE_RED: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook" };

/** «Público» para la red: Instagram no tiene privado, se publica al terminar. */
const esPublico = (red: string, privacidad: string) => privacidad === "publico" || red === "instagram";
/** Cada gravedad con palabra e ícono, no sólo color. */
const GRAVEDAD: Record<Problema["gravedad"], { clase: string; icono: string }> = {
  error: { clase: "text-red-300", icono: "✕" },
  aviso: { clase: "text-amber-300", icono: "!" },
  info: { clase: "text-tenue", icono: "i" },
};

/** Títulos que ya se usaron en una cuenta: los de este proyecto y los de todos (`/api/cuentas/titulos`). */
const titulosDe = (publicaciones: PublicacionV[], cuentaId: string, deTodos: Record<string, string[]> | undefined) => [
  ...publicaciones.filter((p) => p.cuenta.id === cuentaId && !["cancelada", "fallida"].includes(p.estado)).map((p) => p.titulo),
  ...(deTodos?.[cuentaId] ?? []),
];

/** Lo que revisa `revision-texto.ts`, con el botón de arreglo cuando Geeper lo puede hacer solo. */
function RevisionTexto({ red, problemas, alArreglar }: { red: RedInfo; problemas: Problema[]; alArreglar: (id: string) => void }) {
  const t = useTranslations("ajustes.publicar");
  const fr = useFraseServidor();
  if (problemas.length === 0) {
    return <p className="text-xs text-emerald-300 sm:col-span-2" role="status">{t("textoListo", { red: red.nombre })}</p>;
  }
  return (
    <ul className="space-y-1.5 text-xs sm:col-span-2" aria-label={t("revisionPara", { red: red.nombre })}>
      {problemas.map((x) => {
        const g = GRAVEDAD[x.gravedad];
        return (
          <li key={x.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${g.clase}`}>
            <span aria-hidden="true" className="inline-flex size-4 items-center justify-center rounded-full border border-current text-[11px] font-bold">{g.icono}</span>
            <span className="sr-only">{t(`gravedad.${x.gravedad}`)}:</span>
            <span>{fr(x.que)} {fr(x.hacer)}</span>
            {x.arreglo && <button type="button" className="boton py-0.5 text-xs" onClick={() => alArreglar(x.id)}>{fr(x.arreglo)}</button>}
          </li>
        );
      })}
    </ul>
  );
}

export function ListaPublicaciones({ publicaciones, alCambiar }: { publicaciones: PublicacionV[]; alCambiar: () => void }) {
  const t = useTranslations("ajustes.publicar");
  const fr = useFraseServidor();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [anotando, setAnotando] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  async function accion(p: PublicacionV, a: "reintentar" | "cancelar" | "publicar") {
    if (a === "publicar" && !confirm(t("confirmarPublicar", { cuenta: p.cuenta.alias ?? p.cuenta.usuario }))) return;
    if (a === "cancelar" && !confirm(t("confirmarCancelar", { cuenta: p.cuenta.alias ?? p.cuenta.usuario }))) return;
    setOcupado(p.id);
    setMsg(null);
    try {
      await postJson(`/api/publicaciones/${p.id}`, { accion: a });
      setMsg({ tipo: "ok", t: a === "reintentar" ? t("enCola") : a === "publicar" ? t("subiendoBorrador") : t("cancelada") });
      alCambiar();
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(null);
    }
  }
  if (publicaciones.length === 0) return <p className="text-sm text-tenue">{t("todaviaNo")}</p>;
  return (
    <div className="space-y-2">
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      <ul className="space-y-2 text-sm">
        {publicaciones.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2 border-t border-borde pt-2">
            <Estado valor={p.estado} />
            <span className="font-medium">{NOMBRE_RED[p.cuenta.red] ?? p.cuenta.red}</span>
            <span>{p.cuenta.alias ?? p.cuenta.usuario}</span>
            <span className="text-tenue">«{p.titulo}» · {nombrePrivacidad(t, p.privacidad)}{p.programada ? t("programada", { fecha: fecha(p.programada) }) : ""} · {fecha(p.creado)}</span>
            <span className="ml-auto flex gap-2">
              {p.urlExterna && <a className="boton py-0.5 text-xs" href={p.urlExterna} target="_blank" rel="noreferrer">{t("verEn", { red: NOMBRE_RED[p.cuenta.red] ?? t("laRed") })}</a>}
              {p.estado === "publicada" && anotando !== p.id && <button type="button" className="boton py-0.5 text-xs" onClick={() => setAnotando(p.id)}>{t("anotar")}</button>}
              {p.estado === "fallida" && <button type="button" className="boton py-0.5 text-xs" disabled={ocupado === p.id} onClick={() => void accion(p, "reintentar")}>{t("reintentar")}</button>}
              {esBorradorDeGeeper(p) && <button type="button" className="boton boton-primario py-0.5 text-xs" disabled={ocupado === p.id} onClick={() => void accion(p, "publicar")}>{t("publicarBorrador")}</button>}
              {(["pendiente", "subiendo", "procesando"].includes(p.estado) || esBorradorDeGeeper(p)) && (
                <button type="button" className="boton boton-peligro py-0.5 text-xs" disabled={ocupado === p.id} onClick={() => void accion(p, "cancelar")}>{t("cancelar")}</button>
              )}
            </span>
            {p.error && <p className={`w-full text-xs ${p.estado === "fallida" ? "text-red-300" : "text-amber-300"}`}>{fr(p.error, true)}</p>}
            {p.estado === "publicada" && textoCifras(p, t) && (
              <p className="w-full text-xs text-tenue">
                {textoCifras(p, t)}{p.estadisticasFuente === "manual" ? t("anotadoAMano") : ""} · <Link className="underline" href="/resultados">{t("comoLesFue")}</Link>
              </p>
            )}
            {anotando === p.id && (
              <FormCifras id={p.id} inicial={{ vistas: p.vistas ?? null, meGusta: p.meGusta ?? null, comentarios: p.comentarios ?? null, compartidos: p.compartidos ?? null }}
                alGuardar={() => { setAnotando(null); setMsg({ tipo: "ok", t: t("numerosGuardados") }); alCambiar(); }} alCancelar={() => setAnotando(null)} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** «Sugerir» título, descripción y hashtags con el modelo local (/api/proyectos/[id]/sugerir-texto). */
function SugerirTexto({ proyectoId, red, v, cambiar }: { proyectoId: string; red: RedInfo; v: Campos; cambiar: (v: Campos) => void }) {
  const t = useTranslations("ajustes.publicar.sugerir");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sugerido, setSugerido] = useState(false);
  const [usarDatos, setUsarDatos] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  async function sugerir() {
    setPensando(true);
    setError(null);
    try {
      const s = await postJson<{ titulo: string; descripcion: string; aviso?: string }>(`/api/proyectos/${proyectoId}/sugerir-texto`, { red: red.id, usarDatos });
      setAviso(s.aviso ?? null);
      cambiar({ ...v, titulo: s.titulo, descripcion: s.descripcion });
      setSugerido(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(false);
    }
  }
  return (
    <div className="space-y-1 sm:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <SelectorModelo tarea="publicacion" />
        <button type="button" className="boton" disabled={pensando} onClick={() => void sugerir()}>
          {pensando ? t("pensando") : sugerido ? t("otraVez") : t("sugerir")}
        </button>
        {pensando
          ? <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>
          : <span className="text-xs text-tenue">{t("ayuda")}</span>}
      </div>
      <UsarDatos para="publicacion" proyecto={proyectoId} usar={usarDatos} alCambiar={setUsarDatos} />
      {aviso && <Aviso tipo="alerta">{aviso}</Aviso>}
      {sugerido && !error && <p className="text-xs text-amber-300">{t("leelo")}</p>}
      {error && <Aviso tipo="alerta">{error}</Aviso>}
    </div>
  );
}

/** Para pegar el texto a mano donde Geeper no publica (X, un estado de WhatsApp); LinkedIn tiene el suyo. */
function CopiarTexto({ texto }: { texto: string }) {
  const t = useTranslations("ajustes.publicar.copiar");
  const [estado, setEstado] = useState<"" | "ok" | "error">("");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="boton" onClick={() => void navigator.clipboard.writeText(texto).then(() => setEstado("ok"), () => setEstado("error"))}>{t("boton")}</button>
      <span className="text-xs text-tenue" role="status">
        {estado === "ok" ? t("ok") : estado === "error" ? t("error") : t("ayuda")}
      </span>
    </div>
  );
}

function CamposDestino({ proyectoId, c, red, v, cambiar, portada, perfil, texto, problemas, alUsarEnDemas }: { proyectoId: string; c: CuentaInfo; red: RedInfo; v: Campos; cambiar: (v: Campos) => void; portada: PortadaV | null; perfil: string; texto: TextoPublicacion; problemas: Problema[]; alUsarEnDemas?: () => void }) {
  const t = useTranslations("ajustes.publicar");
  const to = useTranslations("ajustes.opcionesPublicar");
  const pre = `pub-${c.id}`;
  return (
    <div className="grid gap-3 border-l-2 border-borde pl-3 sm:grid-cols-2">
      {["youtube", "tiktok", "instagram"].includes(red.id) && <SugerirTexto proyectoId={proyectoId} red={red} v={v} cambiar={cambiar} />}
      <div className="sm:col-span-2">
        <label className="etiqueta" htmlFor={`${pre}-titulo`}>
          {t("campos.titulo", { n: Array.from(v.titulo).length })}
          {red.id === "youtube" && <span className="font-normal text-tenue">{t("campos.tituloVisible", { n: LIMITES.youtube.tituloVisible })}</span>}
        </label>
        <input id={`${pre}-titulo`} className="campo" value={v.titulo} maxLength={100} required onChange={(e) => cambiar({ ...v, titulo: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <label className="etiqueta" htmlFor={`${pre}-desc`}>{t("campos.descripcion", { n: v.descripcion.length })}</label>
        <textarea id={`${pre}-desc`} className="campo min-h-20" value={v.descripcion} maxLength={5000} onChange={(e) => cambiar({ ...v, descripcion: e.target.value })} />
      </div>
      {alUsarEnDemas && (
        <div className="sm:col-span-2">
          <button type="button" className="boton py-0.5 text-xs" onClick={alUsarEnDemas}>{t("campos.usarEnDemas")}</button>
        </div>
      )}
      <div>
        <label className="etiqueta" htmlFor={`${pre}-priv`}>{t("campos.privacidad")}</label>
        <div className="flex"><SelectorPrivacidad id={`${pre}-priv`} red={red} valor={v.privacidad as Privacidad} cambiar={(privacidad) => cambiar({ ...v, privacidad })} /></div>
      </div>
      {red.id === "youtube" && (
        <div className="sm:col-span-2">
          {perfil !== "youtube-16x9" ? (
            <p className="text-xs text-tenue">{t("campos.shorts")}</p>
          ) : portada ? (
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" checked={v.portada} onChange={(e) => cambiar({ ...v, portada: e.target.checked })} />
              {/* eslint-disable-next-line @next/next/no-img-element -- archivo local */}
              <img src={`${archivo(portada.archivo)}?v=${encodeURIComponent(portada.creada)}`} alt="" className="h-10 rounded" />
              <span>{t("campos.usarPortada")} <span className="block text-xs text-tenue">{t("campos.portadaVerificado")}</span></span>
            </label>
          ) : (
            <p className="text-xs text-tenue">{t("campos.sinPortada")}</p>
          )}
        </div>
      )}
      <div className="space-y-2 sm:col-span-2">
        <NotaPrivacidad red={red} valor={v.privacidad as Privacidad} />
        {red.id !== "facebook" && (
          <details className="text-sm">
            <summary className="cursor-pointer text-acento">{to("masVideo")}</summary>
            <div className="mt-3"><OpcionesRed pre={pre} red={red} valor={{ ...v.opciones, privacidad: v.privacidad as Privacidad }} cambiar={(x) => cambiar({ ...v, opciones: { ...v.opciones, ...x } })} /></div>
          </details>
        )}
      </div>
      <RevisionTexto red={red} problemas={problemas} alArreglar={(id) => cambiar({ ...v, ...arreglar(texto, id) })} />
    </div>
  );
}

type ProductoPropuesto = { producto: ProductoDimerso | null; deCampana: boolean; negocioId?: string | null };

/** De qué producto de Dimerso es: viene elegido si el video es de una campaña; la persona lo puede cambiar. */
function useProductoDimerso(proyectoId: string) {
  const [propuesto, setPropuesto] = useState<ProductoPropuesto | null>(null);
  const [producto, setProducto] = useState<ProductoDimerso | null | undefined>(undefined);
  useEffect(() => {
    pedir<ProductoPropuesto>(`/api/proyectos/${proyectoId}/producto-dimerso`).then(setPropuesto, () => setPropuesto({ producto: null, deCampana: false }));
  }, [proyectoId]);
  const productoElegido = producto !== undefined ? producto : (propuesto?.producto ?? null);
  return { propuesto, productoElegido, setProducto };
}

/** Lo que hay que saber de las cuentas antes de elegir: si cargaron, si hay alguna y cuáles piden permiso otra vez. */
function AvisosCuentas({ datos, error, perfil, hayCuentas, sinPermiso }: { datos: DatosCuentas | null; error: string | null; perfil: string; hayCuentas: boolean; sinPermiso: CuentaInfo[] }) {
  const t = useTranslations("ajustes.publicar");
  const tCuentas = useTranslations("ajustes.cuentas");
  const nombreForma = useNombreForma();
  return (
    <>
      {error && !datos && <Aviso tipo="error">{error}</Aviso>}
      {!datos && !error && <p className="text-sm text-tenue">{t("cargandoCuentas")}</p>}
      {datos && !datos.vpn.ok && <Aviso tipo="alerta">{t("vpnCola", { vpn: textoVpn(datos.vpn, tCuentas) })}</Aviso>}
      {datos && !hayCuentas && (
        <p className="text-sm text-tenue">
          {t.rich("sinCuentas", { forma: nombreForma(perfil), enlace: (c) => <Link className="text-acento hover:underline" href="/cuentas">{c}</Link> })}
        </p>
      )}
      {sinPermiso.length > 0 && (
        <p className="text-xs text-amber-300">
          {t.rich("reconectar", { lista: sinPermiso.map((c) => c.alias ?? c.usuario).join(", "), n: sinPermiso.length, enlace: (c) => <Link className="underline" href="/cuentas">{c}</Link> })}
        </p>
      )}
    </>
  );
}

export function PanelPublicar({ proyectoId, render, nombre, tema, publicaciones, alCambiar }: {
  proyectoId: string;
  render: { id: string; perfil: string; informeQc: { reglas: ReglaQc[] } | null };
  nombre: string;
  tema: string;
  publicaciones: PublicacionV[];
  alCambiar: () => void;
}) {
  const t = useTranslations("ajustes.publicar");
  const tComun = useTranslations("comun");
  const nombreForma = useNombreForma();
  const { datos, error } = useSondeo<DatosCuentas>("/api/cuentas", 60_000);
  const { datos: dp } = useSondeo<{ elegida: PortadaV | null }>(`/api/proyectos/${proyectoId}/portada`, 60_000);
  const portada = dp?.elegida ?? null;
  const { datos: dt } = useSondeo<{ porCuenta: Record<string, string[]> }>("/api/cuentas/titulos", 60_000);
  const { datos: dc } = useSondeo<DatosCreditos>(`/api/proyectos/${proyectoId}/creditos`, 60_000);
  const { perfil: negocio } = usePerfil();
  const enlace = enlaceUsable(negocio?.enlace);
  const [marcadas, setMarcadas] = useState<Record<string, Campos>>({});
  const [cuando, setCuando] = useState<Cuando>("ahora");
  const [horas, setHoras] = useState<Record<string, string>>({});
  const { datos: dh } = useSondeo<{ porCuenta: Record<string, HoraSugerida> }>("/api/cuentas/horas", 60_000);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  const { propuesto, productoElegido, setProducto } = useProductoDimerso(proyectoId);

  const { redes, negocioVideo, conectadas, propias, ajenas, sinPermiso } = cuentasParaVideo(datos, render.perfil, propuesto?.negocioId);
  const ya = new Set(publicaciones.filter((p) => p.renderId === render.id && !["cancelada", "fallida"].includes(p.estado)).map((p) => p.cuenta.id));
  const elegidas = conectadas.filter((c) => marcadas[c.id]);
  const licencia = (render.informeQc?.reglas ?? []).filter((g) => g.id.includes("licencia") && (g.aviso || !g.ok));
  // Lo elegido a mano arranca en la hora sugerida: se cambia sólo lo que haga falta.
  const horasPuestas = { ...Object.fromEntries(Object.entries(dh?.porCuenta ?? {}).map(([id, s]) => [id, paraCampo(s.cuando)])), ...horas };
  const horaDe = (c: CuentaInfo) => horaElegida(cuando, { red: c.red, privacidad: marcadas[c.id]!.privacidad }, dh?.porCuenta[c.id], horasPuestas[c.id]);
  const faltaHora = elegidas.some((c) => horaDe(c) === undefined);
  // YouTube pone público lo programado cuando llega la hora, aunque se suba privado.
  const hayPublico = elegidas.some((c) => esPublico(c.red, marcadas[c.id]!.privacidad) || (c.red === "youtube" && cuando !== "ahora"));

  /** Con lo que arranca una cuenta al marcarla. */
  function inicial(c: CuentaInfo): Campos {
    const red = redes.get(c.red)!;
    // El título de la portada elegida, si hay: es el que la persona eligió para este video.
    const titulo = (portada?.titulo ?? nombre).slice(0, 100);
    // Los créditos que hacen falta (panel-creditos.tsx) van al final de la descripción.
    const creditos = textoCreditos(dc);
    const descripcion = creditos ? `${tema.slice(0, 5000 - creditos.length - 2)}\n\n${creditos}` : tema.slice(0, 5000);
    // Cómo publica esta cuenta (Cuentas): su privacidad, su texto fijo y sus opciones.
    const opciones = leerOpciones(c.publicar);
    return { titulo, descripcion: conPie(descripcion, opciones.pie), privacidad: privacidadEfectiva(opciones, red.privacidades as Privacidad[]), opciones, portada: red.id === "youtube" && render.perfil === "youtube-16x9" && !!portada };
  }

  function alternar(c: CuentaInfo) {
    setMarcadas((m) => {
      if (m[c.id]) {
        const { [c.id]: _quitada, ...resto } = m;
        void _quitada;
        return resto;
      }
      return { ...m, [c.id]: inicial(c) };
    });
  }

  const porMarcar = propias.filter((c) => !ya.has(c.id) && !marcadas[c.id]);
  const marcarTodas = () => setMarcadas((m) => ({ ...Object.fromEntries(porMarcar.map((c) => [c.id, inicial(c)])), ...m }));
  const fila = (c: CuentaInfo) => {
    const red = redes.get(c.red)!;
    const publicada = ya.has(c.id);
    return (
      <div key={c.id} className="space-y-2">
        <label className="flex flex-wrap items-center gap-x-2 text-sm">
          <input type="checkbox" className="shrink-0" checked={!!marcadas[c.id]} disabled={publicada} onChange={() => alternar(c)} />
          <span className="font-medium">{red.nombre}</span>
          <span className="min-w-0">{c.alias ?? c.usuario}</span>
          {c.alias && <span className="min-w-0 text-tenue">{c.usuario}</span>}
          {publicada && <span className="text-xs text-tenue">{t("yaEnCuenta")}</span>}
        </label>
        {marcadas[c.id] && <CamposDestino proyectoId={proyectoId} c={c} red={red} v={marcadas[c.id]!} cambiar={(v) => setMarcadas((m) => ({ ...m, [c.id]: v }))} portada={portada} perfil={render.perfil} texto={textos.get(c.id)!} problemas={problemas.get(c.id) ?? []} alUsarEnDemas={elegidas.length > 1 ? () => usarEnDemas(c) : undefined} />}
      </div>
  );
  };

  function usarEnDemas(origen: CuentaInfo) {
    setMarcadas((m) => {
      const de = m[origen.id];
      if (!de) return m;
      return Object.fromEntries(Object.entries(m).map(([id, v]) => {
        const red = conectadas.find((c) => c.id === id)?.red;
        return [id, id === origen.id || !red ? v : { ...v, titulo: de.titulo, descripcion: descripcionPara(red, de.descripcion, enlace) }];
      }));
    });
  }

  // Lo que se copia para pegar a mano: lo ya escrito en una cuenta o, sin ninguna, el nombre y el tema.
  function textoSuelto() {
    const escrito = elegidas[0] ? marcadas[elegidas[0].id]! : null;
    return textoParaOtrasRedes(escrito?.titulo ?? portada?.titulo ?? nombre, escrito?.descripcion ?? tema, enlace);
  }

  async function publicar() {
    if (hayPublico && licencia.length > 0 && !confirm(t("confirmarLicencia"))) return;
    setEnviando(true);
    setMsg(null);
    try {
      const destinos = elegidas.map((c) => {
        const v = marcadas[c.id]!;
        const programada = horaDe(c) ?? null;
        return { cuentaId: c.id, titulo: v.titulo.trim(), descripcion: v.descripcion, privacidad: programada && c.red === "youtube" ? "privado" : v.privacidad, opciones: v.opciones, programada, ...(v.portada ? { portada: true } : {}) };
      });
      const r = await postJson<{ publicaciones: { estado: string; trabajoId: string | null; idExterno: string | null }[] }>(`/api/proyectos/${proyectoId}/publicar`, { renderId: render.id, destinos, productoDimerso: productoElegido });
      const { publicaciones: hechas } = r;
      const guardadas = hechas.filter(esBorradorDeGeeper).length;
      const subiendo = hechas.length - guardadas;
      setMsg({ tipo: "ok", t: [subiendo ? t(cuando === "ahora" ? "encoladas" : "programadas", { n: subiendo }) : "", guardadas ? t("guardadasBorrador", { n: guardadas }) : ""].filter(Boolean).join(" ") });
      setMarcadas({});
      setHoras({});
      setCuando("ahora");
      alCambiar();
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setEnviando(false);
    }
  }

  const textos = new Map(elegidas.map((c): [string, TextoPublicacion] => {
    const v = marcadas[c.id]!;
    return [c.id, { red: c.red, titulo: v.titulo, descripcion: v.descripcion, titulosPrevios: titulosDe(publicaciones, c.id, dt?.porCuenta), tituloSugerido: nombre, descripcionSugerida: tema }];
  }));
  const problemas = new Map([...textos].map(([id, t]) => [id, revisarTexto(t)]));
  const invalido = elegidas.some((c) => bloquea(problemas.get(c.id) ?? []));

  function selectorCuentas() {
    return (
      conectadas.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="etiqueta">{t("cuentasQueAdmiten", { forma: nombreForma(render.perfil) })}</legend>
          {porMarcar.length > 1 && <button type="button" className="boton py-0.5 text-xs" onClick={marcarTodas}>{t("marcarTodas")}</button>}
          {negocioVideo && propias.some((c) => (c.negocios ?? []).includes(negocioVideo.id)) && <p className="text-xs text-tenue">{t("delNegocio", { negocio: negocioVideo.nombre })}</p>}
          {propias.map(fila)}
          {ajenas.length > 0 && (
            <details className="space-y-3">
              <summary className="cursor-pointer text-xs text-tenue">{t("otrosNegocios", { n: ajenas.length })}</summary>
              <div className="mt-2 space-y-3">{ajenas.map(fila)}</div>
            </details>
          )}
        </fieldset>
      )
    );
  }

  function avisoLicencias() {
    return (
      hayPublico && licencia.length > 0 && (
        <Aviso tipo="alerta">
          <p className="font-medium">{t("avisoLicencia")}</p>
          <ul className="mt-1 list-disc pl-5">
            {licencia.map((g) => <li key={g.id}>{g.nombre}{g.detalle ? `: ${g.detalle}` : ""}</li>)}
          </ul>
          <p className="mt-1">{t("licenciaDudosa")}</p>
        </Aviso>
      )
    );
  }

  function opcionesPublicacion() {
    return (
      elegidas.length > 0 && (
        <div>
          <label className="etiqueta" htmlFor="publicar-producto">{t("deQueProducto")}</label>
          <select id="publicar-producto" className="campo sm:max-w-xs" value={productoElegido ?? ""} onChange={(e) => setProducto(ProductoDimerso.safeParse(e.target.value).data ?? null)}>
            {Object.entries(PRODUCTOS_DIMERSO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            <option value="">{t("otroNinguno")}</option>
          </select>
          <p className="mt-1 text-xs text-tenue">{propuesto?.deCampana ? `${t("deCampana")} ` : ""}{t("calendario")}</p>
        </div>
      )
    );
  }

  function botonPublicar() {
    return (
      conectadas.length > 0 && (
        <button type="button" className="boton boton-primario" disabled={enviando || elegidas.length === 0 || invalido || faltaHora} onClick={() => void publicar()}>
          {enviando ? t("encolando") : t(elegidas.some((c) => horaDe(c) !== null) ? "programarEn" : "publicarEn", { n: elegidas.length })}
        </button>
      )
    );
  }

  return (
    <>
      <section className="tarjeta space-y-4 p-4" aria-labelledby="publicar-titulo">
        <h2 id="publicar-titulo" className="font-medium">{t("titulo")}</h2>
        <AvisosCuentas datos={datos} error={error} perfil={render.perfil} hayCuentas={conectadas.length > 0} sinPermiso={sinPermiso} />
        {selectorCuentas()}
        {enlace && elegidas.length > 1 && <p className="text-xs text-tenue">{t("enlaceAgrega", { redes: REDES_CON_ENLACE.map((r) => NOMBRE_RED[r]).join(` ${tComun("y")} `) })}</p>}
        <CopiarTexto texto={textoSuelto()} />
        {elegidas.length > 0 && (
          <CuandoSale cuando={cuando} cambiar={setCuando} sugeridas={dh?.porCuenta ?? null} horas={horasPuestas} ponerHora={(id, v) => setHoras((h) => ({ ...h, [id]: v }))}
            filas={elegidas.map((c) => ({ id: c.id, red: c.red, nombreRed: redes.get(c.red)!.nombre, cuenta: c.alias ?? c.usuario, privacidad: marcadas[c.id]!.privacidad }))} />
        )}
        {avisoLicencias()}
        {opcionesPublicacion()}
        {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
        {botonPublicar()}
        {invalido && <p className="text-xs text-red-300" role="status">{t("arregla")}</p>}
        <div className="space-y-2 border-t border-borde pt-3">
          <h3 className="text-sm font-medium">{t("deEsteProyecto")}</h3>
          <ListaPublicaciones publicaciones={publicaciones} alCambiar={alCambiar} />
        </div>
      </section>
    <TextoParaLinkedIn proyectoId={proyectoId} />
    <MensajesClientes proyectoId={proyectoId} />
    </>
  );
}

function cuentasParaVideo(datos: DatosCuentas | null, perfil: string, negocioPropuesto?: string | null) {
  const redes = new Map((datos?.redes ?? []).map((r) => [r.id, r]));
  const compatibles = (datos?.cuentas ?? []).filter((c) => redes.get(c.red)?.formatos.includes(perfil));
  // Cada empresa publica en sus cuentas: las del negocio del video (el de su campaña, o el activo) van
  // primero, y las de otros negocios quedan aparte para no publicar en la empresa equivocada.
  const idNegocio = negocioPropuesto ?? datos?.negocioActivo ?? null;
  const negocioVideo = (datos?.negocios ?? []).find((n) => n.id === idNegocio) ?? null;
  const deOtro = (c: CuentaInfo) => !!negocioVideo && (c.negocios ?? []).length > 0 && !(c.negocios ?? []).includes(negocioVideo.id);
  const conectadas = compatibles.filter((c) => c.estado === "conectada");
  const propias = conectadas.filter((c) => !deOtro(c)).sort((a, b) => Number((b.negocios ?? []).includes(idNegocio ?? "")) - Number((a.negocios ?? []).includes(idNegocio ?? "")));
  const ajenas = conectadas.filter(deOtro);
  const sinPermiso = compatibles.filter((c) => c.estado === "reconectar");
  return { redes, negocioVideo, conectadas, propias, ajenas, sinPermiso };
}
