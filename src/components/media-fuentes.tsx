"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cssFuentesPantalla } from "@/lib/fuentes-css";
import { ruta } from "@/lib/web";
import { Aviso, Cargando, pedir, useSondeo } from "./comun";

/** [familia, categoría, estilos, variable (1/0), puesto en lo más usado, puesto en alza, fecha] (ver /api/fuentes). */
type Fila = [string, Categoria, number, 0 | 1, number, number, string];
type Categoria = "sans" | "serif" | "display" | "mano" | "mono";
export interface DatosFuentes {
  catalogo: Fila[];
  comprobado: string | null;
  instaladas: { familia: string; estilos: number }[];
  enGeeper: string[];
  favoritas: string[];
}

export const CATEGORIAS: { valor: Categoria; texto: string; respaldo: string }[] = [
  { valor: "sans", texto: "Sin remates", respaldo: "sans-serif" },
  { valor: "serif", texto: "Con remates", respaldo: "serif" },
  { valor: "display", texto: "Llamativas", respaldo: "sans-serif" },
  { valor: "mano", texto: "Escritas a mano", respaldo: "cursive" },
  { valor: "mono", texto: "De ancho fijo", respaldo: "monospace" },
];
const DE_CATEGORIA = Object.fromEntries(CATEGORIAS.map((c) => [c.valor, c])) as Record<Categoria, (typeof CATEGORIAS)[number]>;

export type OrdenFuentes = "popular" | "tendencia" | "nuevas" | "nombre";
export const ORDENES_FUENTES: { valor: OrdenFuentes; texto: string }[] = [
  { valor: "popular", texto: "Las más usadas" },
  { valor: "tendencia", texto: "En alza" },
  { valor: "nuevas", texto: "Las más nuevas" },
  { valor: "nombre", texto: "Nombre (A–Z)" },
];
export const TEXTO_PRUEBA = "Haz tuyo cada píxel";
const POR_TANDA = 60;

export interface AjustesFuentes {
  sub: "todas" | "instaladas" | "favoritas";
  categoria: Categoria | "todas";
  orden: OrdenFuentes;
  soloVariables: boolean;
  variosEstilos: boolean;
  texto: string;
  tamano: number;
}

const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Las filas que se ven con esos ajustes (función pura). */
export function filtrarFuentes(d: DatosFuentes, a: Pick<AjustesFuentes, "sub" | "categoria" | "orden" | "soloVariables" | "variosEstilos">, buscar: string): Fila[] {
  const instaladas = new Set([...d.instaladas.map((f) => f.familia), ...d.enGeeper].map((f) => f.toLowerCase()));
  const favoritas = new Set(d.favoritas.map((f) => f.toLowerCase()));
  const q = sinAcentos(buscar.trim());
  const filas = d.catalogo.filter((f) =>
    (a.sub !== "instaladas" || instaladas.has(f[0].toLowerCase())) &&
    (a.sub !== "favoritas" || favoritas.has(f[0].toLowerCase())) &&
    (a.categoria === "todas" || f[1] === a.categoria) &&
    (!a.soloVariables || f[3] === 1) &&
    (!a.variosEstilos || f[2] > 1) &&
    (!q || sinAcentos(`${f[0]} ${DE_CATEGORIA[f[1]].texto}`).includes(q)));
  const criterio: Record<OrdenFuentes, (x: Fila, y: Fila) => number> = {
    popular: (x, y) => x[4] - y[4],
    tendencia: (x, y) => x[5] - y[5],
    nuevas: (x, y) => y[6].localeCompare(x[6]),
    nombre: (x, y) => x[0].localeCompare(y[0], "en"),
  };
  return filas.sort((x, y) => criterio[a.orden](x, y) || x[0].localeCompare(y[0], "en"));
}

/**
 * Pide a Google sólo las letras que se ven y sólo con los caracteres del texto de prueba (`text=`): cada
 * pedido pesa unos pocos KB y la vista previa sale con sus tildes. Las instaladas y las que trae Geeper se
 * dibujan con su copia local (sin internet).
 */
function useVistaPrevia(familias: string[], texto: string, locales: ReadonlySet<string>) {
  const [textoListo, setTextoListo] = useState(texto);
  useEffect(() => {
    const t = setTimeout(() => setTextoListo(texto), 400);
    return () => clearTimeout(t);
  }, [texto]);
  const clave = familias.filter((f) => !locales.has(f.toLowerCase())).join("|");
  useEffect(() => {
    if (!clave) return;
    const letras = [...new Set(`${textoListo}AaBbCc`)].join("");
    const pendientes = clave.split("|").filter((f) => !document.getElementById(`vp-${f}-${letras}`));
    for (let i = 0; i < pendientes.length; i += 20) {
      const tanda = pendientes.slice(i, i + 20);
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.dataset.vistaPrevia = "1";
      link.href = `https://fonts.googleapis.com/css2?${tanda.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}`).join("&")}&text=${encodeURIComponent(letras)}&display=swap`;
      document.head.appendChild(link);
      for (const f of tanda) {
        const marca = document.createElement("meta");
        marca.id = `vp-${f}-${letras}`;
        document.head.appendChild(marca);
      }
    }
  }, [clave, textoListo]);
}

/** Las que trae Geeper, desde /fuentes. */
function useLetrasDeGeeper(familias: string[]) {
  const clave = familias.join("|");
  useEffect(() => {
    if (!clave || document.getElementById("letras-geeper")) return;
    const estilo = document.createElement("style");
    estilo.id = "letras-geeper";
    estilo.textContent = cssFuentesPantalla(clave.split("|")).css;
    document.head.appendChild(estilo);
  }, [clave]);
}

/** Vuelve a cargar los @font-face de las instaladas después de instalar una (el enlace del layout es de antes). */
function recargarCssInstaladas() {
  const viejo = document.getElementById("letras-instaladas");
  const link = document.createElement("link");
  link.id = "letras-instaladas";
  link.rel = "stylesheet";
  link.href = ruta(`/api/fuentes/css?v=${Date.now()}`);
  document.head.appendChild(link);
  viejo?.remove();
}

const BOTON = "inline-flex h-9 shrink-0 items-center justify-center rounded-[3px] border px-3 text-sm font-medium transition-colors duration-150 disabled:opacity-50";

/** Media → Fuentes: el catálogo de Google Fonts, como en el ArtCraft Launcher. */
export function PestanaFuentes({ buscar, ajustes, cambiar, vista, previas = true, avisar }: {
  buscar: string;
  ajustes: AjustesFuentes;
  cambiar: (a: Partial<AjustesFuentes>) => void;
  vista: "cuadricula" | "lista";
  /** Pedir a Google la vista previa de las que no están instaladas. */
  previas?: boolean;
  /** Avisa a la campana (por ejemplo, «Instalaste Abel»). */
  avisar?: (texto: string, tipo: "ok" | "error") => void;
}) {
  const { datos, error, recargar } = useSondeo<DatosFuentes>("/api/fuentes", Infinity, undefined, { recordar: true });
  const [hasta, setHasta] = useState(POR_TANDA);
  const [ocupadas, setOcupadas] = useState<ReadonlySet<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const fin = useRef<HTMLDivElement>(null);
  const idTexto = useId();
  const idTamano = useId();

  const filas = useMemo(() => (datos ? filtrarFuentes(datos, ajustes, buscar) : []), [datos, ajustes, buscar]);
  const visibles = filas.slice(0, hasta);
  const enGeeper = useMemo(() => new Set((datos?.enGeeper ?? []).map((f) => f.toLowerCase())), [datos]);
  const instaladas = useMemo(() => new Set((datos?.instaladas ?? []).map((f) => f.familia.toLowerCase())), [datos]);
  const favoritas = useMemo(() => new Set((datos?.favoritas ?? []).map((f) => f.toLowerCase())), [datos]);
  const locales = useMemo(() => new Set([...enGeeper, ...instaladas]), [enGeeper, instaladas]);
  useLetrasDeGeeper(datos?.enGeeper ?? []);
  useVistaPrevia(previas ? visibles.map((f) => f[0]) : [], ajustes.texto || TEXTO_PRUEBA, locales);

  // Al cambiar el filtro se vuelve a la primera tanda.
  const claveFiltro = `${ajustes.sub}|${ajustes.categoria}|${ajustes.orden}|${ajustes.soloVariables}|${ajustes.variosEstilos}|${buscar}`;
  const [filtroAntes, setFiltroAntes] = useState(claveFiltro);
  if (filtroAntes !== claveFiltro) {
    setFiltroAntes(claveFiltro);
    setHasta(POR_TANDA);
  }

  useEffect(() => {
    const el = fin.current;
    if (!el) return;
    const o = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) setHasta((h) => h + POR_TANDA);
    }, { rootMargin: "800px" });
    o.observe(el);
    return () => o.disconnect();
  }, [datos]);

  async function accion(familia: string, que: "instalar" | "quitar" | "favorita" | "no-favorita") {
    setMsg(null);
    if (que === "instalar" || que === "quitar") setOcupadas((s) => new Set(s).add(familia));
    try {
      await pedir("/api/fuentes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: que, familia }) });
      if (que === "instalar") {
        recargarCssInstaladas();
        avisar?.(`Instalaste la letra ${familia}: ya la puedes usar en tus videos y en «Tu estilo».`, "ok");
      }
    } catch (e) {
      const texto = e instanceof Error ? e.message : String(e);
      setMsg(texto);
      if (que === "instalar") avisar?.(`No se pudo instalar ${familia}: ${texto}`, "error");
    }
    await recargar();
    setOcupadas((s) => {
      const n = new Set(s);
      n.delete(familia);
      return n;
    });
  }

  const totalInstaladas = datos ? new Set([...datos.instaladas.map((f) => f.familia.toLowerCase()), ...enGeeper]).size : 0;
  const SUBS: { valor: AjustesFuentes["sub"]; texto: string; n?: number }[] = [
    { valor: "todas", texto: "Todas las fuentes" },
    { valor: "instaladas", texto: "Instaladas", n: totalInstaladas },
    { valor: "favoritas", texto: "Favoritas", n: datos?.favoritas.length },
  ];
  const tamano = Math.min(96, Math.max(12, ajustes.tamano || 36));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Qué letras ver" className="flex min-w-0 flex-wrap">
          {SUBS.map((s) => (
            <button key={s.valor} type="button" role="tab" aria-selected={ajustes.sub === s.valor} onClick={() => cambiar({ sub: s.valor })}
              className={`-ml-px flex h-10 items-center gap-2 border border-borde px-3 text-sm first:ml-0 first:rounded-l-[3px] last:rounded-r-[3px] ${ajustes.sub === s.valor ? "border-b-2 border-b-sky-400 bg-panel font-semibold text-white" : "text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"}`}>
              {s.texto}{s.n !== undefined && <span className="font-mono text-[11px] text-tenue">{s.n}</span>}
            </button>
          ))}
        </div>
        <p className="ml-auto font-mono text-[11px] text-tenue tabular-nums">{filas.length.toLocaleString("es")} {filas.length === 1 ? "fuente" : "fuentes"}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Categorías">
        {([{ valor: "todas", texto: "Todas" }, ...CATEGORIAS] as const).map((c) => (
          <button key={c.valor} type="button" aria-pressed={ajustes.categoria === c.valor} onClick={() => cambiar({ categoria: c.valor })}
            className={`h-9 rounded-full border px-3 text-sm transition-colors ${ajustes.categoria === c.valor ? "border-white bg-white text-black" : "border-borde text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"}`}>
            {c.texto}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[3px] border border-borde bg-panel px-3 py-2">
        <label htmlFor={idTexto} className="font-mono text-[11px] uppercase tracking-[.14em] text-tenue">Vista previa</label>
        <input id={idTexto} value={ajustes.texto} maxLength={80} onChange={(e) => cambiar({ texto: e.target.value })} placeholder={TEXTO_PRUEBA}
          className="h-9 min-w-0 flex-1 basis-48 bg-transparent text-base outline-none sm:text-sm" />
        <label htmlFor={idTamano} className="font-mono text-[11px] uppercase tracking-[.14em] text-tenue">Tamaño</label>
        <input id={idTamano} type="range" min={12} max={96} step={2} value={tamano} onChange={(e) => cambiar({ tamano: Number(e.target.value) })} className="w-32 accent-sky-400" />
        <span className="w-12 text-right font-mono text-xs tabular-nums text-tenue">{tamano} pt</span>
      </div>

      {error && <Aviso tipo="error">No se pudo leer el catálogo de letras: {error}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {!datos && !error && <Cargando>Cargando las letras…</Cargando>}
      {datos && datos.catalogo.length === 0 && (
        <Aviso tipo="alerta">No se pudo bajar el catálogo de Google Fonts. Revisa la conexión a internet y pulsa «Buscar actualizaciones».</Aviso>
      )}
      {datos && datos.catalogo.length > 0 && filas.length === 0 && (
        <p className="py-10 text-center text-sm text-tenue">
          {ajustes.sub === "favoritas" && !buscar ? "Todavía no marcaste favoritas: pulsa la estrella de una letra." : "Ninguna letra coincide con lo que elegiste."}
        </p>
      )}

      <ul className={vista === "cuadricula"
        ? "rejilla-tarjetas gap-4"
        : "grid border-l border-t border-borde [&>li]:border-b [&>li]:border-r [&>li]:border-borde"}>
        {visibles.map((f) => {
          const [familia, cat, estilos, variable] = f;
          const k = familia.toLowerCase();
          const deGeeper = enGeeper.has(k);
          const instalada = deGeeper || instaladas.has(k);
          const ocupada = ocupadas.has(familia);
          const favorita = favoritas.has(k);
          const meta = [DE_CATEGORIA[cat].texto, estilos === 1 ? "1 estilo" : `${estilos} estilos`, variable ? "Variable" : null, deGeeper ? "Viene con Geeper" : "Google Fonts"].filter(Boolean).join(" · ");
          const muestra = (
            <p className="line-clamp-2 min-w-0 break-words leading-tight" style={{ fontFamily: `"${familia}", ${DE_CATEGORIA[cat].respaldo}`, fontSize: `${tamano}px` }}>
              {ajustes.texto || TEXTO_PRUEBA}
            </p>
          );
          const estrella = (
            <button type="button" aria-pressed={favorita} aria-label={favorita ? `Quitar ${familia} de favoritas` : `Marcar ${familia} como favorita`}
              onClick={() => void accion(familia, favorita ? "no-favorita" : "favorita")}
              className={`grid size-9 shrink-0 place-items-center rounded-[3px] border border-borde transition-colors ${favorita ? "text-amber-300" : "text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"}`}>
              <svg viewBox="0 0 24 24" className="size-4" fill={favorita ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
              </svg>
            </button>
          );
          const boton = deGeeper ? (
            <span className="text-xs text-emerald-300">Lista</span>
          ) : instalada ? (
            <button type="button" disabled={ocupada} onClick={() => void accion(familia, "quitar")} className={`${BOTON} border-borde text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white`}>
              {ocupada ? "Quitando…" : "Quitar"}
            </button>
          ) : (
            <button type="button" disabled={ocupada} onClick={() => void accion(familia, "instalar")} className={`${BOTON} border-white bg-white text-black [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/85`}>
              {ocupada ? "Instalando…" : "Instalar"}
            </button>
          );
          return vista === "cuadricula" ? (
            <li key={familia} className="flex min-w-0 flex-col rounded-[3px] border border-borde bg-fondo p-4">
              <div className="flex min-h-[5.5rem] items-start gap-3 border-b border-borde pb-3">
                <div className="min-w-0 flex-1">{muestra}</div>
                {estrella}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{familia}</p>
                  <p className="truncate text-xs text-tenue">{meta}</p>
                </div>
                {boton}
              </div>
            </li>
          ) : (
            <li key={familia} className="flex min-w-0 flex-wrap items-center gap-3 bg-fondo px-4 py-3 sm:flex-nowrap">
              <div className="w-full min-w-0 sm:w-48 sm:shrink-0">
                <p className="truncate text-sm font-medium">{familia}</p>
                <p className="truncate text-xs text-tenue">{meta}</p>
              </div>
              <div className="min-w-0 flex-1">{muestra}</div>
              {estrella}
              {boton}
            </li>
          );
        })}
      </ul>
      <div ref={fin} aria-hidden="true" />
      {visibles.length < filas.length && (
        <div className="flex justify-center">
          <button type="button" className={`${BOTON} border-borde`} onClick={() => setHasta((h) => h + POR_TANDA)}>Ver más letras</button>
        </div>
      )}
    </div>
  );
}
