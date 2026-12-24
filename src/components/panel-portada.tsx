"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { Aviso, archivo, postJson, useSondeo } from "./comun";
import { ruta } from "@/lib/web";
import { UsarDatos } from "./usar-datos";
import { Icono } from "./iconos-secciones";

interface Opcion {
  archivo: string;
  titulo: string;
  escena: number;
  version: number;
  creada: string;
  estilo: string;
  avisos: string[];
  achicados: Record<string, number>;
  desbordan: string[];
  revision?: Revision;
}
interface Revision {
  veredicto: "lista" | "mejorable" | "cambiar";
  avisos: { id: string; nivel: "justo" | "mal"; texto: string }[];
  bien: string[];
  medidas: { anchoChica: number; letraChica: number | null; contraste: number | null };
}
interface Propuesta { titulos: string[]; fuente: "ia" | "sugeridos"; motivo?: string; aviso?: string }
interface Estado {
  elegida: Opcion | null;
  opciones: Opcion[];
  titulos: Propuesta | null;
  escenas: { escena: number; miniatura: string; cara: boolean }[];
  estilos: { id: string; nombre: string; descripcion: string }[];
  estilo: string;
  disenoPropio: boolean;
  herramienta: boolean;
}

/** Avisos de una opción, en palabras simples. */
function avisosDe(o: Opcion, t: (clave: "tituloMuyLargo" | "letraFalta", valores?: { fuente: string }) => string): string[] {
  const out: string[] = [];
  // Con revisión, el título que no entra ya va en sus avisos.
  if (o.desbordan.length && !o.revision) out.push(t("tituloMuyLargo"));
  for (const a of o.avisos) {
    const fuente = /font family `([^`]+)`/i.exec(a);
    out.push(fuente ? t("letraFalta", { fuente: fuente[1]! }) : a);
  }
  return out;
}

/** Más palabras que esto ya no se leen de un vistazo (igual que la revisión). */
const PALABRAS_MAX = 6;
const contarPalabras = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/**
 * Imagen que se propone de entrada: la primera con una cara desde el 30 % del video (las portadas con
 * una cara se miran más), si no, cualquiera con cara, si no, la del 30 %.
 */
export function escenaInicial(escenas: { escena: number; cara: boolean }[]): number {
  if (!escenas.length) return 0;
  const desde = Math.floor(escenas.length * 0.3);
  const conCara = escenas.slice(desde).find((x) => x.cara) ?? escenas.find((x) => x.cara);
  return conCara?.escena ?? escenas[desde]!.escena;
}

/** Índice de la opción que conviene: la de mejor veredicto; a igualdad, la de más contraste y letra más grande. */
export function opcionRecomendada(opciones: { revision?: Revision }[]): number | null {
  const peso = { lista: 0, mejorable: 1, cambiar: 2 } as const;
  let mejor: number | null = null;
  opciones.forEach((o, i) => {
    if (!o.revision) return;
    if (mejor === null) {
      mejor = i;
      return;
    }
    const a = o.revision, b = opciones[mejor]!.revision!;
    const dif = peso[a.veredicto] - peso[b.veredicto] || (b.medidas.contraste ?? 0) - (a.medidas.contraste ?? 0) || (b.medidas.letraChica ?? 0) - (a.medidas.letraChica ?? 0);
    if (dif < 0) mejor = i;
  });
  // Si todas conviene cambiarlas, no hay nada que recomendar.
  return mejor !== null && opciones[mejor]!.revision!.veredicto !== "cambiar" ? mejor : null;
}

const VEREDICTO = {
  lista: { clase: "text-emerald-400", icono: "✓" },
  mejorable: { clase: "text-amber-300", icono: "!" },
  cambiar: { clase: "text-red-400", icono: "✕" },
} as const;

/**
 * Lo que dice la revisión medida de una opción, y la portada al tamaño chico en que la ve mucha gente
 * (la columna de al lado en YouTube, el estante de Shorts en el celular).
 */
function RevisionOpcion({ o, alt, arreglos }: {
  o: Opcion;
  alt: string;
  /** Arreglos de un clic: acortar el título (lleva al campo) y probar un diseño que siempre se lee. */
  arreglos: { acortar?: () => void; banda?: () => void; plantillas?: boolean; ocupado: boolean };
}) {
  const t = useTranslations("paneles.portada");
  const fr = useFraseServidor();
  const r = o.revision;
  if (!r) return null;
  const v = VEREDICTO[r.veredicto];
  const ids = new Set(r.avisos.map((a) => a.id));
  const largo = ids.has("letra-chica") || ids.has("muchas-palabras") || ids.has("no-entra");
  return (
    <div className="space-y-1 text-xs">
      <p className={`font-medium ${v.clase}`}><span aria-hidden>{v.icono}</span> {t(`veredicto.${r.veredicto}`)}</p>
      {r.avisos.map((a) => <p key={a.id} className={a.nivel === "mal" ? "text-red-300" : "text-amber-300"}>{fr(a.texto)}</p>)}
      {(largo || ids.has("contraste") || ids.has("reloj")) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {largo && arreglos.acortar && <button type="button" className="boton text-xs" disabled={arreglos.ocupado} onClick={arreglos.acortar}>{t("acortar")}</button>}
          {ids.has("contraste") && arreglos.banda && <button type="button" className="boton text-xs" disabled={arreglos.ocupado} onClick={arreglos.banda}>{t("probarBanda")}</button>}
          {(ids.has("reloj") || (ids.has("contraste") && !arreglos.banda)) && arreglos.plantillas && <a className="boton text-xs" href={ruta("/negocios#paso-imagen")}>{t("cambiarDiseno")}</a>}
        </div>
      )}
      {r.bien[0] && <p className="text-tenue"><span aria-hidden className="text-emerald-400">✓</span> {fr(r.bien[0])}</p>}
      <div className="flex items-center gap-2 pt-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- archivo local servido por /api/archivos */}
        <img src={archivo(o.archivo)} alt={t("vistaChica", { alt })} style={{ width: r.medidas.anchoChica }} className="shrink-0 rounded" />
        <span className="text-tenue">{t("asiSeVe")}</span>
      </div>
    </div>
  );
}

/**
 * Portada del video en 3 pasos: elegir la imagen (una por escena), elegir hasta 3 títulos (la IA local
 * propone) y crear las portadas para quedarse con una. Se compone con PhotoCraft, en un segundo.
 */
export function PanelPortada({ proyectoId, nombre, version, vertical, alDia = (n) => n === version }: {
  proyectoId: string; nombre: string; version: number; vertical: boolean;
  /** UX-21: si la versión de la portada tiene el mismo contenido que la actual (por hash). */
  alDia?: (version: number) => boolean;
}) {
  const t = useTranslations("paneles.portada");
  const fr = useFraseServidor();
  const { datos: e, recargar } = useSondeo<Estado>(`/api/proyectos/${proyectoId}/portada`, 120_000);
  const [escena, setEscena] = useState<number | null>(null);
  const [titulos, setTitulos] = useState<string[] | null>(null);
  const [estilo, setEstilo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"titulos" | "crear" | "elegir" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [usarDatos, setUsarDatos] = useState(true);
  const pedidoAuto = useRef(false);

  const escenaSel = escena ?? e?.elegida?.escena ?? e?.opciones[0]?.escena ?? (e ? escenaInicial(e.escenas) : 0);
  const campoTitulo = useRef<(HTMLInputElement | null)[]>([]);
  const estiloSel = estilo ?? e?.estilo ?? "abajo";
  const lista = titulos ?? (e?.titulos?.titulos.length ? e.titulos.titulos : [nombre]);
  const campos = [...lista, "", "", ""].slice(0, 3);

  async function proponer() {
    setOcupado("titulos");
    setError(null);
    try {
      const r = await postJson<Propuesta>(`/api/proyectos/${proyectoId}/portada`, { accion: "titulos", usarDatos });
      setTitulos([...r.titulos]);
      setNota(r.fuente === "ia" ? (r.aviso ?? t("iaPropuso")) : t("sinIa", { motivo: r.motivo ?? "" }));
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setOcupado(null);
    }
  }

  // La primera vez, la IA propone títulos sola (si no hay propuesta guardada).
  useEffect(() => {
    if (!e || pedidoAuto.current) return;
    pedidoAuto.current = true;
    // Fuera del efecto (setTimeout): proponer() cambia estado. Sin limpiar: en modo estricto se cancelaría.
    if (!e.titulos && !e.opciones.length && !e.elegida) setTimeout(() => void proponer(), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo una vez, cuando llegan los datos
  }, [e]);

  async function crear(otroEstilo?: string) {
    const validos = campos.map((x) => x.trim()).filter(Boolean);
    if (!validos.length) {
      setError(t("escribeUno"));
      return;
    }
    setOcupado("crear");
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/portada`, { accion: "crear", titulos: validos, escena: escenaSel, ...(e?.disenoPropio ? {} : { estilo: otroEstilo ?? estiloSel }) });
      if (otroEstilo) setEstilo(otroEstilo);
      await recargar();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setOcupado(null);
    }
  }

  async function elegir(indice: number) {
    setOcupado("elegir");
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/portada`, { accion: "elegir", indice });
      await recargar();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setOcupado(null);
    }
  }

  /** Lleva al campo de ese título (o al primero) y lo deja seleccionado para escribir uno más corto. */
  function irAlTitulo(titulo: string) {
    const i = Math.max(0, campos.findIndex((x) => x.trim() === titulo.trim()));
    const el = campoTitulo.current[i];
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus();
    el?.select();
    setNota(t("escribeCorto"));
  }

  if (!e) return null;
  const recomendada = opcionRecomendada(e.opciones);

  function portadaElegida(e: Estado) {
    return (
      e.elegida && (
        <div className="flex flex-wrap items-start gap-4 rounded border border-emerald-700/50 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- archivo local servido por /api/archivos */}
          <img src={`${archivo(e.elegida.archivo)}?v=${encodeURIComponent(e.elegida.creada)}`} alt={t("elegidaAlt", { titulo: e.elegida.titulo })} className={vertical ? "h-56 rounded" : "w-72 rounded"} />
          <div className="space-y-2 text-sm">
            <p><span aria-hidden className="text-emerald-400">✓</span> {t.rich("esLaPortada", { b: (c) => <strong>{c}</strong> })}</p>
            {!alDia(e.elegida.version) && <p className="text-amber-300">{t("cambioVideo")}</p>}
            <a className="boton inline-block" href={archivo(e.elegida.archivo, true)}>{t("descargar")}</a>
          </div>
        </div>
      )
    );
  }

  function seleccionEscena(e: Estado) {
    return (
      <div className="space-y-2">
        <h3 className="text-sm font-medium">{t("paso1")}</h3>
        {e.escenas.length === 0 ? (
          <p className="text-sm text-tenue">{t("imagenesCuando")}</p>
        ) : (
          <>
          {e.escenas.some((s) => s.cara) && <p className="text-xs text-tenue">{t("caraAyuda")}</p>}
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label={t("imagenPortada")}>
            {e.escenas.map((s) => (
              <button
                key={s.escena}
                type="button"
                role="radio"
                aria-checked={s.escena === escenaSel}
                aria-label={t("escenaAria", { n: s.escena + 1, cara: s.cara ? t("conCara") : "" })}
                onClick={() => setEscena(s.escena)}
                className={`relative shrink-0 overflow-hidden rounded border-2 ${s.escena === escenaSel ? "border-sky-400" : "border-transparent opacity-80 hover:opacity-100"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
                <img src={s.miniatura} alt="" className={vertical ? "h-28" : "h-20"} loading="lazy" />
                <span className="absolute bottom-0 left-0 bg-black/70 px-1 text-xs">{s.escena + 1}</span>
                {s.cara && <span aria-hidden className="absolute right-0 top-0 bg-black/70 p-0.5 text-white"><Icono ruta="cara" className="size-4" /></span>}
              </button>
            ))}
          </div>
          </>
        )}
      </div>
    );
  }

  function edicionTitulos() {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{t("paso2")}</h3>
          <SelectorModelo tarea="titulos" />
          <button type="button" className="boton" disabled={!!ocupado} onClick={() => void proponer()}>
            {ocupado === "titulos" ? t("pensando") : t("otrosIa")}
          </button>
        </div>
        <UsarDatos para="ganchos" proyecto={proyectoId} usar={usarDatos} alCambiar={setUsarDatos} />
        {nota && <p className="text-xs text-tenue">{nota}</p>}
        <div className="grid gap-2">
          {campos.map((texto, i) => {
            const n = contarPalabras(texto);
            return (
            <div key={i} className="space-y-0.5">
            <input
              ref={(el) => { campoTitulo.current[i] = el; }}
              className="campo w-full"
              aria-label={t("tituloN", { n: i + 1 })}
              placeholder={i === 0 ? t("tituloPlaceholder") : t("otroTitulo")}
              value={texto}
              maxLength={90}
              onChange={(ev) => {
                const n = [...campos];
                n[i] = ev.target.value;
                setTitulos(n);
              }}
            />
            {n > 0 && (
              <p className={`text-xs ${n > PALABRAS_MAX ? "text-amber-300" : "text-tenue"}`}>
                {t("palabras", { n, largo: n > PALABRAS_MAX ? t("palabrasLargo") : " ✓" })}
              </p>
            )}
            </div>
            );
          })}
        </div>
        <p className="text-xs text-tenue">{t("seLeen")}</p>
      </div>
    );
  }

  function seleccionEstilo(e: Estado) {
    return (
      <div className="space-y-2">
        <h3 className="text-sm font-medium">{t("paso3")}</h3>
        {e.disenoPropio ? (
          <p className="text-sm text-tenue">{t("disenoPropio")}</p>
        ) : (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("disenoAria")}>
            {e.estilos.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={s.id === estiloSel}
                onClick={() => setEstilo(s.id)}
                title={fr(s.descripcion)}
                className={`rounded border px-3 py-2 text-left text-sm ${s.id === estiloSel ? "border-sky-400 bg-sky-400/10" : "border-borde"}`}
              >
                <span className="block font-medium">{fr(s.nombre)}</span>
                <span className="block text-xs text-tenue">{fr(s.descripcion)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  function opcionesPortada(e: Estado) {
    return (
      e.opciones.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("favorita")}</h3>
          <div className={`grid gap-3 ${vertical ? "grid-cols-2 sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
            {e.opciones.map((o, i) => {
              const esElegida = !!e.elegida && e.elegida.titulo === o.titulo && e.elegida.escena === o.escena && e.elegida.estilo === o.estilo;
              return (
                <figure key={o.archivo} className={`space-y-2 rounded border p-2 ${esElegida ? "border-emerald-500" : i === recomendada ? "border-sky-400" : "border-borde"}`}>
                  {i === recomendada && e.opciones.length > 1 && <p className="text-xs font-medium text-sky-300">{t("recomendamos")}</p>}
                  {/* eslint-disable-next-line @next/next/no-img-element -- archivo local servido por /api/archivos */}
                  <img src={archivo(o.archivo)} alt={t("opcion", { n: i + 1, titulo: o.titulo })} className={vertical ? "mx-auto max-h-96 rounded" : "w-full rounded"} />
                  <RevisionOpcion
                    o={o}
                    alt={t("opcion", { n: i + 1, titulo: o.titulo })}
                    arreglos={{
                      ocupado: !!ocupado,
                      acortar: () => irAlTitulo(o.titulo),
                      banda: e.disenoPropio || o.estilo === "banda" ? undefined : () => void crear("banda"),
                      plantillas: e.disenoPropio,
                    }}
                  />
                  {avisosDe(o, t).map((a) => <p key={a} className="text-xs text-amber-300">{a}</p>)}
                  {o.achicados.titulo && !o.desbordan.length && <p className="text-xs text-tenue">{t("letraAchicada")}</p>}
                  <button type="button" className={`boton w-full ${esElegida ? "" : "boton-primario"}`} disabled={!!ocupado || esElegida} onClick={() => void elegir(i)}>
                    {esElegida ? t("elegida") : t("usarEsta")}
                  </button>
                </figure>
              );
            })}
          </div>
        </div>
      )
    );
  }

  return (
    <section id="portada" className="tarjeta scroll-mt-4 space-y-5 p-4" aria-labelledby="titulo-portada">
      <div>
        <h2 id="titulo-portada" className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("intro")}</p>
      </div>

      {!e.herramienta && (
        <Aviso tipo="alerta">
          {t.rich("faltaHerramienta", { a: (c) => <a className="underline" href={ruta("/sistema")}>{c}</a> })}
        </Aviso>
      )}

      {portadaElegida(e)}

      {seleccionEscena(e)}

      {edicionTitulos()}

      {seleccionEstilo(e)}

      <button type="button" className="boton boton-primario" disabled={!!ocupado || !e.herramienta || e.escenas.length === 0} onClick={() => void crear()}>
        {ocupado === "crear" ? t("creando") : t("crear")}
      </button>
      {error && <Aviso tipo="error">{error}</Aviso>}

      {opcionesPortada(e)}
    </section>
  );
}

