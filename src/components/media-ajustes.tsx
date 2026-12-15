"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Aviso, pedir } from "./comun";
import { abrirCuentanos } from "./dialogo-opinion";
import { LiberarEspacio } from "./liberar-espacio";
import Link from "next/link";
import type { DatosFuentes } from "./media-fuentes";
import { CATEGORIAS, ORDENES_FUENTES, type AjustesFuentes } from "./media-fuentes";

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
const SECCIONES: { valor: Seccion; texto: string }[] = [
  { valor: "apps", texto: "Apps" },
  { valor: "actualizaciones", texto: "Actualizaciones" },
  { valor: "apariencia", texto: "Apariencia" },
  { valor: "almacenamiento", texto: "Almacenamiento" },
  { valor: "fuentes", texto: "Fuentes" },
  { valor: "avanzado", texto: "Avanzado" },
];

export const BOTON = "boton shrink-0";

export const formatoBytes = (b: number) => {
  if (b < 1024) return `${b} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = b / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString("es", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u[i]}`;
};

export function Interruptor({ activo, cambiar, etiqueta }: { activo: boolean; cambiar: (v: boolean) => void; etiqueta: string }) {
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} onClick={() => cambiar(!activo)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 ${activo ? "bg-[#30d158]" : "bg-[#78788052]"}`}>
      <span className={`absolute left-[2px] top-[2px] size-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/.15),0_3px_1px_rgb(0_0_0/.06)] transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none ${activo ? "translate-x-5" : "translate-x-0"}`} />
    </button>
  );
}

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

export function Fila({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 [&+&]:border-t [&+&]:border-white/[.08]">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium">{titulo}</p>
        {ayuda && <p className="mt-0.5 text-sm text-tenue">{ayuda}</p>}
      </div>
      {children}
    </div>
  );
}

export const Caja = ({ titulo, children }: { titulo?: string; children: React.ReactNode }) => (
  <section className="space-y-2">
    {titulo && <h2 className="titulo-grupo px-4">{titulo}</h2>}
    <div className="rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel">{children}</div>
  </section>
);

export const Lateral = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <aside className="space-y-3 self-start rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-5">
    <h2 className="text-[15px] font-semibold">{titulo}</h2>
    {children}
  </aside>
);
export const Dato = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 text-sm"><span className="text-tenue">{k}</span><span className="text-right">{v}</span></div>
);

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
  const todas = [...extras.map((e) => ({ valor: e.valor, texto: e.texto })), ...SECCIONES];
  const [seccion, setSeccion] = useState<string>(() => (inicial && todas.some((t) => t.valor === inicial) ? inicial : (todas[0]?.valor ?? "apps")));
  const [almac, setAlmac] = useState<DatosAlmacenamiento | null>(null);
  const [letras, setLetras] = useState<DatosFuentes | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const idSecciones = useId();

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

  const instaladas = apps.filter((a) => a.instalada);
  const comunidad = apps.filter((a) => a.editor && a.editor !== "ArtCraft");
  const novedad = [...apps].filter((a) => a.ultima?.fecha).sort((x, y) => (y.ultima!.fecha ?? "").localeCompare(x.ultima!.fecha ?? ""))[0];
  const editores = [...new Map(apps.filter((a) => a.repo).map((a) => [a.editor ?? "", a])).values()];

  const centro: Record<Seccion, React.ReactNode> = {
    apps: (
      <>
        <Caja>
          <Fila titulo="Dónde se abren las apps" ayuda="Dentro de Geeper, sin salir de esta ventana. Si un programa no puede abrirse dentro, se abre en su ventana y te avisa.">
            <Opciones etiqueta="Dónde se abren las apps" valor={ajustes.abrirApps} cambiar={(v) => cambiar({ abrirApps: v })} opciones={[{ valor: "dentro", texto: "Dentro de Geeper" }, { valor: "ventana", texto: "En su propia ventana" }]} />
          </Fila>
          <Fila titulo="Al abrir Apps, mostrar" ayuda="La pestaña con la que empieza esta pantalla.">
            <Opciones etiqueta="Al abrir Apps" valor={ajustes.abrirEn} cambiar={(v) => cambiar({ abrirEn: v })} opciones={[{ valor: "apps", texto: "Aplicaciones" }, { valor: "fuentes", texto: "Fuentes" }]} />
          </Fila>
          <Fila titulo="Ocultar aplicaciones de la comunidad" ayuda={`Muestra sólo las del equipo de ArtCraft (las de la comunidad son ${comunidad.length}).`}>
            <Interruptor etiqueta="Ocultar aplicaciones de la comunidad" activo={ajustes.ocultarComunidad} cambiar={(v) => cambiar({ ocultarComunidad: v })} />
          </Fila>
        </Caja>
        <Caja titulo="Comunidad">
          <Fila titulo="Cuéntanos qué te falta" ayuda="Una idea, algo que no anda o una app que quieras ver aquí.">
            <button type="button" className={BOTON} onClick={() => abrirCuentanos()}>Cuéntanos</button>
          </Fila>
          <Fila titulo="Las apps de ArtCraft" ayuda="Novedades, guías y el Discord de su equipo.">
            <a className={BOTON} href="https://getartcraft.com" target="_blank" rel="noreferrer">Abrir su página</a>
          </Fila>
        </Caja>
      </>
    ),
    actualizaciones: (
      <>
        <Caja>
          <Fila titulo="Buscar actualizaciones" ayuda="Cada cuánto Geeper revisa si hay versiones nuevas.">
            <select value={ajustes.buscarCada} onChange={(e) => cambiar({ buscarCada: e.target.value as AjustesMedia["buscarCada"] })} aria-label="Buscar actualizaciones"
              className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-base sm:text-sm">
              <option value="auto">Automáticamente</option>
              <option value="hora">Una vez por hora</option>
              <option value="manual">Sólo cuando lo pida</option>
            </select>
          </Fila>
          <Fila titulo="Instalar las actualizaciones solas" ayuda="Cuando sale una versión nueva de una app que ya tienes, se instala sola, de a una. La anterior queda guardada para volver atrás.">
            <Interruptor etiqueta="Instalar las actualizaciones solas" activo={ajustes.instalarSolas} cambiar={(v) => cambiar({ instalarSolas: v })} />
          </Fila>
          <Fila titulo="Avisarme cuando haya una actualización" ayuda="Se marca la campana de arriba.">
            <Interruptor etiqueta="Avisarme cuando haya una actualización" activo={ajustes.avisar} cambiar={(v) => cambiar({ avisar: v })} />
          </Fila>
        </Caja>
        <Caja titulo="Catálogo">
          <Fila titulo="Catálogo del ArtCraft Launcher" ayuda={comprobado ? `Revisado ${new Date(comprobado).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}. Geeper comprueba su firma antes de usarlo.` : "Todavía no se revisó."}>
            <button type="button" className={BOTON} disabled={revisando} onClick={revisarAhora}>{revisando ? "Revisando…" : "Revisar ahora"}</button>
          </Fila>
        </Caja>
      </>
    ),
    apariencia: (
      <Caja>
        <Fila titulo="Cómo ver las apps" ayuda="En tarjetas grandes o en una lista compacta.">
          <Opciones etiqueta="Cómo ver las apps" valor={vista} cambiar={cambiarVista} opciones={[{ valor: "cuadricula", texto: "Cuadrícula" }, { valor: "lista", texto: "Lista" }]} />
        </Fila>
        <Fila titulo="Densidad" ayuda="Cómoda deja más aire entre las cosas.">
          <Opciones etiqueta="Densidad" valor={ajustes.densidad} cambiar={(v) => cambiar({ densidad: v })} opciones={[{ valor: "compacta", texto: "Compacta" }, { valor: "comoda", texto: "Cómoda" }]} />
        </Fila>
        <Fila titulo="Tamaño de las tarjetas" ayuda="Más chicas caben más por fila.">
          <Opciones etiqueta="Tamaño de las tarjetas" valor={ajustes.tarjetas} cambiar={(v) => cambiar({ tarjetas: v })} opciones={[{ valor: "chicas", texto: "Chicas" }, { valor: "normales", texto: "Normales" }, { valor: "grandes", texto: "Grandes" }]} />
        </Fila>
        <Fila titulo="Tamaño de los íconos" ayuda="El ícono de cada app en las tarjetas.">
          <Opciones etiqueta="Tamaño de los íconos" valor={ajustes.iconos} cambiar={(v) => cambiar({ iconos: v })} opciones={[{ valor: "chico", texto: "Pequeño" }, { valor: "mediano", texto: "Mediano" }, { valor: "grande", texto: "Grande" }]} />
        </Fila>
      </Caja>
    ),
    almacenamiento: (
      <>
        <LiberarEspacio />
        <Caja titulo="Apps">
          <Fila titulo="Versiones anteriores" ayuda={almac ? `${formatoBytes(almac.apps.reduce((s, a) => s + a.anteriores.reduce((t, v) => t + v.bytes, 0), 0))} en versiones que ya no usas. Sirven para volver atrás desde el menú «…» de cada app.` : "Calculando…"}>
            <button type="button" className={BOTON} disabled={ocupado || !almac || almac.apps.every((a) => a.anteriores.length === 0)}
              onClick={() => void hacer(async () => {
                const r = await pedir<{ liberado: number }>("/api/media/almacenamiento", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "borrar-anteriores" }) });
                setAlmac(await pedir<DatosAlmacenamiento>("/api/media/almacenamiento?revisar=1"));
                return `Listo: se liberaron ${formatoBytes(r.liberado)}.`;
              })}>
              Borrar anteriores
            </button>
          </Fila>
        </Caja>
        <Caja titulo="Espacio que usan las apps">
          {!almac ? <p className="px-5 py-4 text-sm text-tenue">Calculando…</p> : (
            <>
              <div className="flex items-baseline justify-between border-b border-borde px-5 py-4">
                <p className="text-lg font-semibold">{formatoBytes(almac.apps.reduce((s, a) => s + a.bytes, 0) + almac.letras.bytes)} en total</p>
                <p className="text-sm text-tenue">{almac.apps.length} {almac.apps.length === 1 ? "instalada" : "instaladas"}</p>
              </div>
              {almac.apps.map((a) => (
                <div key={a.app} className="flex items-center justify-between gap-3 border-b border-borde px-5 py-3 text-sm last:border-b-0">
                  <span className="min-w-0 truncate">{a.nombre.replace(/Craft$/, "")}<span className="text-tenue"> · {a.enUso ? `v${a.enUso}` : "sin versión en uso"}{a.anteriores.length ? ` · ${a.anteriores.length} anterior${a.anteriores.length === 1 ? "" : "es"}` : ""}</span></span>
                  <span className="font-mono text-xs tabular-nums text-tenue">{formatoBytes(a.bytes)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>Letras instaladas<span className="text-tenue"> · {almac.letras.familias}</span></span>
                <span className="font-mono text-xs tabular-nums text-tenue">{formatoBytes(almac.letras.bytes)}</span>
              </div>
            </>
          )}
        </Caja>
      </>
    ),
    fuentes: (
      <>
        <Caja>
          <Fila titulo="Mostrar vistas previas de las letras" ayuda="Las que no instalaste se dibujan pidiendo a Google sólo las letras del texto de prueba. Apagado, se ven con una letra común.">
            <Interruptor etiqueta="Mostrar vistas previas de las letras" activo={ajustes.previas} cambiar={(v) => cambiar({ previas: v })} />
          </Fila>
          <Fila titulo="Ordenar las letras por">
            <select value={fuentes.orden} onChange={(e) => cambiarFuentes({ orden: e.target.value as AjustesFuentes["orden"] })} aria-label="Ordenar las letras por"
              className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-base sm:text-sm">
              {ORDENES_FUENTES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
            </select>
          </Fila>
          <Fila titulo="Sólo letras variables" ayuda="Las que tienen todos los gruesos en un solo archivo.">
            <Interruptor etiqueta="Sólo letras variables" activo={fuentes.soloVariables} cambiar={(v) => cambiarFuentes({ soloVariables: v })} />
          </Fila>
          <Fila titulo="Sólo letras con varios estilos" ayuda="Con negrita, cursiva u otros gruesos.">
            <Interruptor etiqueta="Sólo letras con varios estilos" activo={fuentes.variosEstilos} cambiar={(v) => cambiarFuentes({ variosEstilos: v })} />
          </Fila>
        </Caja>
        <Caja titulo="De dónde salen las letras">
          <Fila titulo="Google Fonts" ayuda="Todas libres y gratis. Sólo las que escriben español.">
            <span className="text-sm text-tenue">{letras ? `${letras.catalogo.length.toLocaleString("es")} familias` : "…"}</span>
          </Fila>
          <Fila titulo="Vienen con Geeper" ayuda="Listas sin internet.">
            <span className="text-sm text-tenue">{letras ? `${letras.enGeeper.length} familias` : "…"}</span>
          </Fila>
          <Fila titulo="Volver a bajar el catálogo" ayuda={letras?.comprobado ? `Bajado ${new Date(letras.comprobado).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}. Se renueva solo una vez al día.` : undefined}>
            <button type="button" className={BOTON} disabled={ocupado} onClick={() => void hacer(async () => {
              const d = await pedir<DatosFuentes>("/api/fuentes?revisar=1");
              setLetras(d);
              return `Listo: ${d.catalogo.length.toLocaleString("es")} familias.`;
            })}>Actualizar</button>
          </Fila>
        </Caja>
      </>
    ),
    avanzado: (
      <>
        <Caja titulo="Revisar el equipo">
          <Fila titulo="Qué falta y cómo arreglarlo" ayuda="Revisa la tarjeta de video, los programas y los modelos que usa Geeper. No cambia nada.">
            <Link className={BOTON} href="/sistema">Revisar</Link>
          </Fila>
        </Caja>
        <Caja titulo="Restablecer">
          <Fila titulo="Volver a los ajustes de fábrica de las apps" ayuda="Borra cómo se ven y se ordenan las apps, las fijadas y el texto de prueba de las letras. Las apps, las letras instaladas y tus videos se quedan.">
            <button type="button" className={BOTON} onClick={() => { if (window.confirm("¿Volver a los ajustes de fábrica de las apps?")) { restablecer(); setMsg({ tipo: "ok", texto: "Listo: las apps volvieron a los ajustes de fábrica." }); } }}>Restablecer…</button>
          </Fila>
        </Caja>
      </>
    ),
  };

  const lateral: Record<Seccion, React.ReactNode> = {
    apps: (
      <Lateral titulo="Programas y origen">
        <Dato k="Apps instaladas" v={`${instaladas.length} de ${apps.length}`} />
        <Dato k="De la comunidad" v={comunidad.length} />
        <div className="space-y-2 border-t border-borde pt-3 text-sm">
          <p className="text-tenue">Antes de instalar, Geeper comprueba la firma del catálogo y la suma de cada archivo contra la que publica su autor.</p>
          <ul className="space-y-1">
            {editores.map((a) => (
              <li key={a.editor}><a className="underline" href={`https://github.com/${a.repo!.split("/")[0]}`} target="_blank" rel="noreferrer">{a.editor}</a></li>
            ))}
          </ul>
        </div>
      </Lateral>
    ),
    actualizaciones: novedad ? (
      <Lateral titulo={`Qué hay de nuevo en ${novedad.nombre.replace(/Craft$/, "")} ${novedad.ultima!.version}`}>
        <p className="text-sm text-tenue">Publicada el {new Date(novedad.ultima!.fecha).toLocaleDateString("es", { dateStyle: "medium" })}</p>
        {novedad.ultima!.notas ? <div className="max-h-72 overflow-y-auto whitespace-pre-line text-sm">{novedad.ultima!.notas.slice(0, 2000)}</div> : <p className="text-sm text-tenue">Es la app que se actualizó más hace poco.</p>}
        <a className={`${BOTON} w-full`} href={novedad.ultima!.url} target="_blank" rel="noreferrer">Todas las novedades</a>
      </Lateral>
    ) : <Lateral titulo="Qué hay de nuevo"><p className="text-sm text-tenue">Sin novedades por ahora.</p></Lateral>,
    apariencia: (
      <Lateral titulo="Así se verá">
        <p className="text-sm text-sky-300">{ajustes.densidad === "comoda" ? "Cómoda" : "Compacta"} · Tarjetas {ajustes.tarjetas} · Íconos {ajustes.iconos === "chico" ? "pequeños" : ajustes.iconos === "mediano" ? "medianos" : "grandes"}</p>
        <div className={`rounded-[10px] border border-borde ${ajustes.densidad === "comoda" ? "space-y-3 p-4" : "space-y-2 p-3"}`}>
          <div className="flex items-center gap-3">
            <span className="grid shrink-0 place-items-center rounded-md border border-sky-800 bg-sky-950 font-semibold text-sky-200" style={{ width: TAM_ICONO[ajustes.iconos], height: TAM_ICONO[ajustes.iconos] }}>P</span>
            <div><p className="font-semibold">Photo</p><p className="text-xs text-tenue">Editar fotos</p></div>
          </div>
          <div className="flex gap-2"><span className={BOTON}>Abrir</span><span className={`${BOTON} border-transparent bg-[#0a84ff] text-white`}>Actualizar</span></div>
        </div>
      </Lateral>
    ),
    almacenamiento: (
      <Lateral titulo="Disco">
        {almac?.disco ? (
          <>
            <Dato k="Libre" v={formatoBytes(almac.disco.libre)} />
            <div className="h-2 overflow-hidden rounded-full bg-panel" role="img" aria-label={`Usado ${Math.round((1 - almac.disco.libre / almac.disco.total) * 100)} %`}>
              <div className="h-full bg-sky-500" style={{ width: `${Math.round((1 - almac.disco.libre / almac.disco.total) * 100)}%` }} />
            </div>
            <p className="text-sm text-tenue">{formatoBytes(almac.disco.total - almac.disco.libre)} usados de {formatoBytes(almac.disco.total)}</p>
          </>
        ) : <p className="text-sm text-tenue">{almac ? "No se pudo leer el disco." : "Calculando…"}</p>}
      </Lateral>
    ),
    fuentes: (
      <Lateral titulo="Letras instaladas">
        <Dato k="Instaladas por ti" v={letras ? `${letras.instaladas.length} familias` : "…"} />
        <Dato k="Favoritas" v={letras ? letras.favoritas.length : "…"} />
        <p className="border-t border-borde pt-3 text-sm text-tenue">Las letras instaladas sirven en tus videos, en las webs y en «Tu estilo», también sin internet.</p>
        <div className="flex flex-wrap gap-1.5 text-xs text-tenue">{CATEGORIAS.map((c) => <span key={c.valor} className="rounded-full border border-borde px-2 py-0.5">{c.texto}</span>)}</div>
      </Lateral>
    ),
    avanzado: (
      <Lateral titulo="Diagnóstico">
        <Dato k="Apps en el catálogo" v={apps.length} />
        <Dato k="Instaladas" v={instaladas.length} />
        <Dato k="Catálogo revisado" v={comprobado ? new Date(comprobado).toLocaleString("es", { dateStyle: "short", timeStyle: "short" }) : "—"} />
        <button type="button" className={`${BOTON} w-full`} onClick={() => void hacer(async () => {
          const texto = JSON.stringify({ apps: apps.map((a) => ({ app: a.app, instalada: a.instalada, ultima: a.ultima?.version ?? null })), ajustes, comprobado, navegador: navigator.userAgent }, null, 2);
          await navigator.clipboard.writeText(texto);
          return "Copiado: pégalo en «Cuéntanos» si algo no anda.";
        })}>Copiar diagnóstico</button>
      </Lateral>
    ),
  };

  return (
    <div className="space-y-4">
      {volver && <button type="button" onClick={volver} className="inline-flex h-9 items-center gap-2 rounded-[10px] px-2 text-sm text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white" aria-label="Volver">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
        Volver
      </button>}
      <h2 ref={titulo} tabIndex={-1} className="sr-only">Secciones de la configuración</h2>
      <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,46rem)_minmax(16rem,20rem)]">
        <nav aria-label="Secciones de la configuración" id={idSecciones}>
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
            {todas.map((s) => (
              <li key={s.valor} className="shrink-0">
                <button type="button" aria-current={seccion === s.valor ? "page" : undefined} onClick={() => { setSeccion(s.valor); setMsg(null); }}
                  className={`h-9 w-full whitespace-nowrap rounded-lg px-3 text-left text-sm transition-colors ${seccion === s.valor ? "bg-white/10 font-medium text-white" : "text-[#d1d1d6] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.06]"}`}>
                  {s.texto}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
          {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
          {extras.find((e) => e.valor === seccion)?.centro ?? centro[seccion as Seccion]}
        </div>
        <div className="min-w-0 lg:col-start-2 xl:col-start-auto">{extras.find((e) => e.valor === seccion)?.lateral ?? lateral[seccion as Seccion]}</div>
      </div>
    </div>
  );
}

/** La campana de Media: versiones nuevas, instalaciones en curso, errores y lo que acabas de hacer. */
export function Campana({ avisos, vistos, marcarVistos }: { avisos: AvisoMedia[]; vistos: ReadonlySet<string>; marcarVistos: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();
  const nuevos = avisos.filter((a) => !vistos.has(a.id)).length;
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierta(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierta(false); };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierta]);
  const color = { nueva: "bg-sky-400", curso: "bg-amber-300", error: "bg-red-400", ok: "bg-emerald-400" };
  return (
    <div ref={caja} className="relative">
      <button type="button" aria-expanded={abierta} aria-controls={id} aria-label={nuevos ? `Avisos: ${nuevos} sin ver` : "Avisos"} title="Avisos"
        onClick={() => { setAbierta(!abierta); if (!abierta) marcarVistos(); }}
        className="relative grid size-10 shrink-0 place-items-center rounded-[10px] border border-borde text-tenue transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:text-white">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {nuevos > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-sky-400 ring-2 ring-fondo" aria-hidden="true" />}
      </button>
      {abierta && (
        <div id={id} role="dialog" aria-label="Avisos" className="absolute right-0 top-12 z-30 w-[min(22rem,calc(100vw-2rem))] origin-top-right rounded-[10px] border border-borde bg-panel shadow-xl">
          <p className="border-b border-borde px-4 py-3 text-sm font-semibold">Avisos</p>
          {avisos.length === 0 ? <p className="px-4 py-6 text-center text-sm text-tenue">Todo al día.</p> : (
            <ul className="max-h-96 overflow-y-auto">
              {avisos.map((a) => (
                <li key={a.id} className="flex items-start gap-3 border-b border-borde px-4 py-3 text-sm last:border-b-0">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${color[a.tipo]}`} aria-hidden="true" />
                  <p className="min-w-0 flex-1">{a.texto}</p>
                  {a.accion && <button type="button" className="shrink-0 text-sm font-medium text-sky-300 underline" onClick={() => { a.accion!.hacer(); setAbierta(false); }}>{a.accion.texto}</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
