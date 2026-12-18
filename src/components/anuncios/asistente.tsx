"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { OBJETIVOS } from "@/lib/anuncios/catalogo";
import { useCatalogoAnuncios } from "@/i18n/anuncios";
import { PRODUCTOS_DIMERSO, ProductoDimerso, type Brief } from "@/lib/anuncios/esquema";
import { valoresPara } from "@/lib/presets";
import { Aviso, LineaFalta, postJson } from "../comun";
import { usePerfil } from "../use-perfil";
import { datosDeCampana, type DatosDeCampana } from "../usar-datos";
import { useObjetivoSimple, useQue } from "./textos";
import { Ayuda, Campo } from "./ui";

/** Cada red con su ubicación vertical por defecto (la más común para videos cortos). */
const REDES: { id: "instagram" | "tiktok" | "youtube" | "facebook" | "linkedin"; nombre: string; ubicacion: Brief["ubicaciones"][number] }[] = [
  { id: "instagram", nombre: "Instagram", ubicacion: "instagram-reels" },
  { id: "tiktok", nombre: "TikTok", ubicacion: "tiktok-infeed" },
  { id: "youtube", nombre: "YouTube", ubicacion: "youtube-shorts" },
  { id: "facebook", nombre: "Facebook", ubicacion: "facebook-reels" },
  { id: "linkedin", nombre: "LinkedIn", ubicacion: "linkedin-video" },
];

const ORDEN_OBJETIVOS = ["ventas", "trafico", "clientes", "reconocimiento", "interaccion", "app"] as (keyof typeof OBJETIVOS)[];

export function Asistente() {
  const t = useTranslations("anuncios.asistente");
  const QUE = useQue();
  const cat = useCatalogoAnuncios();
  const objetivoSimple = useObjetivoSimple();
  const idioma = useLocale();
  const router = useRouter();
  const [paso, setPaso] = useState(0);
  const [marca, setMarca] = useState("");
  const [productoDimerso, setProductoDimerso] = useState<ProductoDimerso | null>(null);
  const [producto, setProducto] = useState("");
  const [objetivo, setObjetivo] = useState<keyof typeof OBJETIVOS | null>(null);
  const [redes, setRedes] = useState<string[]>([]);
  const [oferta, setOferta] = useState("");
  const [destino, setDestino] = useState("");
  const [nombre, setNombre] = useState("");
  const [creando, setCreando] = useState(false);
  // «Tu negocio» llena la marca y la página de destino; no se pisa lo ya escrito.
  const { perfil } = usePerfil();
  const [aplicadoPerfil, setAplicadoPerfil] = useState(false);
  if (perfil && !aplicadoPerfil) {
    setAplicadoPerfil(true);
    const v = valoresPara(perfil, "anuncios");
    if (v.marca !== "Mi negocio") setMarca((m) => m || v.marca);
    if (/^https?:\/\//.test(v.destino)) setDestino((d) => d || v.destino);
  }
  const [error, setError] = useState<string | null>(null);
  // Al llegar a «¿Qué le ofreces?» se trae lo guardado del negocio de esa marca; la casilla lo quita.
  const [delNegocio, setDelNegocio] = useState<DatosDeCampana | null>(null);
  const [usarDatos, setUsarDatos] = useState(true);
  useEffect(() => {
    if (paso !== 3 || productoDimerso) return;
    let vivo = true;
    datosDeCampana(marca).then(
      (d) => {
        if (!vivo) return;
        setDelNegocio(d);
        if (d.oferta) setOferta((o) => o || d.oferta!);
      },
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, [paso, marca, productoDimerso]);
  const traido = usarDatos && !productoDimerso && delNegocio?.nombre ? delNegocio : null;

  const pasos = [
    { titulo: t("p1.titulo"), ok: producto.trim().length >= 3, falta: t("p1.falta") },
    { titulo: t("p2.titulo"), ok: objetivo !== null, falta: t("p2.falta") },
    { titulo: t("p3.titulo"), ok: redes.length > 0, falta: t("p3.falta") },
    { titulo: t("p4.titulo"), ok: oferta.trim().length >= 3 && (!destino || /^https?:\/\/\S+\.\S+/.test(destino)), falta: t("p4.falta") },
  ];
  const actual = pasos[paso]!;
  const titulo = useRef<HTMLHeadingElement>(null);
  const primerRender = useRef(true);
  // A11-14: al pasar a un paso sin campo de texto (2 y 3) el foco va al título, para no recorrer la barra otra vez.
  // Los pasos 1 y 4 ya ponen el cursor en su primer campo con autoFocus.
  useEffect(() => {
    if (primerRender.current) { primerRender.current = false; return; }
    if (paso === 1 || paso === 2) titulo.current?.focus();
  }, [paso]);

  async function crear() {
    setCreando(true);
    setError(null);
    try {
      const nombreFinal = nombre.trim() || `${marca.trim() || producto.trim()} · ${new Date().toLocaleDateString(idioma, { month: "long", year: "numeric" })}`;
      const brief: Partial<Brief> = {
        marca: marca.trim(),
        productoDimerso,
        producto: producto.trim(),
        objetivo: objetivo ?? "trafico",
        ubicaciones: REDES.filter((r) => redes.includes(r.id)).map((r) => r.ubicacion),
        oferta: oferta.trim(),
        destino: destino.trim(),
        botonCta: objetivo === "ventas" ? "Comprar" : objetivo === "clientes" ? "Contactar" : objetivo === "app" ? "Instalar" : "Más información",
        ...(traido ? { audiencia: traido.audiencia ?? "", afirmaciones: traido.afirmaciones ?? [] } : {}),
      };
      const r = await postJson<{ campana: { id: string } }>("/api/anuncios", { nombre: nombreFinal.slice(0, 120), brief });
      router.push(`/anuncios/${r.campana.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setCreando(false);
    }
  }

  function siguiente(e?: React.FormEvent) {
    e?.preventDefault();
    if (!actual.ok) return;
    if (paso < pasos.length - 1) setPaso(paso + 1);
    else void crear();
  }

  function datosProducto() {
    return (
      paso === 0 && (
        <div className="space-y-4">
          <label className="block">
            <span className="etiqueta">{t("queVendes")}</span>
            <input autoFocus className="campo text-base" value={producto} maxLength={200} onChange={(e) => setProducto(e.target.value)} placeholder={t("queVendesEjemplo")} />
          </label>
          <label className="block">
            <span className="etiqueta">{t("nombreMarca")}</span>
            <input className="campo text-base" value={marca} maxLength={120} onChange={(e) => setMarca(e.target.value)} placeholder={t("marcaEjemplo")} />
          </label>
          <Campo etiqueta={t("productoDimerso")} que={QUE.productoDimerso}>
            <select className="campo text-base" value={productoDimerso ?? ""} onChange={(e) => setProductoDimerso(ProductoDimerso.safeParse(e.target.value).data ?? null)}>
              <option value="">{t("otroNinguno")}</option>
              {Object.keys(PRODUCTOS_DIMERSO).map((k) => <option key={k} value={k}>{cat.producto(k as keyof typeof PRODUCTOS_DIMERSO)}</option>)}
            </select>
          </Campo>
        </div>
      )
    );
  }

  function objetivoCampana() {
    return (
      paso === 1 && (
        <div>
          <p className="mb-3 text-sm text-tenue">{t("eligeObjetivo")} <Ayuda texto={QUE.objetivo} de={t("objetivo")} /></p>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("objetivoLabel")}>
            {ORDEN_OBJETIVOS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={objetivo === k} onClick={() => setObjetivo(k)}
                className={`rounded-xl border p-4 text-left transition-colors ${objetivo === k ? "border-cyan-500 bg-cyan-950/50" : "border-borde bg-fondo hover:border-slate-500"}`}>
                <span className="block font-semibold">{objetivoSimple(k).titulo}</span>
                <span className="mt-0.5 block text-sm text-tenue">{objetivoSimple(k).detalle}</span>
              </button>
            ))}
          </div>
        </div>
      )
    );
  }

  function seleccionRedes() {
    return (
      paso === 2 && (
        <div>
          <p className="mb-3 text-sm text-tenue">{t("puedesVarias")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {REDES.map((r) => {
              const sel = redes.includes(r.id);
              return (
                <button key={r.id} type="button" aria-pressed={sel} onClick={() => setRedes(sel ? redes.filter((x) => x !== r.id) : [...redes, r.id])}
                  className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-colors ${sel ? "border-cyan-500 bg-cyan-950/50" : "border-borde bg-fondo hover:border-slate-500"}`}>
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${sel ? "border-cyan-400 bg-cyan-600 text-white" : "border-slate-500"}`} aria-hidden>{sel ? "✓" : ""}</span>
                  <span>
                    <span className="block font-semibold">{r.nombre}</span>
                    <span className="block text-sm text-tenue">{t(`redes.${r.id}`)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )
    );
  }

  function datosOferta() {
    return (
      paso === 3 && (
        <div className="space-y-4">
          <Campo etiqueta={t("loQueOfreces")} que={QUE.oferta}>
            <textarea autoFocus className="campo min-h-24 text-base" value={oferta} maxLength={600} onChange={(e) => setOferta(e.target.value)} placeholder={t("ofertaEjemplo")} />
          </Campo>
          <div>
            <Campo etiqueta={t("paginaDestino")} que={QUE.destino}>
              <input className="campo text-base" type="url" inputMode="url" value={destino} maxLength={500} onChange={(e) => setDestino(e.target.value)} placeholder={t("destinoEjemplo")} />
            </Campo>
            {destino && !/^https?:\/\/\S+\.\S+/.test(destino) && <span className="mt-1 block text-xs text-amber-300">{t("direccionCompleta")}</span>}
          </div>
          <label className="block">
            <span className="etiqueta">{t("nombreCampana")}</span>
            <input className="campo" value={nombre} maxLength={120} onChange={(e) => setNombre(e.target.value)} placeholder={`${marca || producto || t("miCampana")} · ${new Date().toLocaleDateString(idioma, { month: "long" })}`} />
          </label>
        </div>
      )
    );
  }

  function usoDelNegocio() {
    return (
      paso === 3 && !productoDimerso && delNegocio?.nombre && (
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm text-tenue">
            <input type="checkbox" checked={usarDatos} onChange={(e) => setUsarDatos(e.target.checked)} />
            {t("usoDatos", { nombre: delNegocio.nombre })}
          </label>
          {usarDatos && <p className="text-xs text-tenue">{t("usoDatosNota")}</p>}
        </div>
      )
    );
  }

  function navegacion() {
    return (
      <div className="flex items-center justify-between gap-3 pt-2">
        <button type="button" className="boton" onClick={() => setPaso(paso - 1)} disabled={paso === 0 || creando}>{t("atras")}</button>
        <button className="boton boton-primario px-5 text-base" disabled={!actual.ok || creando} aria-describedby={actual.ok ? undefined : "asistente-falta"}>
          {paso < pasos.length - 1 ? t("siguiente") : creando ? t("creando") : t("crear")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/anuncios" className="text-sm text-tenue hover:text-white">{t("volver")}</Link>
        <span className="text-sm text-tenue tabular-nums" aria-live="polite">{t("paso", { n: paso + 1, total: pasos.length })}</span>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {pasos.map((p, i) => <div key={p.titulo} className={`h-1.5 flex-1 rounded ${i <= paso ? "bg-cyan-500" : "bg-slate-800"}`} />)}
      </div>

      <form onSubmit={siguiente} className="tarjeta space-y-5 p-6">
        <h1 ref={titulo} tabIndex={-1} className="titulo-pagina focus:outline-none">{actual.titulo}</h1>

        {datosProducto()}

        {objetivoCampana()}

        {seleccionRedes()}

        {datosOferta()}

        {usoDelNegocio()}

        {error && <Aviso tipo="error">{error}</Aviso>}

        {navegacion()}
        <LineaFalta id="asistente-falta" faltan={actual.ok ? [] : [actual.falta]} />
      </form>
      <p className="text-center text-xs text-tenue">{t("despues")}</p>
    </div>
  );
}
