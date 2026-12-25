"use client";
import { ActualizarApp } from "./actualizar-app";
import { BOTON, Caja, Dato, Fila, Interruptor, Lateral } from "./media-piezas";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Aviso, pedir } from "./comun";
import { abrirCuentanos } from "./dialogo-opinion";
import { LiberarEspacio } from "./liberar-espacio";
import { GrupoVentanas, PartesAngosta, usePaginado } from "./ventanas";
import Link from "next/link";
import { numero } from "@/lib/formato";
import type { DatosFuentes } from "./media-fuentes";
import { CATEGORIAS, ORDENES_FUENTES, type AjustesFuentes } from "./media-fuentes";

export { BOTON, Caja, Dato, Fila, Interruptor, Lateral };

/** Lo que se ajusta en Media → Configuración (se guarda en esta computadora). */
export interface AjustesMedia {
  ocultarComunidad: boolean;
  abrirEn: "apps" | "fuentes";
  buscarCada: "auto" | "hora" | "manual";
  instalarSolas: boolean;
  avisar: boolean;
  densidad: "compacta" | "comoda";
  iconos: "chico" | "mediano" | "grande";
  tarjetas: "chicas" | "normales" | "grandes";
  previas: boolean;
  /** Dónde se abren las apps y los programas instalados: dentro de Geeper o en su propia ventana. */
  abrirApps: "dentro" | "ventana";
}
export const AJUSTES_INICIALES: AjustesMedia = {
  ocultarComunidad: false, abrirEn: "apps", buscarCada: "auto", instalarSolas: false, avisar: true,
  densidad: "comoda", iconos: "mediano", tarjetas: "normales", previas: true, abrirApps: "dentro",
};
/** Cada cuánto se revisa si hay versiones nuevas cuando no se instala nada. */
export const ESPERA_REVISAR: Record<AjustesMedia["buscarCada"], number> = { auto: 30_000, hora: 3_600_000, manual: Infinity };
export const TAM_ICONO: Record<AjustesMedia["iconos"], string> = { chico: "2.5rem", mediano: "3.5rem", grande: "4.5rem" };
export const ANCHO_TARJETA: Record<AjustesMedia["tarjetas"], string> = { chicas: "15rem", normales: "19rem", grandes: "25rem" };

export interface AvisoMedia { id: string; texto: string; tipo: "nueva" | "curso" | "error" | "ok"; accion?: { texto: string; hacer: () => void } }

type Seccion = "apps" | "actualizaciones" | "apariencia" | "almacenamiento" | "fuentes" | "avanzado";
/** El nombre de cada sección es «media.ajustes.secciones.<valor>». */
const SECCIONES: Seccion[] = ["apps", "actualizaciones", "apariencia", "almacenamiento", "fuentes", "avanzado"];

export const formatoBytes = (b: number, idioma = "es") => {
  if (b < 1024) return `${b} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = b / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString(idioma, { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u[i]}`;
};

function Opciones<T extends string>({ valor, opciones, cambiar, etiqueta }: { valor: T; opciones: { valor: T; texto: string }[]; cambiar: (v: T) => void; etiqueta: string }) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="segmentado shrink-0">
      {opciones.map((o) => (
        <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} onClick={() => cambiar(o.valor)}
          className="segmento">
          {o.texto}
        </button>
      ))}
    </div>
  );
}

interface AppResumen {
  app: string; nombre: string; editor?: string; instalada: string | null; icono?: string | null;
  ultima: { version: string; fecha: string; url: string; notas: string } | null; actualizada?: string | null; repo?: string | null;
}
interface DatosAlmacenamiento {
  disco: { libre: number; total: number } | null;
  apps: { app: string; nombre: string; enUso: string | null; bytes: number; anteriores: { version: string; bytes: number }[] }[];
  letras: { familias: number; bytes: number };
}

/** Media → Configuración, como la del ArtCraft Launcher: secciones a la izquierda, ajustes al centro y un resumen a la derecha. */
/** Una sección de la configuración que no es de las apps (la pone la página de Configuración de Geeper). */
export interface SeccionExtra { valor: string; texto: string; centro: React.ReactNode; lateral?: React.ReactNode }

export function ConfiguracionMedia({ ajustes, cambiar, fuentes, cambiarFuentes, vista, cambiarVista, apps, comprobado, revisarAhora, revisando, volver, restablecer, extras = [], inicial }: {
  ajustes: AjustesMedia;
  cambiar: (a: Partial<AjustesMedia>) => void;
  fuentes: AjustesFuentes;
  cambiarFuentes: (a: Partial<AjustesFuentes>) => void;
  vista: "cuadricula" | "lista";
  cambiarVista: (v: "cuadricula" | "lista") => void;
  apps: AppResumen[];
  comprobado: string | null;
  revisarAhora: () => void;
  revisando: boolean;
  /** Sin él (página «Configuración» del menú) no hay botón «Volver». */
  volver?: () => void;
  restablecer: () => void;
  /** Van antes de las de las apps, en este orden. */
  extras?: SeccionExtra[];
  /** La sección con la que se abre (si existe). */
  inicial?: string;
}) {
  const tr = useTranslations("media.ajustes");
  const idioma = useLocale();
  const bytes = (n: number) => formatoBytes(n, idioma);
  const todas = [...extras.map((e) => ({ valor: e.valor, texto: e.texto })), ...SECCIONES.map((valor) => ({ valor: valor as string, texto: tr(`secciones.${valor}`) }))];
  const [seccion, setSeccion] = useState<string>(() => (inicial && todas.some((t) => t.valor === inicial) ? inicial : (todas[0]?.valor ?? "apps")));
  const [almac, setAlmac] = useState<DatosAlmacenamiento | null>(null);
  const [letras, setLetras] = useState<DatosFuentes | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const idSecciones = useId();
  const porPrograma = usePaginado(almac?.apps ?? [], [8, 5]);
  // En el teléfono el resumen de al lado se abre con un botón.
  const [verResumen, setVerResumen] = useState(false);

  useEffect(() => {
    titulo.current?.focus();
  }, []);
  useEffect(() => {
    if (seccion === "almacenamiento") void pedir<DatosAlmacenamiento>("/api/media/almacenamiento").then(setAlmac, (e: unknown) => setMsg({ tipo: "error", texto: String(e instanceof Error ? e.message : e) }));
    if (seccion === "fuentes") void pedir<DatosFuentes>("/api/fuentes").then(setLetras, () => setLetras(null));
  }, [seccion]);

  async function hacer(f: () => Promise<string>) {
    setOcupado(true);
    setMsg(null);
    try {
      setMsg({ tipo: "ok", texto: await f() });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
    setOcupado(false);
  }

  // Sólo se construyen los paneles visibles, incluidas las secciones adicionales.
  const extra = extras.find((e) => e.valor === seccion);
  const activa = SECCIONES.find((valor) => valor === seccion);
  const comunidad = seccion === "apps" ? apps.filter((a) => a.editor && a.editor !== "ArtCraft").length : 0;

  function contenidoCentral(valor: Seccion): React.ReactNode {
    switch (valor) {
      case "apps": return (
        <>
          <Caja>
            <Fila titulo={tr("apps.dondeTitulo")} ayuda={tr("apps.dondeAyuda")}>
              <Opciones etiqueta={tr("apps.dondeTitulo")} valor={ajustes.abrirApps} cambiar={(v) => cambiar({ abrirApps: v })} opciones={[{ valor: "dentro", texto: tr("apps.dentro") }, { valor: "ventana", texto: tr("apps.ventana") }]} />
            </Fila>
            <Fila titulo={tr("apps.alAbrirTitulo")} ayuda={tr("apps.alAbrirAyuda")}>
              <Opciones etiqueta={tr("apps.alAbrir")} valor={ajustes.abrirEn} cambiar={(v) => cambiar({ abrirEn: v })} opciones={[{ valor: "apps", texto: tr("apps.aplicaciones") }, { valor: "fuentes", texto: tr("apps.fuentes") }]} />
            </Fila>
            <Fila titulo={tr("apps.ocultarTitulo")} ayuda={tr("apps.ocultarAyuda", { n: comunidad })}>
              <Interruptor etiqueta={tr("apps.ocultarTitulo")} activo={ajustes.ocultarComunidad} cambiar={(v) => cambiar({ ocultarComunidad: v })} />
            </Fila>
          </Caja>
          <Caja titulo={tr("apps.comunidad")}>
            <Fila titulo={tr("apps.cuentanosTitulo")} ayuda={tr("apps.cuentanosAyuda")}>
              <button type="button" className={BOTON} onClick={() => abrirCuentanos()}>{tr("apps.cuentanos")}</button>
            </Fila>
            <Fila titulo={tr("apps.artcraftTitulo")} ayuda={tr("apps.artcraftAyuda")}>
              <a className={BOTON} href="https://getartcraft.com" target="_blank" rel="noreferrer">{tr("apps.abrirPagina")}</a>
            </Fila>
          </Caja>
        </>
      );
      case "actualizaciones": return (
        <PartesAngosta grupo="ajustes-actualizar" etiqueta={tr("secciones.actualizaciones")} items={[
          { id: "geeper", titulo: "Geeper", contenido: <ActualizarApp /> },
          { id: "apps", titulo: tr("alm.apps"), contenido: <>
          <Caja>
            <Fila titulo={tr("act.buscarTitulo")} ayuda={tr("act.buscarAyuda")}>
              <select value={ajustes.buscarCada} onChange={(e) => cambiar({ buscarCada: e.target.value as AjustesMedia["buscarCada"] })} aria-label={tr("act.buscarTitulo")}
                className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-base sm:text-sm">
                <option value="auto">{tr("act.auto")}</option>
                <option value="hora">{tr("act.hora")}</option>
                <option value="manual">{tr("act.manual")}</option>
              </select>
            </Fila>
            <Fila titulo={tr("act.solasTitulo")} ayuda={tr("act.solasAyuda")}>
              <Interruptor etiqueta={tr("act.solasTitulo")} activo={ajustes.instalarSolas} cambiar={(v) => cambiar({ instalarSolas: v })} />
            </Fila>
            <Fila titulo={tr("act.avisarTitulo")} ayuda={tr("act.avisarAyuda")}>
              <Interruptor etiqueta={tr("act.avisarTitulo")} activo={ajustes.avisar} cambiar={(v) => cambiar({ avisar: v })} />
            </Fila>
          </Caja>
          <Caja titulo={tr("act.catalogo")}>
            <Fila titulo={tr("act.launcherTitulo")} ayuda={comprobado ? tr("act.revisado", { fecha: new Date(comprobado).toLocaleString(idioma, { dateStyle: "medium", timeStyle: "short" }) }) : tr("act.sinRevisar")}>
              <button type="button" className={BOTON} disabled={revisando} onClick={revisarAhora}>{revisando ? tr("act.revisando") : tr("act.revisarAhora")}</button>
            </Fila>
          </Caja>
          </> },
        ]} />
      );
      case "apariencia": return (
        <Caja>
          <Fila titulo={tr("apa.comoTitulo")} ayuda={tr("apa.comoAyuda")}>
            <Opciones etiqueta={tr("apa.comoTitulo")} valor={vista} cambiar={cambiarVista} opciones={[{ valor: "cuadricula", texto: tr("apa.cuadricula") }, { valor: "lista", texto: tr("apa.lista") }]} />
          </Fila>
          <Fila titulo={tr("apa.densidad")} ayuda={tr("apa.densidadAyuda")}>
            <Opciones etiqueta={tr("apa.densidad")} valor={ajustes.densidad} cambiar={(v) => cambiar({ densidad: v })} opciones={[{ valor: "compacta", texto: tr("apa.compacta") }, { valor: "comoda", texto: tr("apa.comoda") }]} />
          </Fila>
          <Fila titulo={tr("apa.tarjetas")} ayuda={tr("apa.tarjetasAyuda")}>
            <Opciones etiqueta={tr("apa.tarjetas")} valor={ajustes.tarjetas} cambiar={(v) => cambiar({ tarjetas: v })} opciones={[{ valor: "chicas", texto: tr("apa.chicas") }, { valor: "normales", texto: tr("apa.normales") }, { valor: "grandes", texto: tr("apa.grandes") }]} />
          </Fila>
          <Fila titulo={tr("apa.iconos")} ayuda={tr("apa.iconosAyuda")}>
            <Opciones etiqueta={tr("apa.iconos")} valor={ajustes.iconos} cambiar={(v) => cambiar({ iconos: v })} opciones={[{ valor: "chico", texto: tr("apa.pequeno") }, { valor: "mediano", texto: tr("apa.mediano") }, { valor: "grande", texto: tr("apa.grande") }]} />
          </Fila>
        </Caja>
      );
      case "almacenamiento": return (
        <GrupoVentanas grupo="ajustes-espacio" etiqueta={tr("secciones.almacenamiento")} arriba items={[
          { id: "liberar", titulo: tr("alm.liberar"), contenido: <LiberarEspacio angosto /> },
          { id: "apps", titulo: tr("alm.apps"), contenido: <>
          <Caja titulo={tr("alm.apps")}>
            <Fila titulo={tr("alm.anteriores")} ayuda={almac ? tr("alm.anterioresAyuda", { tam: bytes(almac.apps.reduce((s, a) => s + a.anteriores.reduce((suma, v) => suma + v.bytes, 0), 0)) }) : tr("alm.calculando")}>
              <button type="button" className={BOTON} disabled={ocupado || !almac || almac.apps.every((a) => a.anteriores.length === 0)}
                onClick={() => void hacer(async () => {
                  const r = await pedir<{ liberado: number }>("/api/media/almacenamiento", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "borrar-anteriores" }) });
                  setAlmac(await pedir<DatosAlmacenamiento>("/api/media/almacenamiento?revisar=1"));
                  return tr("alm.liberado", { tam: bytes(r.liberado) });
                })}>
                {tr("alm.borrarAnteriores")}
              </button>
            </Fila>
          </Caja>
          <Caja titulo={tr("alm.espacio")}>
            {!almac ? <p className="px-5 py-4 text-sm text-tenue">{tr("alm.calculando")}</p> : (
              <>
                <div className="flex items-baseline justify-between border-b border-borde px-5 py-4">
                  <p className="text-lg font-semibold">{tr("alm.enTotal", { tam: bytes(almac.apps.reduce((s, a) => s + a.bytes, 0) + almac.letras.bytes) })}</p>
                  <p className="text-sm text-tenue">{tr("alm.instaladas", { n: almac.apps.length })}</p>
                </div>
                <details>
                  <summary className="cursor-pointer px-5 py-3 text-sm text-tenue">{tr("alm.porPrograma")}</summary>
                {porPrograma.pagina.map((a) => (
                  <div key={a.app} className="flex items-center justify-between gap-3 border-b border-borde px-5 py-3 text-sm last:border-b-0">
                    <span className="min-w-0 truncate">{a.nombre.replace(/Craft$/, "")}<span className="text-tenue"> · {a.enUso ? `v${a.enUso}` : tr("alm.sinVersion")}{a.anteriores.length ? ` · ${tr("alm.nAnteriores", { n: a.anteriores.length })}` : ""}</span></span>
                    <span className="font-mono text-xs tabular-nums text-tenue">{bytes(a.bytes)}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span>{tr("alm.letras")}<span className="text-tenue"> · {almac.letras.familias}</span></span>
                  <span className="font-mono text-xs tabular-nums text-tenue">{bytes(almac.letras.bytes)}</span>
                </div>
                  {porPrograma.botones && <div className="pb-3">{porPrograma.botones}</div>}
                </details>
              </>
            )}
          </Caja>
          </> },
        ]} />
      );
      case "fuentes": return (
        <>
          <Caja>
            <Fila titulo={tr("fue.previasTitulo")} ayuda={tr("fue.previasAyuda")}>
              <Interruptor etiqueta={tr("fue.previasTitulo")} activo={ajustes.previas} cambiar={(v) => cambiar({ previas: v })} />
            </Fila>
            <Fila titulo={tr("fue.ordenar")}>
              <select value={fuentes.orden} onChange={(e) => cambiarFuentes({ orden: e.target.value as AjustesFuentes["orden"] })} aria-label={tr("fue.ordenar")}
                className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-base sm:text-sm">
                {ORDENES_FUENTES.map((o) => <option key={o} value={o}>{tr(`fue.ordenes.${o}`)}</option>)}
              </select>
            </Fila>
            <Fila titulo={tr("fue.variables")} ayuda={tr("fue.variablesAyuda")}>
              <Interruptor etiqueta={tr("fue.variables")} activo={fuentes.soloVariables} cambiar={(v) => cambiarFuentes({ soloVariables: v })} />
            </Fila>
            <Fila titulo={tr("fue.varios")} ayuda={tr("fue.variosAyuda")}>
              <Interruptor etiqueta={tr("fue.varios")} activo={fuentes.variosEstilos} cambiar={(v) => cambiarFuentes({ variosEstilos: v })} />
            </Fila>
          </Caja>
          <Caja titulo={tr("fue.deDonde")}>
            <Fila titulo="Google Fonts" ayuda={tr("fue.googleAyuda")}>
              <span className="text-sm text-tenue">{letras ? tr("fue.familias", { n: numero(letras.catalogo.length) }) : "…"}</span>
            </Fila>
            <Fila titulo={tr("fue.vienen")} ayuda={tr("fue.vienenAyuda")}>
              <span className="text-sm text-tenue">{letras ? tr("fue.familias", { n: numero(letras.enGeeper.length) }) : "…"}</span>
            </Fila>
            <Fila titulo={tr("fue.volverBajar")} ayuda={letras?.comprobado ? tr("fue.bajado", { fecha: new Date(letras.comprobado).toLocaleString(idioma, { dateStyle: "medium", timeStyle: "short" }) }) : undefined}>
              <button type="button" className={BOTON} disabled={ocupado} onClick={() => void hacer(async () => {
                const d = await pedir<DatosFuentes>("/api/fuentes?revisar=1");
                setLetras(d);
                return tr("fue.listoFamilias", { n: numero(d.catalogo.length) });
              })}>{tr("fue.actualizar")}</button>
            </Fila>
          </Caja>
        </>
      );
      case "avanzado": return (
        <>
          <Caja titulo={tr("avz.revisarEquipo")}>
            <Fila titulo={tr("avz.queFalta")} ayuda={tr("avz.queFaltaAyuda")}>
              <Link className={BOTON} href="/sistema">{tr("avz.revisar")}</Link>
            </Fila>
          </Caja>
          <Caja titulo={tr("avz.restablecer")}>
            <Fila titulo={tr("avz.fabricaTitulo")} ayuda={tr("avz.fabricaAyuda")}>
              <button type="button" className={BOTON} onClick={() => { if (window.confirm(tr("avz.confirmar"))) { restablecer(); setMsg({ tipo: "ok", texto: tr("avz.hecho") }); } }}>{tr("avz.restablecerBoton")}</button>
            </Fila>
          </Caja>
        </>
      );
    }
  }

  function panelLateral(valor: Seccion): React.ReactNode {
    const instaladas = valor === "apps" || valor === "avanzado" ? apps.filter((a) => a.instalada).length : 0;
    switch (valor) {
      case "apps": {
        const editores = [...new Map(apps.filter((a) => a.repo).map((a) => [a.editor ?? "", a])).values()];
        return (
          <Lateral titulo={tr("lat.origen")}>
            <Dato k={tr("lat.appsInstaladas")} v={tr("lat.deTotal", { n: instaladas, total: apps.length })} />
            <Dato k={tr("lat.deComunidad")} v={comunidad} />
            <div className="space-y-2 border-t border-borde pt-3 text-sm">
              <p className="text-tenue">{tr("lat.comprueba")}</p>
              <ul className="space-y-1">
                {editores.map((a) => (
                  <li key={a.editor}><a className="underline" href={`https://github.com/${a.repo!.split("/")[0]}`} target="_blank" rel="noreferrer">{a.editor}</a></li>
                ))}
              </ul>
            </div>
          </Lateral>
        );
      }
      case "actualizaciones": {
        const novedad = apps.filter((a) => a.ultima?.fecha).sort((x, y) => (y.ultima!.fecha ?? "").localeCompare(x.ultima!.fecha ?? ""))[0];
        return novedad ? (
          <Lateral titulo={tr("lat.novedadDe", { nombre: novedad.nombre.replace(/Craft$/, ""), version: novedad.ultima!.version })}>
            <p className="text-sm text-tenue">{tr("lat.publicada", { fecha: new Date(novedad.ultima!.fecha).toLocaleDateString(idioma, { dateStyle: "medium" }) })}</p>
            {novedad.ultima!.notas ? <div className="max-h-72 overflow-y-auto whitespace-pre-line text-sm">{novedad.ultima!.notas.slice(0, 2000)}</div> : <p className="text-sm text-tenue">{tr("lat.masReciente")}</p>}
            <a className={`${BOTON} w-full`} href={novedad.ultima!.url} target="_blank" rel="noreferrer">{tr("lat.todasNovedades")}</a>
          </Lateral>
        ) : <Lateral titulo={tr("lat.queHayNuevo")}><p className="text-sm text-tenue">{tr("lat.sinNovedades")}</p></Lateral>;
      }
      case "apariencia": return (
        <Lateral titulo={tr("lat.asiSeVera")}>
          <p className="text-sm text-sky-300">{tr("lat.resumenAparienca", { densidad: ajustes.densidad, tarjetas: ajustes.tarjetas, iconos: ajustes.iconos })}</p>
          <div className={`rounded-[10px] border border-borde ${ajustes.densidad === "comoda" ? "space-y-3 p-4" : "space-y-2 p-3"}`}>
            <div className="flex items-center gap-3">
              <span className="grid shrink-0 place-items-center rounded-md border border-sky-800 bg-sky-950 font-semibold text-sky-200" style={{ width: TAM_ICONO[ajustes.iconos], height: TAM_ICONO[ajustes.iconos] }}>P</span>
              <div><p className="font-semibold">Photo</p><p className="text-xs text-tenue">{tr("lat.editarFotos")}</p></div>
            </div>
            <div className="flex gap-2"><span className={BOTON}>{tr("lat.abrir")}</span><span className={`${BOTON} border-transparent bg-[#0a84ff] text-white`}>{tr("lat.actualizar")}</span></div>
          </div>
        </Lateral>
      );
      case "almacenamiento": return (
        <Lateral titulo={tr("lat.disco")}>
          {almac?.disco ? (
            <>
              <Dato k={tr("lat.libre")} v={bytes(almac.disco.libre)} />
              <div className="h-2 overflow-hidden rounded-full bg-panel" role="img" aria-label={tr("lat.usadoPct", { n: Math.round((1 - almac.disco.libre / almac.disco.total) * 100) })}>
                <div className="h-full bg-sky-500" style={{ width: `${Math.round((1 - almac.disco.libre / almac.disco.total) * 100)}%` }} />
              </div>
              <p className="text-sm text-tenue">{tr("lat.usadosDe", { usado: bytes(almac.disco.total - almac.disco.libre), total: bytes(almac.disco.total) })}</p>
            </>
          ) : <p className="text-sm text-tenue">{almac ? tr("lat.noDisco") : tr("alm.calculando")}</p>}
        </Lateral>
      );
      case "fuentes": return (
        <Lateral titulo={tr("alm.letras")}>
          <Dato k={tr("lat.instaladasPorTi")} v={letras ? tr("fue.familias", { n: letras.instaladas.length }) : "…"} />
          <Dato k={tr("lat.favoritas")} v={letras ? letras.favoritas.length : "…"} />
          <p className="border-t border-borde pt-3 text-sm text-tenue">{tr("lat.letrasSirven")}</p>
          <div className="flex flex-wrap gap-1.5 text-xs text-tenue">{CATEGORIAS.map((c) => <span key={c.valor} className="rounded-full border border-borde px-2 py-0.5">{tr(`fue.categorias.${c.valor}`)}</span>)}</div>
        </Lateral>
      );
      case "avanzado": return (
        <Lateral titulo={tr("lat.diagnostico")}>
          <Dato k={tr("lat.appsCatalogo")} v={apps.length} />
          <Dato k={tr("lat.instaladas")} v={instaladas} />
          <Dato k={tr("lat.catalogoRevisado")} v={comprobado ? new Date(comprobado).toLocaleString(idioma, { dateStyle: "short", timeStyle: "short" }) : "—"} />
          <button type="button" className={`${BOTON} w-full`} onClick={() => void hacer(async () => {
            const texto = JSON.stringify({ apps: apps.map((a) => ({ app: a.app, instalada: a.instalada, ultima: a.ultima?.version ?? null })), ajustes, comprobado, navegador: navigator.userAgent }, null, 2);
            await navigator.clipboard.writeText(texto);
            return tr("lat.copiado");
          })}>{tr("lat.copiarDiagnostico")}</button>
        </Lateral>
      );
    }
  }

  const lateral = extra?.lateral ?? (activa && panelLateral(activa));
  return (
    <div className="space-y-4">
      {volver && <button type="button" onClick={volver} className="inline-flex h-9 items-center gap-2 rounded-[10px] px-2 text-sm text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white" aria-label={tr("volver")}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
        {tr("volver")}
      </button>}
      <h2 ref={titulo} tabIndex={-1} className="sr-only">{tr("seccionesTitulo")}</h2>
      <div className="grid gap-3 lg:gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,46rem)_minmax(16rem,20rem)]">
        <nav aria-label={tr("seccionesTitulo")} id={idSecciones}>
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
            {todas.map((s) => (
              <li key={s.valor} className="shrink-0">
                <button type="button" aria-current={seccion === s.valor ? "page" : undefined} onClick={() => { setSeccion(s.valor); setMsg(null); }}
                  className={`h-9 w-full whitespace-nowrap rounded-lg px-3 text-left text-sm transition-colors ${seccion === s.valor ? "bg-white/10 font-medium text-white" : "text-texto-2 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.06]"}`}>
                  {s.texto}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-3 lg:space-y-6">
          {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
          {extra?.centro ?? (activa && contenidoCentral(activa))}
        </div>
        <div className="min-w-0 space-y-3 lg:col-start-2 xl:col-start-auto">
          {lateral && <>
            <button type="button" className="boton lg:hidden!" aria-expanded={verResumen} onClick={() => setVerResumen(!verResumen)}>{tr(verResumen ? "ocultarResumen" : "verResumen")}</button>
            <div className={verResumen ? "" : "max-lg:hidden"}>{lateral}</div>
          </>}
        </div>
      </div>
    </div>
  );
}

