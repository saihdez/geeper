"use client";
import { ANIMOS, LICENCIA_LIBRE, PREFIJO_LIBRE, SIN_MUSICA } from "@/lib/animos-musica";
import { cierreCon } from "@/lib/presets";
import { cssFuentesPantalla } from "@/lib/fuentes-css";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type es from "@/i18n/mensajes-es";
import { aHex, ajustarHasta, aTexto, contrastePeor, hacerLegible, leerColor, legibilidad, opacidadHasta, textoSobre, type Roles } from "@/lib/colores-marca";
import { aplicarEstilo, ESTILOS_PLANTILLA, FUENTES_ESTILOS, type EstiloPlantilla } from "@/lib/estilos-plantilla";
import { esVector } from "@/lib/formatos-vector";
import type { LecturaWeb, MarcaWeb } from "@/lib/marca-web";
import type { DatosPlantilla } from "@/lib/plantillas";
import { Campo } from "./anuncios/ui";
import { Aviso, archivo, numero, pedir, postJson } from "./comun";
import { useModoAvanzado } from "./use-modo";
import { Muestras, PaletaDeImagen, SubirImagen, subirParaPaleta, type Paleta } from "./paleta-imagen";

/** Los ids de los estilos de partida y de los ánimos de música, que son las claves de sus textos. */
export type IdEstilo = keyof (typeof es)["editor"]["editorPlantilla"]["estilos"];
type IdAnimo = keyof (typeof es)["editor"]["editorPlantilla"]["animos"];

export interface FilaPlantilla { slug: string; nombre: string; datos: DatosPlantilla; usos: number; logoRuta: string | null; /** El negocio del que es; null si es un estilo aparte. */ negocio?: string | null }

type RolColor = keyof DatosPlantilla["colores"];

/** El nombre y la ayuda de cada rol están en los mensajes («roles.<id>»). */
const ROLES: { id: RolColor; transparencia?: boolean }[] = [
  { id: "acento1" }, { id: "acento2" }, { id: "activa" }, { id: "tinta" },
  { id: "fondoPastilla", transparencia: true },
  { id: "fondoCierre", transparencia: true },
];

/** Tipografías de Google Fonts: Hyperframes las descarga y las fija al renderizar. */
const FUENTES = [...new Set([
  "Archivo Black", "Anton", "Bebas Neue", "Oswald", "Montserrat", "Inter", "Poppins", "Outfit", "Rubik",
  "Barlow", "DM Sans", "Work Sans", "Space Grotesk", "Nunito", "Lato", "Roboto", "Raleway",
  "Playfair Display", "Merriweather", "Vollkorn", "Hanken Grotesk", "Young Serif", "Instrument Sans", "Prata", "Manrope",
  "Hedvig Letters Serif", "Funnel Display", "Funnel Sans", "Syne", "Onest", "Saira Condensed", "Gabarito", "Schibsted Grotesk",
  ...FUENTES_ESTILOS,
])];

const PESOS = [400, 600, 700, 800, 900] as const;

/** Carga en esta página las tipografías elegidas, para que la vista previa se parezca al video. */
function useFuentes(familias: string[]) {
  const clave = [...new Set(familias.filter(Boolean))].sort().join("|");
  useEffect(() => {
    if (!clave) return;
    const id = `fuentes-${clave}`;
    if (document.getElementById(id)) return;
    // Las que trae Geeper salen de /fuentes (sin internet); sólo las demás se piden a Google (REN-10).
    const { css, deGoogle } = cssFuentesPantalla(clave.split("|"));
    if (css) {
      const estilo = document.createElement("style");
      estilo.id = id;
      estilo.textContent = css;
      document.head.appendChild(estilo);
    }
    if (deGoogle.length) {
      const link = document.createElement("link");
      link.id = css ? `${id}-google` : id;
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?${deGoogle.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@400;600;700;800;900`).join("&")}&display=swap`;
      document.head.appendChild(link);
    }
  }, [clave]);
}

function Marco({ children, etiqueta, imagen }: { children: React.ReactNode; etiqueta: string; imagen: string }) {
  return (
    <figure className="space-y-1">
      <div className="relative overflow-hidden rounded-lg border border-borde" style={{ width: 180, height: 320, background: imagen }} aria-label={etiqueta} role="img">{children}</div>
      <figcaption className="text-center text-xs text-tenue">{etiqueta}</figcaption>
    </figure>
  );
}

/** Lo que se ve en el video con estos datos: el chip de la marca, un subtítulo y la tarjeta final. */
function VistaPrevia({ d, logoUrl, fondo }: { d: DatosPlantilla; logoUrl: string | null; fondo: "claro" | "oscuro" }) {
  const tr = useTranslations("editor.editorPlantilla");
  const c = d.colores;
  const t = d.tipografia;
  const titulos = `"${t.titulos}", "${t.texto}", sans-serif`;
  const texto = `"${t.texto}", sans-serif`;
  const imagen = fondo === "claro"
    ? "linear-gradient(160deg, #f8fafc 0%, #cbd5e1 55%, #94a3b8 100%)"
    : "linear-gradient(160deg, #1e293b 0%, #0f172a 60%, #020617 100%)";
  const degradado = { backgroundImage: `linear-gradient(90deg, ${c.acento1}, ${c.acento2})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as const;
  return (
    <div className="flex flex-wrap justify-center gap-3">
      <Marco etiqueta={tr("duranteVideo")} imagen={imagen}>
        <div className="absolute inset-x-0 top-4 flex justify-center">
          <div className="flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1" style={{ background: "rgba(0,0,0,0.5)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logoUrl && <img src={logoUrl} alt="" className="h-4 w-auto" />}
            <span className="text-[11px] uppercase tracking-wider" style={{ fontFamily: titulos, ...degradado }}>{d.marca.texto || tr("tuMarca")}</span>
          </div>
        </div>
        <div className="absolute inset-x-3 flex justify-center" style={{ top: 190 }}>
          <div className="rounded-xl px-2.5 py-1.5 text-center leading-tight" style={{ background: c.fondoPastilla, fontFamily: titulos, fontSize: 15 }}>
            <span style={{ color: c.tinta }}>{tr("asiSeVen")}</span>
            <span style={{ color: c.activa }}>{tr("los")}</span>
            <br />
            <span style={{ color: c.tinta }}>{tr("subtitulosPrev")}</span>
          </div>
        </div>
      </Marco>
      <Marco etiqueta={tr("tarjetaFinal")} imagen={imagen}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-3 text-center" style={{ background: c.fondoCierre }}>
          <span className="text-xl uppercase leading-none" style={{ fontFamily: titulos, textWrap: "balance", ...degradado }}>{d.tarjetaFinal.titulo || tr("tuMarca")}</span>
          <span className="rounded-full px-3 py-1 text-[11px]" style={{ background: c.acento1, color: textoSobre(c.acento1, c.tinta), fontFamily: texto, fontWeight: t.pesoTexto }}>{d.cta || tr("suscribete")}</span>
        </div>
      </Marco>
    </div>
  );
}

const ESTILO_LEGIBILIDAD = { bien: "text-emerald-300", justo: "text-amber-300", mal: "text-red-300" } as const;

/**
 * Cuatro textos que importan, contra el peor caso (video claro u oscuro debajo). Donde se puede, un
 * botón «Arreglar» cambia lo mínimo para que se lea. Las letras del botón final se eligen solas
 * (como en el render: `textoSobre`).
 */
function Legibilidad({ d, cambiar }: { d: DatosPlantilla; cambiar: (f: (x: DatosPlantilla) => void) => void }) {
  const tr = useTranslations("editor.editorPlantilla");
  const c = d.colores;
  const letrasBoton = textoSobre(c.acento1, c.tinta);
  const pares: { que: string; k: number | null; nota?: string; arreglo?: { texto: string; aplicar: () => void } | null; consejo?: string }[] = [
    (() => {
      const f = opacidadHasta(c.fondoPastilla, [c.tinta, c.activa], 4.5);
      return { que: tr("legSubtitulos"), k: contrastePeor(c.tinta, c.fondoPastilla),
        arreglo: f ? { texto: tr("arreglarSub"), aplicar: () => cambiar((x) => { x.colores.fondoPastilla = f; }) } : null,
        consejo: tr("consejoSub") };
    })(),
    (() => {
      const nuevo = ajustarHasta(c.activa, c.fondoPastilla, 4.5);
      return { que: tr("legPalabra"), k: contrastePeor(c.activa, c.fondoPastilla),
        arreglo: nuevo ? { texto: tr("arreglarPalabra"), aplicar: () => cambiar((x) => { x.colores.activa = nuevo; }) } : null,
        consejo: tr("consejoPalabra") };
    })(),
    { que: tr("legBoton"), k: contrastePeor(letrasBoton, c.acento1),
      nota: letrasBoton !== c.tinta ? tr(letrasBoton === "#ffffff" ? "notaBlanco" : "notaNegro") : undefined,
      consejo: tr("consejoBoton") },
    (() => {
      // Primero lo cómodo (4,5:1); si no se puede, lo mínimo (3:1). Sin botón si ya no cambia nada.
      const f = opacidadHasta(c.fondoCierre, [c.acento1, c.acento2], 4.5) ?? opacidadHasta(c.fondoCierre, [c.acento1, c.acento2], 3);
      return { que: tr("legTitulo"), k: Math.min(contrastePeor(c.acento1, c.fondoCierre) ?? 21, contrastePeor(c.acento2, c.fondoCierre) ?? 21),
        arreglo: f && f !== c.fondoCierre ? { texto: tr("arreglarCierre"), aplicar: () => cambiar((x) => { x.colores.fondoCierre = f; }) } : null,
        consejo: tr("consejoTitulo") };
    })(),
  ];
  return (
    <ul className="space-y-1.5 text-sm" aria-label={tr("legEtiqueta")}>
      {pares.map((p) => {
        if (p.k === null) return null;
        const l = legibilidad(p.k);
        return (
          <li key={p.que} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="w-36 shrink-0 text-tenue">{p.que}</span>
            <span className={ESTILO_LEGIBILIDAD[l]}>{l === "bien" ? "●" : l === "justo" ? "◐" : "○"} {tr(`legibilidad.${l}`)}</span>
            <span className="text-xs tabular-nums text-tenue">({numero(p.k, 1)}:1)</span>
            {p.nota && <span className="basis-full text-xs text-tenue">{p.nota}</span>}
            {l !== "bien" && (p.arreglo
              ? <button type="button" className="boton !py-0.5 text-xs" onClick={p.arreglo.aplicar}>{tr("arreglar", { texto: p.arreglo.texto.toLowerCase() })}</button>
              : <span className="basis-full text-xs text-tenue">{tr("paraMejorar", { consejo: p.consejo ?? "" })}</span>)}
          </li>
        );
      })}
    </ul>
  );
}

function ControlColor({ rol, valor, activo, alActivar, alCambiar }: { rol: (typeof ROLES)[number]; valor: string; activo: boolean; alActivar: () => void; alCambiar: (v: string) => void }) {
  const tr = useTranslations("editor.editorPlantilla");
  const nombre = tr(`roles.${rol.id}.nombre`);
  const c = leerColor(valor) ?? { r: 0, g: 0, b: 0, a: 1 };
  const hex = aHex(c);
  return (
    <div className={`rounded-lg border p-2 ${activo ? "border-cyan-600 bg-cyan-950/30" : "border-borde bg-fondo"}`}>
      <button type="button" onClick={alActivar} aria-pressed={activo} className="w-full text-left text-sm font-medium" title={tr("tocaColor")}>
        {nombre}
      </button>
      <p className="mb-1.5 text-xs text-tenue">{tr(`roles.${rol.id}.ayuda`)}</p>
      <div className="flex items-center gap-2">
        <input type="color" value={hex} onChange={(e) => alCambiar(aTexto({ ...leerColor(e.target.value)!, a: c.a }))} onFocus={alActivar}
          className="h-8 w-10 cursor-pointer rounded border border-borde bg-transparent" aria-label={tr("elegirColor", { rol: nombre })} />
        <input className="campo !py-1 font-mono text-xs" value={hex} maxLength={7} aria-label={tr("enHex", { rol: nombre })}
          onChange={(e) => { const n = leerColor(e.target.value); if (n && /^#[0-9a-f]{6}$/i.test(e.target.value)) alCambiar(aTexto({ ...n, a: c.a })); }} />
      </div>
      {rol.transparencia && (
        <label className="mt-1.5 block text-xs text-tenue">
          {tr("opacidad", { n: Math.round(c.a * 100) })}
          <input type="range" min={0} max={100} value={Math.round(c.a * 100)} className="w-full"
            onChange={(e) => alCambiar(aTexto({ ...c, a: Number(e.target.value) / 100 }))} />
        </label>
      )}
    </div>
  );
}

/** Galería de estilos de partida (src/lib/estilos-plantilla.ts): cada uno se ve como un subtítulo del video. */
export function EstilosDePartida({ alElegir }: { alElegir: (e: EstiloPlantilla) => void }) {
  const tr = useTranslations("editor.editorPlantilla");
  useFuentes(FUENTES_ESTILOS);
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {ESTILOS_PLANTILLA.map((e) => {
        const c = e.colores;
        return (
          <button key={e.id} type="button" onClick={() => alElegir(e)} className="rounded-lg border border-borde bg-fondo p-2 text-left hover:border-slate-500">
            <div className="mb-2 flex h-16 items-center justify-center rounded-md" style={{ background: "linear-gradient(160deg, #94a3b8, #334155)" }} aria-hidden>
              <span className="rounded-lg px-2 py-1 text-sm uppercase" style={{ background: c.fondoPastilla, fontFamily: `"${e.tipografia.titulos}", sans-serif` }}>
                <span style={{ color: c.tinta }}>{tr("asiSuena")}</span><span style={{ color: c.activa }}>{tr("suena")}</span>
              </span>
            </div>
            <span className="flex items-center gap-1.5 text-sm font-medium">
              {[c.acento1, c.acento2].map((x, i) => <span key={i} className="h-3 w-3 rounded-full border border-white/20" style={{ background: x }} />)}
              {tr(`estilos.${e.id as IdEstilo}.nombre`)}
            </span>
            <span className="block text-xs text-tenue">{tr(`estilos.${e.id as IdEstilo}.descripcion`)}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface RespuestaMarcaWeb { lectura: LecturaWeb; logo: { logo: string; ruta: string } | null }

/** «Copiar de mi página web»: lee colores, letras y logo de la página y los propone (no guarda nada). */
export function MarcaDeWeb({ alElegir, alUsar, textoUsar }: { alElegir?: (hex: string) => void; alUsar: (r: RespuestaMarcaWeb) => void; textoUsar?: string }) {
  const tr = useTranslations("editor.editorPlantilla.marcaWeb");
  const [url, setUrl] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [r, setR] = useState<RespuestaMarcaWeb | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function leer() {
    setLeyendo(true);
    setError(null);
    setR(null);
    try {
      setR(await postJson<RespuestaMarcaWeb>("/api/marca-web", { url }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLeyendo(false);
    }
  }

  const letra = (f: MarcaWeb["tipografia"]["titulos"]) => (f.exacta ? f.fuente : tr("letraParecida", { fuente: f.fuente, original: f.original }));
  return (
    <div className="space-y-2">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (url.trim() && !leyendo) void leer(); }}>
        <input className="campo min-w-0 flex-1" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={tr("phUrl")} inputMode="url" autoComplete="url" aria-label={tr("etiquetaUrl")} />
        <button type="submit" className="boton" disabled={!url.trim() || leyendo}>{leyendo ? tr("leyendo") : tr("copiar")}</button>
      </form>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {r && (
        <div className="space-y-2 rounded-lg border border-cyan-900 bg-cyan-950/20 p-2 text-sm">
          <p>{tr.rich("encontramos", { nombre: r.lectura.marca.nombre || tr("tuPagina"), b: (c) => <b>{c}</b> })}{alElegir ? tr("tocaColor") : ""}</p>
          {r.lectura.marca.colores.length > 0 ? <Muestras colores={r.lectura.marca.colores} alElegir={alElegir ?? (() => {})} titulo={tr("coloresPagina")} /> : <p className="text-tenue">{tr("sinColores")}</p>}
          <p className="text-xs text-tenue">{tr("letraLinea", { titulos: letra(r.lectura.marca.tipografia.titulos), texto: letra(r.lectura.marca.tipografia.texto) })}{r.lectura.cta ? tr("boton", { cta: r.lectura.cta }) : ""}</p>
          {r.logo && (
            <div className="flex items-center gap-2 text-xs text-tenue">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={archivo(r.logo.ruta)} alt={tr("logoAlt")} className="h-10 max-w-40 rounded bg-white/5 object-contain p-1" />
              {tr("logo")}
            </div>
          )}
          {r.lectura.avisos.map((a) => <p key={a} className="text-xs text-amber-300">{a}</p>)}
          <button type="button" className="boton boton-primario" onClick={() => alUsar(r)}>{textoUsar ?? tr("usarTodo")}</button>
        </div>
      )}
    </div>
  );
}

function Grupo({ titulo, descripcion, plegable, children }: { titulo: string; descripcion?: string; plegable?: boolean; children: React.ReactNode }) {
  if (plegable) return (
    <details className="rounded-lg border border-borde p-3">
      <summary className="cursor-pointer text-sm font-semibold">{titulo}</summary>
      <div className="mt-3 space-y-3">
        {descripcion && <p className="text-xs text-tenue">{descripcion}</p>}
        {children}
      </div>
    </details>
  );
  return (
    <fieldset className="space-y-3 rounded-lg border border-borde p-3">
      <legend className="px-1 text-sm font-semibold">{titulo}</legend>
      {descripcion && <p className="-mt-1 text-xs text-tenue">{descripcion}</p>}
      {children}
    </fieldset>
  );
}

export function EditorPlantilla({ fila, alGuardar, alCerrar }: { fila: FilaPlantilla; alGuardar: () => void; alCerrar: () => void }) {
  const tr = useTranslations("editor.editorPlantilla");
  const [avanzado] = useModoAvanzado();
  const [d, setD] = useState<DatosPlantilla>(() => structuredClone(fila.datos));
  const [nombre, setNombre] = useState(fila.nombre);
  const [rol, setRol] = useState<RolColor>("acento1");
  const [fondo, setFondo] = useState<"claro" | "oscuro">("claro");
  const [paletaLogo, setPaletaLogo] = useState<Paleta | null>(null);
  const [logoRuta, setLogoRuta] = useState<string | null>(fila.logoRuta);
  const [subiendo, setSubiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [verEstilos, setVerEstilos] = useState(false);
  useFuentes([d.tipografia.titulos, d.tipografia.texto]);

  const sucio = useMemo(() => JSON.stringify(d) !== JSON.stringify(fila.datos) || nombre !== fila.nombre, [d, nombre, fila]);
  useEffect(() => {
    if (!sucio) return;
    const salir = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", salir);
    return () => window.removeEventListener("beforeunload", salir);
  }, [sucio]);

  const cambiar = (f: (x: DatosPlantilla) => void) => setD((x) => { const n = structuredClone(x); f(n); return n; });
  const ponerColor = (r: RolColor, valor: string) => cambiar((x) => {
    // Al tocar un color de la imagen se respeta la opacidad que ya tenía el rol.
    const viejo = leerColor(x.colores[r]);
    const nuevo = leerColor(valor);
    x.colores[r] = nuevo && viejo && viejo.a < 1 && nuevo.a === 1 ? aTexto({ ...nuevo, a: viejo.a }) : valor;
  });
  const usarRoles = (roles: Roles) => cambiar((x) => { for (const [k, v] of Object.entries(roles)) if (v) x.colores[k as RolColor] = v; });
  const usarEstilo = (e: EstiloPlantilla) => {
    setD((x) => aplicarEstilo(x, e));
    setVerEstilos(false);
    document.getElementById("vista-plantilla")?.scrollIntoView({ behavior: "smooth", block: "center" });
    setMsg({ tipo: "ok", t: tr("estiloPuesto", { nombre: tr(`estilos.${e.id as IdEstilo}.nombre`) }) });
  };
  const usarMarcaWeb = (r: RespuestaMarcaWeb) => {
    const m = r.lectura.marca;
    cambiar((x) => {
      for (const [k, v] of Object.entries(m.roles)) if (v) x.colores[k as RolColor] = v;
      x.colores = hacerLegible(x.colores);
      x.tipografia.titulos = m.tipografia.titulos.fuente;
      x.tipografia.texto = m.tipografia.texto.fuente;
      if (m.nombre) {
        x.marca.texto = m.nombre;
        x.tarjetaFinal = cierreCon(m.nombre, x.tarjetaFinal);
      }
      if (r.lectura.cta) x.cta = r.lectura.cta;
      if (r.logo) x.marca.logo = r.logo.logo;
    });
    if (r.logo) setLogoRuta(r.logo.ruta);
    setMsg({ tipo: "ok", t: tr("marcaPuesta") });
  };

  // Ruta del logo para verlo: sólo si está dentro de ~/geeper-data (lo que sube este editor).
  const logoUrl = logoRuta ? archivo(logoRuta) : null;
  const logoNombre = d.marca.logo ? d.marca.logo.split("/").pop() : null;

  async function subirLogo(f: File) {
    setSubiendo(true);
    setMsg(null);
    try {
      const r = await subirParaPaleta<{ logo: string; ruta: string; paleta: Paleta | null; avisos?: string[] }>(`/api/plantillas/${fila.slug}/logo`, f);
      cambiar((x) => { x.marca.logo = r.logo; });
      setLogoRuta(r.ruta);
      setPaletaLogo(r.paleta);
      if (esVector(f.name)) setMsg({ tipo: "ok", t: [tr("logoSvg"), ...(r.avisos ?? []).map((a) => tr("ojo", { aviso: a }))].join(" ") });
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setSubiendo(false);
    }
  }

  async function guardar() {
    setGuardando(true);
    setMsg(null);
    try {
      await pedir(`/api/plantillas/${fila.slug}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre, datos: d }) });
      setMsg({ tipo: "ok", t: fila.usos ? tr("guardadaUsos", { n: fila.usos }) : tr("guardada") });
      alGuardar();
    } catch (e) {
      setMsg({ tipo: "error", t: tr("noSeGuardo", { error: e instanceof Error ? e.message : String(e) }) });
    } finally {
      setGuardando(false);
    }
  }

  const fuentes = (actual: string) => (FUENTES.includes(actual) ? FUENTES : [actual, ...FUENTES]);
  

  function ajustesAvanzados() {
    return (
      <details className="rounded-lg border border-borde p-3">
        <summary className="cursor-pointer text-sm font-semibold">{tr("masAjustes")}</summary>
        <div className="mt-3 space-y-4">
      <Grupo titulo={tr("grupoLetra")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo etiqueta={tr("titulosSub")}>
            <select className="campo" value={d.tipografia.titulos} onChange={(e) => cambiar((x) => { x.tipografia.titulos = e.target.value; })}>
              {fuentes(d.tipografia.titulos).map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
            </select>
          </Campo>
          <Campo etiqueta={tr("textosBoton")}>
            <select className="campo" value={d.tipografia.texto} onChange={(e) => cambiar((x) => { x.tipografia.texto = e.target.value; })}>
              {fuentes(d.tipografia.texto).map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
            </select>
          </Campo>
          <Campo etiqueta={tr("grosor")}>
            <select className="campo" value={d.tipografia.pesoTexto} onChange={(e) => cambiar((x) => { x.tipografia.pesoTexto = Number(e.target.value); })}>
              {PESOS.map((p) => <option key={p} value={p}>{tr(`pesos.p${p}`)}</option>)}
              {!(PESOS as readonly number[]).includes(d.tipografia.pesoTexto) && <option value={d.tipografia.pesoTexto}>{d.tipografia.pesoTexto}</option>}
            </select>
          </Campo>
        </div>
      </Grupo>

      <Grupo titulo={tr("grupoCierre")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta={tr("tituloTarjeta")}><input className="campo" value={d.tarjetaFinal.titulo} maxLength={40} onChange={(e) => cambiar((x) => { x.tarjetaFinal = cierreCon(e.target.value, x.tarjetaFinal); })} /></Campo>
          <Campo etiqueta={tr("botonCta")} ayuda={tr("botonCtaAyuda")}><input className="campo" value={d.cta} maxLength={40} onChange={(e) => cambiar((x) => { x.cta = e.target.value; })} /></Campo>
        </div>
        <label className="block text-sm">
          <span className="etiqueta">{tr("duracionTarjeta", { n: numero(d.tarjetaFinal.duracion, 1) })}</span>
          <input type="range" min={2} max={6} step={0.1} value={d.tarjetaFinal.duracion} className="w-full" onChange={(e) => cambiar((x) => { x.tarjetaFinal.duracion = Number(e.target.value); })} />
        </label>
      </Grupo>

      <Grupo titulo={tr("grupoMusica")}>
        <label className="block text-sm">
          <span className="etiqueta">{tr("volumenMusica", { n: Math.round(d.musica.volumen * 100) })}</span>
          <input type="range" min={0} max={50} value={Math.round(d.musica.volumen * 100)} className="w-full" onChange={(e) => cambiar((x) => { x.musica.volumen = Number(e.target.value) / 100; })} />
          <span className="text-xs text-tenue">{tr("volumenAyuda")}</span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={d.musica.ducking} onChange={(e) => cambiar((x) => { x.musica.ducking = e.target.checked; })} />
          {tr("bajarMusica")}
        </label>
        <label className="block text-sm">
          <span className="etiqueta">{tr("queMusica")}</span>
          <select className="campo" value={d.musica.carpeta === null ? "" : d.musica.carpeta === SIN_MUSICA || d.musica.carpeta.startsWith(PREFIJO_LIBRE) ? d.musica.carpeta : "propia"}
            onChange={(e) => cambiar((x) => {
              const v = e.target.value;
              if (v === "propia") return;
              x.musica.carpeta = v || null;
              x.musica.licencia = v === SIN_MUSICA ? "sin música" : LICENCIA_LIBRE;
            })}>
            <option value="">{tr("musicaAuto")}</option>
            <option value={SIN_MUSICA}>{tr("sinMusica")}</option>
            <option value={PREFIJO_LIBRE}>{tr("libreCualquiera")}</option>
            {Object.keys(ANIMOS).map((id) => <option key={id} value={`${PREFIJO_LIBRE}${id}`}>{tr("libreAnimo", { animo: tr(`animos.${id as IdAnimo}`) })}</option>)}
            {d.musica.carpeta !== null && d.musica.carpeta !== SIN_MUSICA && !d.musica.carpeta.startsWith(PREFIJO_LIBRE) && <option value="propia">{tr("misCanciones", { carpeta: d.musica.carpeta })}</option>}
          </select>
          <span className="text-xs text-tenue">{tr("musicaAyuda")}</span>
        </label>
      </Grupo>

        </div>
      </details>
    );
  }

  function datosPlantilla() {
    return (
      avanzado && (
      <details className="rounded-lg border border-borde p-3" onToggle={(e) => setJson((e.target as HTMLDetailsElement).open ? JSON.stringify(d, null, 2) : null)}>
        <summary className="cursor-pointer text-sm font-semibold">{tr("avanzado")}</summary>
        <p className="mt-2 text-xs text-tenue">{tr("avanzadoAyuda")}</p>
        {json !== null && (
          <>
            <textarea className="campo mt-2 min-h-72 font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} spellCheck={false} aria-label={tr("datosJson")} />
            <button type="button" className="boton mt-2" onClick={() => {
              try {
                setD(JSON.parse(json) as DatosPlantilla);
                setMsg(null);
              } catch (e) {
                setMsg({ tipo: "error", t: tr("jsonInvalido", { error: e instanceof Error ? e.message : String(e) }) });
              }
            }}>{tr("aplicar")}</button>
          </>
        )}
      </details>
      )
    );
  }

  function confirmarPlantilla() {
    return (
      <div className="sobre-musica sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-borde bg-[#141821]/95 px-4 py-3 backdrop-blur">
        {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton boton-primario" disabled={!sucio || guardando} onClick={() => void guardar()}>{guardando ? tr("guardando") : tr("guardarCambios")}</button>
          <button type="button" className="boton" disabled={!sucio || guardando} onClick={() => { setD(structuredClone(fila.datos)); setNombre(fila.nombre); setLogoRuta(fila.logoRuta); setPaletaLogo(null); setMsg(null); }}>{tr("descartar")}</button>
          <button type="button" className="boton" onClick={() => (!sucio || confirm(tr("confirmarCerrar"))) && alCerrar()}>{tr("cerrar")}</button>
          <span className={`text-xs ${sucio ? "text-amber-300" : "text-tenue"}`}>{sucio ? tr("sinGuardar") : tr("todoGuardado")}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-4">
        <details className="rounded-lg border border-borde p-3" open={verEstilos} onToggle={(e) => setVerEstilos((e.target as HTMLDetailsElement).open)}>
          <summary className="cursor-pointer text-sm font-semibold">{tr("empezarEstilo")}</summary>
          <p className="mt-1 text-xs text-tenue">{tr("empezarAyuda")}</p>
          {verEstilos && <div className="mt-3"><EstilosDePartida alElegir={usarEstilo} /></div>}
        </details>
        <Grupo plegable titulo={tr("grupoMarca")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta={tr("nombreEstilo")} ayuda={tr("nombreEstiloAyuda")}><input className="campo" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} /></Campo>
            <Campo etiqueta={tr("nombreMarca")} ayuda={tr("nombreMarcaAyuda")}><input className="campo" value={d.marca.texto} maxLength={40} onChange={(e) => cambiar((x) => { x.marca.texto = e.target.value; })} /></Campo>
          </div>
          <div>
            <p className="etiqueta">{tr("logoOpcional")}</p>
            <div className="flex flex-wrap items-center gap-3">
              {d.marca.logo ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {logoUrl ? <img src={logoUrl} alt={tr("logoActual")} className="h-12 max-w-40 rounded bg-white/5 object-contain p-1" /> : <span className="text-sm">{logoNombre}</span>}
                  <SubirImagen etiqueta={tr("cambiarLogo")} alElegir={(f) => void subirLogo(f)} ocupado={subiendo} compacto />
                  <button type="button" className="boton" onClick={() => { cambiar((x) => { x.marca.logo = null; }); setLogoRuta(null); setPaletaLogo(null); }}>{tr("quitarLogo")}</button>
                </>
              ) : (
                <SubirImagen etiqueta={tr("subirLogo")} alElegir={(f) => void subirLogo(f)} ocupado={subiendo} />
              )}
            </div>
            {paletaLogo && (
              <div className="mt-2 space-y-2 rounded-lg border border-cyan-900 bg-cyan-950/20 p-2">
                <p className="text-sm">{tr("coloresLogo", { rol: tr(`roles.${rol}.nombre`) })}</p>
                <Muestras colores={paletaLogo.colores} alElegir={(hex) => ponerColor(rol, hex)} />
                {Object.keys(paletaLogo.roles).length > 0 && (
                  <button type="button" className="boton boton-primario" onClick={() => usarRoles(paletaLogo.roles)}>{tr("usarSugeridos")}</button>
                )}
              </div>
            )}
          </div>
          <div>
            <p className="etiqueta">{tr("copiarWeb")}</p>
            <p className="mb-1.5 text-xs text-tenue">{tr("copiarWebAyuda")}</p>
            <MarcaDeWeb alElegir={(hex) => ponerColor(rol, hex)} alUsar={usarMarcaWeb} />
          </div>
        </Grupo>

        <Grupo plegable titulo={tr("grupoColores")} descripcion={tr("coloresAyuda")}>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {ROLES.map((r) => (
              <ControlColor key={r.id} rol={r} valor={d.colores[r.id]} activo={rol === r.id} alActivar={() => setRol(r.id)} alCambiar={(v) => ponerColor(r.id, v)} />
            ))}
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-tenue">{tr("sacarColoresOtra")}</summary>
            <div className="mt-2"><PaletaDeImagen alElegir={(hex) => ponerColor(rol, hex)} alSugerir={usarRoles} /></div>
          </details>
        </Grupo>

        {ajustesAvanzados()}

        {datosPlantilla()}
      </div>

      <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <div id="vista-plantilla" className="tarjeta space-y-3 p-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{tr("asiSeVera")}</h3>
            <div className="flex gap-1 text-xs" role="group" aria-label={tr("fondoPrueba")}>
              {(["claro", "oscuro"] as const).map((f) => (
                <button key={f} type="button" aria-pressed={fondo === f} onClick={() => setFondo(f)} className={`rounded px-2 py-0.5 ${fondo === f ? "bg-slate-600" : "bg-fondo"}`}>{tr(f === "claro" ? "videoClaro" : "videoOscuro")}</button>
              ))}
            </div>
          </div>
          <VistaPrevia d={d} logoUrl={logoUrl} fondo={fondo} />
          <Legibilidad d={d} cambiar={cambiar} />
        </div>
        {fila.usos > 0 && <p className="text-xs text-tenue">{tr("laUsan", { n: fila.usos })}</p>}
      </aside>
    </div>
    {/* Barra fija abajo: guardar siempre a mano, también en el teléfono. */}
    {confirmarPlantilla()}
    </div>
  );
}

