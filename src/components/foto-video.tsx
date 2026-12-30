"use client";
/** «Tu foto en video»: tu producto en tres tomas, alguien que lo muestra, una vuelta alrededor o lo que pasa entre dos fotos (src/servicios/foto-video.ts). */
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ANIMOS } from "@/lib/animos-musica";
import { IDS_LUGAR, MAX_FOTOS, MAX_TEXTO_FOTO, pasosFotoVideo, TOMAS_FOTO, type LugarFoto, type ModoFotoVideo } from "@/lib/foto-video";
import { Aviso, LineaFalta, postJson } from "./comun";
import { ElegirElementos } from "./elementos";
import { AvisoModelos, CabeceraEstudio, ElegirImagen, urlImagen, useEstudio } from "./estudio-comun";
import { Pastillas } from "./video-modelo";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;
const MODOS = ["producto", "persona", "giro", "transicion"] as const;

type Formato = (typeof FORMATOS)[number];
type Animo = "" | keyof typeof ANIMOS;
type Quien = "mujer" | "hombre";

/** `enOrden`: la primera es el principio del video y la segunda, el final. */
function FotosElegidas({ fotos, enOrden, invertir }: { fotos: string[]; enOrden: boolean; invertir: () => void }) {
  const t = useTranslations("fotoVideo");
  return (
    <ol className="flex list-none flex-wrap gap-3 p-0">
      {fotos.map((token, i) => (
        <li key={token} className="space-y-1 text-xs">
          {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
          <img src={urlImagen(token, true)} alt={enOrden ? t(i ? "final" : "principio") : t("tuFoto", { n: i + 1 })} className="h-24 w-auto rounded-[10px] border border-borde object-contain" />
          {enOrden && <span className="block text-tenue">{t(i ? "final" : "principio")}</span>}
        </li>
      ))}
      {enOrden && fotos.length === 2 && <li className="self-center"><button type="button" className="boton" onClick={invertir}>{t("invertir")}</button></li>}
    </ol>
  );
}

function QuienPresenta({ quien, setQuien, presentador, setPresentador }: { quien: Quien; setQuien: (q: Quien) => void; presentador: string[]; setPresentador: (ids: string[]) => void }) {
  const t = useTranslations("fotoVideo");
  return (
    <>
      {!presentador.length && <Pastillas nombre="quien" titulo={t("quien")} valor={quien} opciones={(["mujer", "hombre"] as const).map((q) => [q, t(`quienes.${q}`)])} elegir={setQuien} />}
      <details className="text-sm" open={presentador.length > 0 || undefined}>
        <summary className="cursor-pointer">{t("conPresentador")}</summary>
        <div className="pt-2"><ElegirElementos valor={presentador} tipos={["persona"]} sinReales cambiar={(ids) => setPresentador(ids.slice(-1))} /></div>
      </details>
      <p className="text-xs text-tenue">{t("avisoPersona")}</p>
    </>
  );
}

function FormaYMusica({ formato, setFormato, animo, setAnimo }: { formato: Formato; setFormato: (f: Formato) => void; animo: Animo; setAnimo: (a: Animo) => void }) {
  const tForma = useTranslations("formas");
  const tMusica = useTranslations("oneShot");
  return (
    <details className="tarjeta space-y-3 p-3">
      <summary className="cursor-pointer text-sm">{tMusica("forma")} · {formato} · {animo ? tMusica(`animos.${animo}` as "animos.upbeat") : tMusica("sinMusica")}</summary>
      <Pastillas nombre="formato" titulo={tMusica("forma")} valor={formato} opciones={FORMATOS.map((f) => [f, `${tForma(`${f}.nombre`)} ${f}`])} elegir={setFormato} />
      <div>
        <label className="etiqueta" htmlFor="foto-video-musica">{tMusica("musica")}</label>
        <select id="foto-video-musica" className="campo" value={animo} onChange={(e) => setAnimo(e.target.value as Animo)}>
          <option value="">{tMusica("sinMusica")}</option>
          {Object.keys(ANIMOS).map((id) => <option key={id} value={id}>{tMusica(`animos.${id}` as "animos.upbeat")}</option>)}
        </select>
      </div>
    </details>
  );
}

function Pasos({ modo, conMusica }: { modo: ModoFotoVideo; conMusica: boolean }) {
  const t = useTranslations("fotoVideo");
  const pasos = pasosFotoVideo(modo, conMusica);
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">{t("pasosTitulo", { min: pasos.reduce((s, p) => s + p.minutos, 0) })}</p>
      <ol className="list-decimal pl-5 text-tenue">{pasos.map((p) => <li key={p.paso}>{t(`pasos.${p.paso}`, { n: TOMAS_FOTO[modo].n, modo })}</li>)}</ol>
    </div>
  );
}

export function PaginaFotoVideo() {
  const t = useTranslations("fotoVideo");
  const router = useRouter();
  const params = useSearchParams();
  const pedida = params.get("foto");
  const { datos } = useEstudio("acciones");
  const [modo, setModo] = useState<ModoFotoVideo>(MODOS.find((m) => m === params.get("modo")) ?? "producto");
  const [fotos, setFotos] = useState<string[]>(pedida && /^m_[a-f0-9]{32}$/.test(pedida) ? [pedida] : []);
  const [lugar, setLugar] = useState<LugarFoto>("estudio");
  const [texto, setTexto] = useState("");
  const [formato, setFormato] = useState<Formato>("9:16");
  const [animo, setAnimo] = useState<Animo>("upbeat");
  const [elemento, setElemento] = useState<string[]>([]);
  const [quien, setQuien] = useState<Quien>("mujer");
  const [presentador, setPresentador] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tope = MAX_FOTOS[modo];
  const deProducto = modo === "producto" || modo === "persona";
  const faltan = [!fotos.length && t("faltaFoto"), modo === "transicion" && fotos.length === 1 && t("faltaFinal")].filter((x) => x !== false);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/foto-video", { modo, fotos, texto, formato, animo: animo || undefined, ...(modo === "producto" && { lugar }), ...(modo === "persona" && { quien, presentador: presentador[0] }) });
      router.push(`/proyectos/${r.id}`);
    } catch (x) {
      setError((x as Error).message);
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={(e) => void crear(e)} className="space-y-5 max-lg:space-y-4">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
      <Pastillas nombre="modo" titulo={t("que")} valor={modo} opciones={MODOS.map((m) => [m, t(`modos.${m}`)])} elegir={(m) => { setModo(m); setFotos((f) => f.slice(0, MAX_FOTOS[m])); }} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-3">
          {fotos.length > 0 && <FotosElegidas fotos={fotos} enOrden={modo === "transicion"} invertir={() => setFotos(([a, b]) => [b!, a!])} />}
          {deProducto && <ElegirElementos valor={elemento} tipos={["producto"]} nota={t("conElemento")} cambiar={(ids, elegidos) => {
            // De a uno: sus fotos pasan a ser las del video.
            const e = elegidos.find((x) => x.id === ids.at(-1));
            setElemento(e ? [e.id] : []);
            setFotos(e?.fotos.slice(0, tope) ?? []);
            if (e) setTexto(e.detalle || e.nombre);
          }} />}
          <ElegirImagen titulo={t(`elige.${modo}`)} elegidas={fotos} alElegir={({ token }) => setFotos((f) => (f.includes(token) ? f.filter((x) => x !== token) : [...f, token].slice(-tope)))} />
          <AvisoModelos listo={datos?.listo} cual="retoque" />
        </div>
        <div className="space-y-4">
          {modo === "producto" && <Pastillas nombre="lugar" titulo={t("lugar")} valor={lugar} opciones={IDS_LUGAR.map((l) => [l, t(`lugares.${l}`)])} elegir={setLugar} />}
          {modo === "persona" && <QuienPresenta quien={quien} setQuien={setQuien} presentador={presentador} setPresentador={setPresentador} />}
          {modo === "giro" && <p className="text-xs text-tenue">{t("avisoGiro")}</p>}
          <div>
            <label className="etiqueta" htmlFor="foto-video-texto">{t(`texto_${modo}`)}</label>
            <textarea id="foto-video-texto" className="campo min-h-16" maxLength={MAX_TEXTO_FOTO} value={texto} placeholder={t(`ejemplo_${modo}`)} onChange={(e) => setTexto(e.target.value)} />
          </div>
          <FormaYMusica formato={formato} setFormato={setFormato} animo={animo} setAnimo={setAnimo} />
          <Pasos modo={modo} conMusica={!!animo} />
          <button className="boton boton-primario w-full justify-center" disabled={enviando || faltan.length > 0} aria-describedby="falta-foto-video">{enviando ? t("creando") : t("crear")}</button>
          <LineaFalta id="falta-foto-video" faltan={faltan} />
          <p className="text-xs text-tenue">{t("permiso")}</p>
          {error && <Aviso tipo="error">{error}</Aviso>}
        </div>
      </div>
    </form>
  );
}
