"use client";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useState } from "react";
import { cssFuentesPantalla } from "@/lib/fuentes-css";
import { ruta } from "@/lib/web";
import { Aviso, Cargando, pedir, useSondeo } from "./comun";
import { usePaginado } from "./ventanas";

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

/** El nombre de cada categoría es «media.fuentes.categorias.<valor>». */
export const CATEGORIAS: { valor: Categoria; respaldo: string }[] = [
  { valor: "sans", respaldo: "sans-serif" },
  { valor: "serif", respaldo: "serif" },
  { valor: "display", respaldo: "sans-serif" },
  { valor: "mano", respaldo: "cursive" },
  { valor: "mono", respaldo: "monospace" },
];
const DE_CATEGORIA = Object.fromEntries(CATEGORIAS.map((c) => [c.valor, c])) as Record<Categoria, (typeof CATEGORIAS)[number]>;

export type OrdenFuentes = "popular" | "tendencia" | "nuevas" | "nombre";
/** El nombre de cada orden es «media.fuentes.ordenes.<valor>». */
export const ORDENES_FUENTES: OrdenFuentes[] = ["popular", "tendencia", "nuevas", "nombre"];
/** El texto de prueba que se guarda por defecto (el de la vista previa se traduce con «media.fuentes.textoPrueba»). */
export const TEXTO_PRUEBA = "Haz tuyo cada píxel";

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

/** Las filas que se ven con esos ajustes (función pura). `nombreCategoria` deja buscar también por el nombre de la categoría. */
export function filtrarFuentes(d: DatosFuentes, a: Pick<AjustesFuentes, "sub" | "categoria" | "orden" | "soloVariables" | "variosEstilos">, buscar: string, nombreCategoria: (c: Categoria) => string = () => ""): Fila[] {
  const instaladas = new Set([...d.instaladas.map((f) => f.familia), ...d.enGeeper].map((f) => f.toLowerCase()));
  const favoritas = new Set(d.favoritas.map((f) => f.toLowerCase()));
  const q = sinAcentos(buscar.trim());
  const filas = d.catalogo.filter((f) =>
    (a.sub !== "instaladas" || instaladas.has(f[0].toLowerCase())) &&
    (a.sub !== "favoritas" || favoritas.has(f[0].toLowerCase())) &&
    (a.categoria === "todas" || f[1] === a.categoria) &&
    (!a.soloVariables || f[3] === 1) &&
    (!a.variosEstilos || f[2] > 1) &&
    (!q || sinAcentos(`${f[0]} ${nombreCategoria(f[1])}`).includes(q)));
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

const BOTON = "inline-flex h-9 shrink-0 items-center justify-center rounded-[10px] border px-3 text-sm font-medium transition-colors duration-150 disabled:opacity-50";

/** Media → Fuentes: el catálogo de Google Fonts, como en el ArtCraft Launcher. */
export function PestanaFuentes({ buscar, ajustes, cambiar, vista, porVentana, pie, previas = true, avisar }: {
  buscar: string;
  ajustes: AjustesFuentes;
  cambiar: (a: Partial<AjustesFuentes>) => void;
  vista: "cuadricula" | "lista";
  porVentana: number;
  /** Los botones de página, con cuántas ver por ventana al lado. */
  pie: (paginas: React.ReactNode) => React.ReactNode;
  /** Pedir a Google la vista previa de las que no están instaladas. */
  previas?: boolean;
  /** Avisa a la campana (por ejemplo, «Instalaste Abel»). */
  avisar?: (texto: string, tipo: "ok" | "error") => void;
}) {
  const t = useTranslations("media.fuentes");
  // El texto de prueba que viene de fábrica se ve en el idioma de la interfaz; el que escribió la persona, tal cual.
  const textoVisible = !ajustes.texto || ajustes.texto === TEXTO_PRUEBA ? t("textoPrueba") : ajustes.texto;
  const { datos, error, recargar } = useSondeo<DatosFuentes>("/api/fuentes", Infinity, undefined, { recordar: true });
  const [ocupadas, setOcupadas] = useState<ReadonlySet<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const idTexto = useId();
  const idTamano = useId();

  const filas = useMemo(() => (datos ? filtrarFuentes(datos, ajustes, buscar, (c) => t(`categorias.${c}`)) : []), [datos, ajustes, buscar, t]);
  const claveFiltro = `${ajustes.sub}|${ajustes.categoria}|${ajustes.orden}|${ajustes.soloVariables}|${ajustes.variosEstilos}|${buscar}|${porVentana}`;
  const { pagina: visibles, botones } = usePaginado(filas, porVentana, claveFiltro);
  const enGeeper = useMemo(() => new Set((datos?.enGeeper ?? []).map((f) => f.toLowerCase())), [datos]);
  const instaladas = useMemo(() => new Set((datos?.instaladas ?? []).map((f) => f.familia.toLowerCase())), [datos]);
  const favoritas = useMemo(() => new Set((datos?.favoritas ?? []).map((f) => f.toLowerCase())), [datos]);
  const locales = useMemo(() => new Set([...enGeeper, ...instaladas]), [enGeeper, instaladas]);
  useLetrasDeGeeper(datos?.enGeeper ?? []);
  useVistaPrevia(previas ? visibles.map((f) => f[0]) : [], textoVisible, locales);

  async function accion(familia: string, que: "instalar" | "quitar" | "favorita" | "no-favorita") {
    setMsg(null);
    if (que === "instalar" || que === "quitar") setOcupadas((s) => new Set(s).add(familia));
    try {
      await pedir("/api/fuentes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: que, familia }) });
      if (que === "instalar") {
        recargarCssInstaladas();
        avisar?.(t("instalaste", { familia }), "ok");
      }
    } catch (e) {
      const texto = e instanceof Error ? e.message : String(e);
      setMsg(texto);
      if (que === "instalar") avisar?.(t("noSePudoInstalar", { familia, error: texto }), "error");
    }
    await recargar();
    setOcupadas((s) => {
      const n = new Set(s);
      n.delete(familia);
      return n;
    });
  }

  const totalInstaladas = locales.size;
  const SUBS: { valor: AjustesFuentes["sub"]; texto: string; n?: number }[] = [
    { valor: "todas", texto: t("subs.todas") },
    { valor: "instaladas", texto: t("subs.instaladas"), n: totalInstaladas },
    { valor: "favoritas", texto: t("subs.favoritas"), n: datos?.favoritas.length },
  ];
  const tamano = Math.min(96, Math.max(12, ajustes.tamano || 36));

  function categoriasFuentes() {
    return (
      <>
      <select aria-label={t("categoriasEtiqueta")} value={ajustes.categoria} onChange={(e) => cambiar({ categoria: e.target.value as AjustesFuentes["categoria"] })}
        className="h-10 w-full rounded-[10px] border border-borde bg-panel px-2 text-base sm:hidden">
        {(["todas", ...CATEGORIAS.map((c) => c.valor)] as const).map((c) => <option key={c} value={c}>{c === "todas" ? t("todas") : t(`categorias.${c}`)}</option>)}
      </select>
      <div className="flex flex-wrap items-center gap-2 max-sm:hidden" role="group" aria-label={t("categoriasEtiqueta")}>
        {(["todas", ...CATEGORIAS.map((c) => c.valor)] as const).map((c) => (
          <button key={c} type="button" aria-pressed={ajustes.categoria === c} onClick={() => cambiar({ categoria: c })}
            className={`h-9 rounded-full border px-3 text-sm transition-colors ${ajustes.categoria === c ? "border-transparent bg-[#0a84ff] text-white" : "border-transparent bg-white/[.06] text-texto-2 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"}`}>
            {c === "todas" ? t("todas") : t(`categorias.${c}`)}
          </button>
        ))}
      </div>
      </>
    );
  }

  function sinResultados() {
    return (
      datos && datos.catalogo.length > 0 && filas.length === 0 && (
        <p className="py-10 text-center text-sm text-tenue">
          {ajustes.sub === "favoritas" && !buscar ? t("sinFavoritas") : t("ningunaCoincide")}
        </p>
      )
    );
  }

  function listaFuentes() {
    return (
      <ul className={vista === "cuadricula"
        ? "rejilla-tarjetas gap-3 max-sm:gap-2"
        : "grid border-l border-t border-borde [&>li]:border-b [&>li]:border-r [&>li]:border-borde"}>
        {visibles.map((f) => {
          const [familia, cat, estilos, variable] = f;
          const k = familia.toLowerCase();
          const deGeeper = enGeeper.has(k);
          const instalada = deGeeper || instaladas.has(k);
          const ocupada = ocupadas.has(familia);
          const favorita = favoritas.has(k);
          const meta = [t(`categorias.${cat}`), t("estilos", { n: estilos }), variable ? t("variable") : null, deGeeper ? t("vieneConGeeper") : t("googleFonts")].filter(Boolean).join(" · ");
          const muestra = (
            <p className="line-clamp-2 min-w-0 break-words leading-tight" style={{ fontFamily: `"${familia}", ${DE_CATEGORIA[cat].respaldo}`, fontSize: `${tamano}px` }}>
              {textoVisible}
            </p>
          );
          const estrella = (
            <button type="button" aria-pressed={favorita} aria-label={favorita ? t("quitarFavorita", { familia }) : t("marcarFavorita", { familia })}
              onClick={() => void accion(familia, favorita ? "no-favorita" : "favorita")}
              className={`grid size-9 shrink-0 place-items-center rounded-[10px] border border-borde transition-colors ${favorita ? "text-amber-300" : "text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"}`}>
              <svg viewBox="0 0 24 24" className="size-4" fill={favorita ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
              </svg>
            </button>
          );
          const boton = deGeeper ? (
            <span className="text-xs text-emerald-300">{t("lista")}</span>
          ) : instalada ? (
            <button type="button" disabled={ocupada} onClick={() => void accion(familia, "quitar")} className={`${BOTON} border-borde text-tenue [@media(hover:hover)_and_(pointer:fine)]:hover:text-white`}>
              {ocupada ? t("quitando") : t("quitar")}
            </button>
          ) : (
            <button type="button" disabled={ocupada} onClick={() => void accion(familia, "instalar")} className={`${BOTON} border-transparent bg-[#0a84ff] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/85`}>
              {ocupada ? t("instalando") : t("instalar")}
            </button>
          );
          return vista === "cuadricula" ? (
            <li key={familia} className="flex min-w-0 flex-col rounded-[10px] border border-borde bg-fondo p-3 max-sm:py-2">
              <div className="flex min-h-[5.5rem] items-start gap-3 border-b border-borde pb-3 lg:min-h-[5rem] lg:pb-2 max-sm:min-h-0 max-sm:border-0 max-sm:pb-0 max-sm:[&_p]:line-clamp-1">
                <div className="min-w-0 flex-1">{muestra}</div>
                {estrella}
              </div>
              <div className="mt-3 flex items-center gap-3 max-sm:mt-1">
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
    );
  }

  return (
    <div className="space-y-2">
      <div className="space-y-2 lg:flex lg:items-center lg:justify-between lg:gap-3 lg:space-y-0">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label={t("queLetrasVer")} className="segmentado min-w-0">
          {SUBS.map((s) => (
            <button key={s.valor} type="button" role="tab" aria-selected={ajustes.sub === s.valor} onClick={() => cambiar({ sub: s.valor })}
              className="segmento">
              {s.texto}{s.n !== undefined && <span className="text-xs text-tenue tabular-nums">{s.n}</span>}
            </button>
          ))}
        </div>
        <p className="ml-auto text-xs text-tenue tabular-nums max-sm:hidden">{t("cuantas", { n: filas.length })}</p>
      </div>

      {categoriasFuentes()}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-borde bg-panel px-3 py-1">
        <label htmlFor={idTexto} className="text-xs font-medium text-tenue max-sm:sr-only">{t("vistaPrevia")}</label>
        <input id={idTexto} value={textoVisible} maxLength={80} onChange={(e) => cambiar({ texto: e.target.value })} placeholder={t("textoPrueba")}
          className="h-9 min-w-0 flex-1 basis-32 bg-transparent sm:basis-48 text-base outline-none sm:text-sm" />
        <label htmlFor={idTamano} className="text-xs font-medium text-tenue max-sm:sr-only">{t("tamano")}</label>
        <input id={idTamano} type="range" min={12} max={96} step={2} value={tamano} onChange={(e) => cambiar({ tamano: Number(e.target.value) })} className="w-32 accent-sky-400 max-sm:w-24" />
        <span className="w-12 text-right text-xs tabular-nums text-tenue max-sm:hidden">{t("puntos", { n: tamano })}</span>
      </div>

      {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {!datos && !error && <Cargando>{t("cargando")}</Cargando>}
      {datos && datos.catalogo.length === 0 && (
        <Aviso tipo="alerta">{t("sinCatalogo")}</Aviso>
      )}
      {sinResultados()}

      {listaFuentes()}
      {filas.length > 0 && pie(botones)}
    </div>
  );
}
