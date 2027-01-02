"use client";
import { useBorradorIdea } from "./borrador-idea";
import { ElegirPersona } from "./elegir-persona";
import { MejorarVideo, useIdeaVideo, usePuenteIdea, type PuenteIdea } from "./mejorar-video";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { PedidoAccion } from "@/lib/accion";
import { AjustesClip, ConfirmarDuracion } from "./form-accion";
import { EnsayoEscena, useEnsayo } from "./ensayo-escena";
import type { Formato } from "@/lib/esquema";
import { IdeasTema } from "@/components/ideas-tema";
import { SelectorModelo } from "@/components/selector-modelo";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useFrase, useTiempos } from "@/i18n/textos";
import { useState } from "react";
import { SugerenciasBusqueda, cambiarUltimaLinea, ultimaLinea } from "./sugerencias-busqueda";
import { Aviso, AvisoTarjeta, LineaFalta, postJson, useGuardeAntes, useSondeo } from "./comun";
import { ESTILOS_GENERACION, pasosDe, type EstiloGeneracion } from "@/lib/estilos-generacion";
import { mismoSetup, type SetupVideo } from "@/lib/setup-video";
import { ElegirElementos } from "./elementos";
import { PanelSetup } from "./panel-setup";
import { leerTabla, pareceTabla } from "@/lib/tabla-videos";
import { TablaVideos } from "./tabla-videos";
import { UsarDatos } from "./usar-datos";
import { GuardarIdea, MisIdeas } from "./mis-ideas";
import { useMemoria } from "./use-memoria";
import { llano, temasPropios } from "@/lib/memoria";
import { ruta } from "@/lib/web";
import { ESTILO_INICIAL, valoresPara } from "@/lib/presets";
import { usePerfil } from "./use-perfil";
import { useModoAvanzado } from "./use-modo";
import { SelectorVozNuevo, type VozNuevo } from "./selector-voz-nuevo";

interface Plantilla {
  slug: string;
  /** El negocio del que es el estilo; null si es uno aparte. */
  negocio?: string | null;
  nombre: string;
  datos: { descripcion: string; voz?: { idioma?: string } };
}

/** El código (task_id) de un video de MoneyPrinterTurbo, como lo valida el servidor (servicios.ts). */
export const CODIGO_MPT = /^[0-9a-f-]{36}$/;

/** Lo que falta para poder enviar (UX-31), como claves de «nuevo.falta»: va debajo del botón apagado. */
export function faltaNuevo(o: { temas: number; necesitaGpu: boolean; aceptoGpu: boolean }): ("tema" | "codigo")[] {
  const falta: ("tema" | "codigo")[] = [];
  if (o.temas === 0) falta.push("tema");
  return falta;
}

/** La identidad elegida; si ya no existe, la de partida o la primera que no es de una marca. */
function plantillaDisponible(plantillas: Plantilla[] | undefined, elegida: string): string {
  if (!plantillas || plantillas.some((p) => p.slug === elegida)) return elegida;
  return plantillas.find((p) => p.slug === ESTILO_INICIAL)?.slug ?? plantillas.find((p) => !p.negocio)?.slug ?? "";
}

/** De dónde se parte si no se tocó nada: lo del negocio y, si no hay, lo que sugiere el tema. */
function puntoDePartida(valores: ReturnType<typeof valoresPara<"nuevo-video">> | null, sugerido: ReturnType<typeof useIdeaVideo>["sugerido"]) {
  return {
    formato: valores?.forma ?? sugerido.formato,
    plantilla: valores?.estilo ?? ESTILO_INICIAL,
    estilo: valores?.estiloGeneracion ?? sugerido.estilo,
  };
}

/** Los temas pedidos: las filas de la tabla, un tema por línea o un solo pedido. */
function temasPedidos(temas: string, tabla: string, porLinea: boolean) {
  const filas = tabla.trim() ? leerTabla(tabla).filas : [];
  const texto = porLinea ? temas : temas.replace(/\s+/g, " ").trim();
  return { filas, texto, lista: filas.length ? filas.map((f) => f.tema) : texto.split("\n").map((t) => t.trim()).filter(Boolean) };
}

/** Lo que falta para enviar, como claves de «nuevo»: un clip sólo mira su largo. */
function clavesFalta(o: { clip: boolean; largoBien: boolean; codigoMal: boolean } & Parameters<typeof faltaNuevo>[0]) {
  if (o.clip && !o.largoBien) return ["largoClip" as const];
  return [...faltaNuevo(o), ...(o.codigoMal ? ["codigo" as const] : [])].map((k) => `falta.${k}` as const);
}

/** Qué tan real se ve: el estilo elegido (o el de partida) y sus ajustes. */
function useEstiloVideo(partida: EstiloGeneracion) {
  const [manual, setEstilo] = useState<EstiloGeneracion>();
  const [ajuste, setSetup] = useState<SetupVideo>();
  const estilo = manual ?? partida;
  const setup = ajuste ?? ESTILOS_GENERACION[estilo].setup;
  return { manual, setEstilo, setSetup, estilo, setup };
}

const idiomaDe = (plantillas: Plantilla[] | undefined, slug: string) => plantillas?.find((x) => x.slug === slug)?.datos.voz?.idioma ?? "es";

/** Un pedido suelto puede ser un clip sin voz; si lo escrito se contradice, primero lo decide la persona. */
function conVozOSin(suelto: boolean, elegido: boolean | undefined, sugerido: ReturnType<typeof useIdeaVideo>["sugerido"]) {
  return { clip: suelto && (elegido ?? sugerido.clip), decidirVoz: suelto && sugerido.contradiccion && elegido === undefined };
}

/** Si el video es para el negocio: sus ajustes de partida, lo que se sabe de él y sus temas. */
function useParaNegocio(alEntrar: boolean) {
  const [negocio, setNegocio] = useState(alEntrar);
  const { perfil } = usePerfil();
  const { datos: delNegocio, cambiar } = useMemoria();
  const valores = negocio && perfil ? valoresPara(perfil, "nuevo-video") : null;
  const propios = negocio ? temasPropios(delNegocio?.memoria.diferencia) : [];
  return { negocio, setNegocio, perfil, valores, delNegocio, cambiar, propios };
}

function ParaQuien({ negocio, nombre, elegir }: { negocio: boolean; nombre?: string; elegir: (con: boolean) => void }) {
  const t = useTranslations("nuevo");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {[false, true].map(con => <button type="button" key={String(con)} className="opcion" aria-pressed={negocio === con}
        onClick={() => elegir(con)}>{con ? t("conNegocio", { nombre: nombre || t("miNegocio") }) : t("libre")}</button>)}
    </div>
  );
}

/** Para el negocio: sus temas, las ideas anotadas y lo que busca la gente. Cada uno llena la última línea. */
function AyudasTema({ propios, temas, setTemas, plantilla, importa }: { propios: string[]; temas: string; setTemas: (v: string) => void; plantilla: string; importa: boolean }) {
  const t = useTranslations("nuevo");
  const escrito = ultimaLinea(temas);
  const usar = (tema: string) => setTemas(cambiarUltimaLinea(temas, tema));
  return (
    <>
      {!importa && propios.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t("temasNegocio")}>
          {propios.map((tema) => (
            <button key={tema} type="button" className="rounded-full border border-borde px-3 py-1 text-left text-xs hover:border-cyan-700" onClick={() => usar(tema)}>{tema}</button>
          ))}
        </div>
      )}
      {!importa && (
        <>
          <MisIdeas alUsar={usar} />
          <GuardarIdea texto={escrito} origen="escrita" etiqueta={t("guardarTema")} />
        </>
      )}
      <SugerenciasBusqueda consulta={escrito} alElegir={usar} texto={t("tocaTema")} />
      {!importa && <IdeasTema plantilla={plantilla} escrito={escrito} alElegir={usar} />}
    </>
  );
}

export function FormNuevo({ puente }: { puente?: React.Ref<PuenteIdea> }) {
  const router = useRouter();
  const t = useTranslations("nuevo");
  const tComun = useTranslations("comun");
  const tEnsayo = useTranslations("ensayo");
  const tEstilo = useTranslations("estilos");
  const tForma = useTranslations("formas");
  const tiempos = useTiempos();
  const { datos: generador } = useSondeo<{ propio: boolean; listo: boolean }>("/api/generador", 60_000, undefined, { recordar: true });
  const frase = useFrase();
  const params = useSearchParams();
  const temaDelEnlace = params.get("tema") ?? "";
  const { datos } = useSondeo<{ plantillas: Plantilla[] }>("/api/plantillas", 60_000, undefined, { recordar: true });
  // Un tema que llega por el enlace (los de la portada).
  const idea = useIdeaVideo(temaDelEnlace);
  const { texto: temas, cambiar: setTemas, sugerido } = idea;
  const borrador = useBorradorIdea("video", temas, setTemas);
  // Varios videos desde una tabla (tabla-videos.ts): si hay tabla, manda ella.
  const [tabla, setTabla] = useState("");
  const [verTabla, setVerTabla] = useState(false);
  const { negocio, setNegocio, perfil, valores, delNegocio, cambiar, propios } = useParaNegocio(params.get("negocio") === "1");
  const [duracionManual, setTomas] = useState<number>();
  const [porLinea, setPorLinea] = useState(false);
  const [clipManual, setClipManual] = useState<boolean>();
  const [formaManual, setFormato] = useState<string>();
  const tomas = duracionManual ?? sugerido.tomas;
  const partida = puntoDePartida(valores, sugerido);
  const formato = formaManual ?? partida.formato;
  const [plantillaElegida, setPlantilla] = useState<string>();
  const plantilla = negocio ? plantillaDisponible(datos?.plantillas, plantillaElegida ?? partida.plantilla) : VIDEO_LIBRE;
  const [mptTaskId, setMpt] = useState("");
  const [rehacerVoz, setRehacerVoz] = useState(true);
  const guarde = useGuardeAntes();
  // Tu avatar en el video (protagonista.ts): protagoniza cada escena, dentro de su fondo, y es la única persona.
  const { datos: lib } = useSondeo<{ avatares: { id: string; nombre: string; retrato: string }[] }>("/api/avatares", 60_000, undefined, { recordar: true });
  // «Crear un video» en su tarjeta (avatares.tsx) lo trae elegido.
  const [avatar, setAvatar] = useState<string | null>(params.get("avatar"));
  const [avanzado] = useModoAvanzado();
  const { manual, setEstilo, setSetup, estilo, setup } = useEstiloVideo(partida.estilo);
  const elegirEstilo = (id: EstiloGeneracion) => { setEstilo(id); setSetup(undefined); };
  const personalizado = !mismoSetup(setup, ESTILOS_GENERACION[estilo].setup);
  const [cuerpo, setCuerpo] = useState<"medio" | "completo">("medio");
  // Otra voz que la del estilo (selector-voz-nuevo.tsx); con avatar habla el avatar.
  const [voz, setVoz] = useState<VozNuevo | null>(null);
  const idiomaVoz = idiomaDe(datos?.plantillas, plantilla);
  const [usarDatos, setUsarDatos] = useState(true);
  const [elementos, setElementos] = useState<string[]>([]);
  const [revisar, setRevisar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const importa = mptTaskId.trim().length > 0;
  const lote = porLinea || negocio;
  const { filas, texto, lista } = temasPedidos(temas, importa ? "" : tabla, lote);
  const suelto = !lote && !filas.length && !importa;
  usePuenteIdea(puente, idea, !suelto || !!borrador.aviso || enviando);
  const { clip, decidirVoz } = conVozOSin(suelto, clipManual, sugerido);
  const ensayo = useEnsayo(texto, tomas);
  const accion = PedidoAccion.safeParse({ que: texto, formato, tomas, ...ensayo.pedido });
  const codigoMal = importa && !CODIGO_MPT.test(mptTaskId.trim());
  const necesitaGpu = !importa;
  const faltan = clip && ensayo.faltaPlan ? [tEnsayo("preparar")] : clavesFalta({ clip, largoBien: accion.success, codigoMal, temas: lista.length, necesitaGpu, aceptoGpu: guarde.guardado }).map((k) => t(k));

  if (decidirVoz) faltan.push(t("decidirVoz"));

  /** Lo que recibe la API; con un guion importado no viajan ni el estilo ni quién presenta. */
  function cuerpoPedido() {
    return {
      temas: filas.length ? lista.join("\n") : texto, filas: filas.length ? filas : undefined, formato, plantilla, mptTaskId: mptTaskId.trim() || undefined, rehacerVoz,
      ...(importa ? {} : {
        avatar: avatar || undefined, estilo, setup: personalizado ? setup : undefined,
        cuerpo: avatar ? cuerpo : undefined, voz: !avatar && voz ? voz : undefined,
        ...(lista.length <= 1 && { elementos: elementos.length ? elementos : undefined, revisar: revisar || undefined }),
      }),
      usarDatos: negocio && usarDatos,
    };
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!plantilla || enviando || faltan.length) return;
    setEnviando(true);
    setError(null);
    try {
      if (clip && accion.success) {
        const r = await postJson<{ id: string }>("/api/accion", accion.data);
        borrador.quitar();
        router.push(`/proyectos/${r.id}`);
        return;
      }
      const r = await postJson<{ proyectos: { id: string }[] }>("/api/proyectos", cuerpoPedido());
      if (!filas.length && !importa) borrador.quitar();
      // Las ideas anotadas que ya son un video dejan la lista (sólo si se creó).
      const propietario = negocio && usarDatos && delNegocio?.negocio;
      const creados = new Set(lista.map(llano));
      const hechas = (delNegocio?.memoria.ideas ?? []).filter((i) => i.estado === "por_hacer" && creados.has(llano(i.texto)));
      if (propietario && !importa) await Promise.all(hechas.map((i) => cambiar(propietario.id, { accion: "estadoIdea", id: i.id, estado: "hecha" }).catch(() => {})));
      router.push(r.proyectos.length === 1 ? `/proyectos/${r.proyectos[0]!.id}` : "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  function entradaTemas() {
    return (
      <div>
        <label className="etiqueta" htmlFor="temas">{lote ? t("tema") : t("pedidoLibre")}</label>
        {filas.length > 0 ? (
          <p className="campo text-sm text-tenue">{t("temasDeTabla", { n: filas.length })}</p>
        ) : (
          <textarea id="temas" className="campo min-h-36 max-sm:min-h-24" value={temas}
            onChange={(e) => {
              // Una tabla pegada aquí (con tabuladores, desde Excel o Sheets) va a la tabla.
              if (pareceTabla(e.target.value) && e.target.value.includes("\n")) {
                setTabla(e.target.value);
                setVerTabla(true);
              } else setTemas(e.target.value);
            }}
            placeholder={negocio && perfil ? `${[...propios, ...valoresPara(perfil, "nuevo-video").temas].slice(0, 2).join("\n")}` : t("placeholderTemas")} required={!filas.length} />
        )}
        {!filas.length && !importa && borrador.aviso}
        <p className="mt-1 text-xs text-tenue">{lista.length === 0 ? t("sinTemas") : t("cuantos", { n: lista.length })}</p>
        {!filas.length && !importa && (!lote || lista.length <= 1) && (
          <MejorarVideo idea={idea} enviando={enviando} objetivo={clip
            ? { tipo: "clip", formato, tomas }
            : { tipo: "narrado", formato, estilo: tEstilo(`${estilo}.nombre`) }} />
        )}
        {negocio && !filas.length && <AyudasTema propios={propios} temas={temas} setTemas={setTemas} plantilla={plantilla} importa={importa} />}
      </div>
    );
  }

  /** Quién presenta, a la vista: elegirlo está dentro de «Ajustes». */
  function presentadorElegido() {
    const a = !importa && lib?.avatares.find((x) => x.id === avatar);
    return a && (
      <div className="flex w-fit max-w-full items-center gap-3 rounded-[var(--radius-control)] border border-borde p-2 pr-3 text-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.retrato} alt="" className="size-10 shrink-0 rounded-lg object-cover object-top" />
        <span className="min-w-0 truncate">{t("presenta", { nombre: a.nombre })}</span>
        <button type="button" className="min-h-10 shrink-0 text-enlace underline" onClick={() => setAvatar(null)}>{t("quitarAvatar")}</button>
      </div>
    );
  }

  function opcionesAvatar() {
    return (
      !!lib?.avatares.length && !importa && (
        <fieldset className="space-y-2">
          <legend className="etiqueta">{t("avatar")}</legend>
          <ElegirPersona avatares={lib.avatares} valor={avatar} elegir={setAvatar} ninguno={t("sinAvatar")} />
          {avatar && (
            <div className="flex flex-wrap items-center gap-2 text-sm" role="radiogroup" aria-label={t("comoSale")}>
              <span className="text-xs text-tenue">{t("comoSaleCorto")}</span>
              {([["medio", t("medio")], ["completo", t("completo")]] as const).map(([id, nombre]) => (
                <button key={id} type="button" role="radio" aria-checked={cuerpo === id} onClick={() => setCuerpo(id)}
                  className="opcion">{nombre}</button>
              ))}
            </div>
          )}
          {avatar && cuerpo === "completo" && <p className="text-xs text-tenue">{t("cuerpoEntero")}</p>}
          {avatar && <p className="text-xs text-tenue">{t("avatarExplica")}</p>}
        </fieldset>
      )
    );
  }

  function opcionesEstilo() {
    return (
      !importa && (
        <fieldset className="space-y-2">
          <legend className="etiqueta">{t("queTanReal")}</legend>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t("queTanReal")}>
            {Object.values(ESTILOS_GENERACION).filter((d) => avanzado || d.id !== "3d" || estilo === "3d").map((d) => (
              <button key={d.id} type="button" role="radio" aria-checked={estilo === d.id} onClick={() => elegirEstilo(d.id)}
                className="opcion-tarjeta p-3">
                <span className="block text-sm font-medium">
                  {tEstilo(`${d.id}.nombre`)} · <span className="font-normal text-tenue">{tiempos.corto(d.id)}</span>
                  {d.recomendado && <span className="ml-1 rounded bg-cyan-900/60 px-1.5 py-0.5 text-xs font-normal text-cyan-200">{tComun("recomendado")}</span>}
                </span>
                <span className="block text-xs text-tenue">{tEstilo(`${d.id}.descripcion`)}</span>
                {avanzado && (
                  <dl className="mt-2 space-y-0.5 border-t border-borde pt-2 text-xs">
                    {(d.id !== estilo ? pasosDe(d.id, !!avatar) : d.id === "3d" ? pasosDe("3d", !!avatar, setup) : pasosDe(setup, !!avatar)).map((x) => (
                      <div key={x.paso} className="flex gap-1">
                        <dt className="shrink-0 text-tenue">{frase(x.paso)}:</dt>
                        <dd className="min-w-0">{frase(x.workflow)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </button>
            ))}
          </div>
          {avanzado && <PanelSetup setup={setup} preset={ESTILOS_GENERACION[estilo].setup} nombrePreset={tEstilo(`${estilo}.nombre`)} conAvatar={!!avatar} todo3d={estilo === "3d"} alCambiar={(valor) => { setEstilo(estilo); setSetup(valor); }}
            voz={<SelectorVozNuevo idioma={idiomaVoz} valor={voz} alCambiar={setVoz} etiqueta={t("voz")} />} />}
          <p className="text-xs text-tenue">{estilo === "3d" ? t("tiempo3d", { tiempo: tiempos.estimado("3d") }) : avatar ? t("conAvatarAcabado") : tiempos.estimado(setup)}</p>
        </fieldset>
      )
    );
  }

  function importacionMpt() {
    return (
      <details className="tarjeta p-3" open={importa || undefined}>
        <summary className="cursor-pointer text-sm">{t("otroPrograma")}</summary>
        <p className="mt-3 text-sm font-medium">{t("mpt")}</p>
        <p className="text-xs text-tenue">{t("mptSinTarjeta")}</p>
        <label className="etiqueta mt-2" htmlFor="mpt">{t("mptCodigo")}</label>
        <input id="mpt" className="campo font-mono" value={mptTaskId} onChange={(e) => setMpt(e.target.value)} placeholder="c721927b-353e-4dce-9bbb-8ce7d33ed5f2"
          aria-invalid={codigoMal || undefined} aria-describedby="mpt-ayuda" autoComplete="off" spellCheck={false} />
        <p id="mpt-ayuda" className={`mt-1 text-xs ${codigoMal ? "text-red-400" : "text-tenue"}`}>
          {codigoMal ? t("mptMal") : ""}
          {t("mptAyuda")}
        </p>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={rehacerVoz} onChange={(e) => setRehacerVoz(e.target.checked)} />
          {t("rehacerVoz")}
        </label>
      </details>
    );
  }

  function masOpciones() {
    return (
      <details className="tarjeta p-3" open={importa || verTabla || !!tabla || undefined}>
        <summary className="cursor-pointer text-sm font-medium">{t("ajustes")}</summary>
        <div className="mt-3 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset>
              <legend className="etiqueta">{t("forma")}</legend>
              <div className="flex flex-wrap gap-2">
                {(["9:16", "16:9", "1:1"] as const).map((f) => (
                  <label key={f} className="opcion">
                    <input type="radio" name="formato" value={f} checked={formato === f} onChange={() => setFormato(f)} className="sr-only" />
                    {tForma(`${f}.nombre`)} <span className="text-xs text-tenue">{f}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label className="etiqueta" htmlFor="plantilla">{t("estiloCanal")}</label>
              {!negocio ? <p className="text-sm text-tenue">{t("sinMarca")}</p> : <>
              <select id="plantilla" className="campo" value={plantilla} onChange={(e) => setPlantilla(e.target.value)}>
                {!plantilla && <option value="" disabled>{t("estiloCanal")}</option>}
                {[{ id: "tusMarcas" as const, filas: datos?.plantillas.filter((p) => p.negocio) }, { id: "otrosEstilos" as const, filas: datos?.plantillas.filter((p) => !p.negocio) }].map((g) => !!g.filas?.length && (
                  <optgroup key={g.id} label={t(g.id)}>{g.filas.map((p) => <option key={p.slug} value={p.slug}>{p.nombre}</option>)}</optgroup>
                ))}
              </select>
              <p className="mt-1 text-xs text-tenue">{datos?.plantillas.find((p) => p.slug === plantilla)?.datos.descripcion}</p>
              <a href={ruta("/negocios?nueva=1#estilos")} className="mt-1 inline-block text-xs text-cyan-300 underline">{t("creaTuyo")}</a>
              </>}
            </div>
          </div>
          {!negocio && !importa && <label className="flex gap-2 text-sm"><input type="checkbox" checked={porLinea} onChange={e => setPorLinea(e.target.checked)} />{t("porLinea")}</label>}
          {opcionesAvatar()}
          {opcionesEstilo()}
          {!importa && lista.length <= 1 && <>
            <ElegirElementos valor={elementos} cambiar={setElementos} nota={t("elementosNota")} />
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={revisar} onChange={(e) => setRevisar(e.target.checked)} /><span>{t("revisar")}<span className="block text-xs text-tenue">{t("revisarNota")}</span></span></label>
          </>}
          {/* Para quien instaló MoneyPrinterTurbo (UX-39): queda guardado en «Más opciones». */}
          {!importa && (
            <details className="rounded-lg border border-borde p-3" open={verTabla || !!tabla} onToggle={(e) => setVerTabla((e.target as HTMLDetailsElement).open)}>
              <summary className="cursor-pointer text-sm font-medium">{t("muchos")}</summary>
              <div className="mt-2"><TablaVideos texto={tabla} alCambiar={setTabla} /></div>
            </details>
          )}
          {(avanzado || importa) && (
            importacionMpt()
          )}
        </div>
      </details>
    );
  }

  function opcionesGuion() {
    return (
      !importa && (
        <div className="space-y-2">
          {negocio && <UsarDatos para="guion" plantilla={plantilla} usar={usarDatos} alCambiar={setUsarDatos} />}
          {/* En modo avanzado, los modelos de cada paso se eligen juntos en «Personalizar el setup». */}
          {!avanzado && <SelectorModelo tarea="guion" etiqueta={t("modeloGuion")} />}
          {!avanzado && <SelectorModelo tarea="imagen-video" etiqueta={t("modeloImagenes")} />}
          {!avanzado && !avatar && <SelectorVozNuevo idioma={idiomaVoz} valor={voz} alCambiar={setVoz} />}
        </div>
      )
    );
  }

  function botonEnviar() {
    return (
      <div className="space-y-1">
        {!plantilla && <a href={ruta("/negocios#estilos")} className="text-enlace underline">{t("creaTuyo")}</a>}
        <button className="boton boton-primario" disabled={enviando || !plantilla || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined}>
          {enviando ? t("creando") : clip ? (ensayo.plan ? tEnsayo("filmar") : t("crearClip")) : importa ? t("importar") : lista.length > 1 ? t("crearN", { n: lista.length }) : t("crear")}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltan} />
      </div>
    );
  }

  /** Lo que se va a crear según lo escrito, y cómo cambiarlo. */
  function planElegido() {
    if (decidirVoz) return (
      <fieldset className="flex flex-wrap gap-2">
        <legend className="etiqueta">{t("decidirVoz")}</legend>
        <button type="button" className="boton" onClick={() => setClipManual(false)}>{t("narrar")}</button>
        <button type="button" className="boton" onClick={() => setClipManual(true)}>{t("sinVoz")}</button>
      </fieldset>
    );
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-tenue">
        <span role="status">{clip ? t("planClip", { n: ensayo.segundos }) : t("planVideo", { estilo: tEstilo(`${estilo}.nombre`) })} · {formato}</span>
        {!lote && <button type="button" className="text-enlace underline" onClick={() => setClipManual(!clip)}>{clip ? t("narrar") : t("sinVoz")}</button>}
        {(manual || formaManual || duracionManual || clipManual !== undefined) && <button type="button" className="text-enlace underline" onClick={() => { setClipManual(undefined); setFormato(undefined); setTomas(undefined); ensayo.seleccionar(); setEstilo(undefined); setSetup(undefined); }}>{t("automatico")}</button>}
      </div>
    );
  }

  function opcionesVideo() {
    return (
      <>
        {clip ? <details className="tarjeta space-y-3 p-3">
          <summary className="cursor-pointer text-sm font-medium">{t("ajustes")}</summary>
          <AjustesClip formato={formato} tomas={tomas} setFormato={setFormato} setTomas={setTomas} ensayo={ensayo} />
        </details> : masOpciones()}
        {clip && <EnsayoEscena ensayo={ensayo} formato={formato as Formato} enviando={enviando} />}
        {!clip && opcionesGuion()}
        {necesitaGpu && !clip && (
          <AvisoTarjeta g={guarde}>
            {generador?.propio ? t("avisoPropio", { listo: generador.listo ? "si" : "no" }) : t("avisoGpu")}
          </AvisoTarjeta>
        )}
      </>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-5 max-lg:space-y-3">
      <ParaQuien negocio={negocio} nombre={perfil?.nombre} elegir={setNegocio} />
      {presentadorElegido()}
      {entradaTemas()}
      {!negocio && !importa && !filas.length && planElegido()}
      {!decidirVoz && opcionesVideo()}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!decidirVoz && clip && <ConfirmarDuracion segundos={sugerido.segundos} real={ensayo.segundos} />}
      {botonEnviar()}
    </form>
  );
}
