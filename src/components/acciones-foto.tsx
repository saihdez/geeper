"use client";
/**
 * Acciones listas (src/lib/acciones-foto.ts) en «Crear una imagen»: la galería de «Descubrir → Con tu foto» y el
 * formulario de la que se elige. El ejemplo de cada una es lo último que la persona hizo con ella.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ACCIONES_FOTO, faltaAccion, HERRAMIENTAS_FOTO, MAX_TEXTO_ACCION, TEMAS_ACCION, type AccionFoto, type IdAccion, type TemaAccion } from "@/lib/acciones-foto";
import type { ImagenGuardada } from "@/servicios/shady/imagenes-tipos";
import { Aviso } from "./comun";
import { AvisoModelos, ElegirImagen, pedirEstudio, subirImagen, urlImagen, useEstudio } from "./estudio-comun";
import { PincelZona } from "./pincel-zona";
import { usePaginado } from "./ventanas";

type Textos = { titulo: string; que: string; pista?: string; opciones?: Record<string, string> };
/** Los textos de una acción, como objeto: sus claves cambian de una a otra. */
function useTextosAccion() {
  const t = useTranslations("acciones");
  return (id: string) => t.raw(`lista.${id}` as never) as Textos;
}

/** En «Todas» se turnan los temas, para que la primera ventana muestre de todo. */
const MEZCLADAS = ACCIONES_FOTO.map((a) => ({ a, turno: ACCIONES_FOTO.filter((x) => x.tema === a.tema).indexOf(a) })).sort((x, y) => x.turno - y.turno).map((x) => x.a);

const llano = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

const DIBUJOS: Record<TemaAccion | "herramienta", React.ReactNode> = {
  producto: <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />,
  redes: <path d="M4 4h16v12H9l-5 4zM8 9h8M8 12h5" />,
  retratos: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c0-4 3-6 7-6s7 2 7 6" /></>,
  arreglar: <path d="M4 20 14.5 9.5M13 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 11l.7 1.3L21 13l-1.3.7L19 15l-.7-1.3L17 13l1.3-.7z" />,
  fiestas: <path d="M4 10h16v3H4zM6 13v8h12v-8M12 10v11M12 10c-4 0-5-5-2-5 1.500 0 2 2 2 5 0-3 .5-5 2-5 3 0 2 5-2 5" />,
  herramienta: <path d="M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4" />,
};

export function GaleriaAcciones({ foto, soltarFoto, hechas, abrir }: { foto: string | null; soltarFoto: () => void; hechas: ImagenGuardada[]; abrir: (id: IdAccion) => void }) {
  const t = useTranslations("acciones");
  const textos = useTextosAccion();
  const [tema, setTema] = useState<TemaAccion | null>(null);
  const [busca, setBusca] = useState("");
  const palabras = llano(busca).split(/\s+/).filter(Boolean);
  const coincide = (x: Textos) => {
    const todo = llano([x.titulo, x.que, ...Object.values(x.opciones ?? {})].join(" "));
    return palabras.every((p) => todo.includes(p));
  };
  const acciones = (tema ? ACCIONES_FOTO : MEZCLADAS).filter((a) => (!tema || a.tema === tema) && coincide(textos(a.id)));
  const herramientas = (Object.keys(HERRAMIENTAS_FOTO) as (keyof typeof HERRAMIENTAS_FOTO)[])
    .map((id) => ({ herramienta: id, ...HERRAMIENTAS_FOTO[id], titulo: t(`herramientas.${id}.titulo`), que: t(`herramientas.${id}.que`) }))
    .filter((h) => (!tema || tema === h.tema) && coincide(h));
  // Las que hacen un video van adelante; el resto de las herramientas, al final.
  const tarjetas = [...herramientas.slice(0, 1).filter((h) => h.herramienta === "productoVideo"), ...acciones, ...herramientas.filter((h) => h.herramienta !== "productoVideo")];
  const { pagina, botones } = usePaginado(tarjetas, [9, 6], `${tema}|${busca}`);
  const clase = "tarjeta group flex h-full w-full flex-col overflow-hidden text-left transition-colors duration-150 hover:bg-white/5";
  return (
    <div className="space-y-3">
      {foto && (
        <div className="tarjeta flex items-center gap-3 p-2 text-sm">
          {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
          <img src={urlImagen(foto, true)} alt={t("tuFoto")} className="size-14 rounded-lg object-cover" />
          <span className="flex-1">{t("conEsta")}</span>
          <button type="button" className="boton" onClick={soltarFoto}>{t("quitarFoto")}</button>
        </div>
      )}
      <input type="search" className="campo" value={busca} placeholder={t("buscar")} aria-label={t("buscar")} onChange={(e) => setBusca(e.target.value)} />
      <div role="group" aria-label={t("queHacer")} className="flex flex-wrap gap-1.5">
        {[null, ...TEMAS_ACCION].map((x) => (
          <button key={x ?? "todas"} type="button" aria-pressed={tema === x} onClick={() => setTema(x)} className={`pastilla-sutil ${tema === x ? "bg-white/15 text-white" : ""}`}>{x ? t(`temas.${x}`) : t("todas")}</button>
        ))}
      </div>
      {!tarjetas.length && <p className="text-sm text-tenue">{t("nada")}</p>}
      <ul className="grid list-none grid-cols-2 gap-2 p-0 md:grid-cols-3">
        {pagina.map((x) => {
          if ("herramienta" in x) return (
            <li key={x.herramienta}><Link href={x.foto && foto ? `${x.ruta}&foto=${foto}` : x.ruta} className={clase}><Cara dibujo="herramienta" titulo={x.titulo} que={x.que} /></Link></li>
          );
          const { titulo, que } = textos(x.id);
          return (
            <li key={x.id}>
              <button type="button" className={clase} onClick={() => abrir(x.id)}>
                <Cara dibujo={x.tema} titulo={titulo} que={que} ejemplo={hechas.find((h) => h.accion === x.id)} />
              </button>
            </li>
          );
        })}
      </ul>
      {botones}
    </div>
  );
}

function Cara({ dibujo, titulo, que, ejemplo }: { dibujo: keyof typeof DIBUJOS; titulo: string; que: string; ejemplo?: ImagenGuardada }) {
  const t = useTranslations("acciones");
  const imagenes = ejemplo ? [ejemplo.origen, ejemplo.token].filter((x): x is string => !!x) : [];
  return (
    <>
      {imagenes.length > 0 ? (
        <span className="flex h-20 w-full gap-px bg-fondo lg:h-24" title={t("tuEjemplo")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- miniaturas locales */}
          {imagenes.map((token) => <img key={token} src={urlImagen(token, true)} alt="" loading="lazy" className="h-full min-w-0 flex-1 object-cover" />)}
        </span>
      ) : null}
      <span className="flex gap-2.5 p-3">
        <svg viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0 text-tenue group-hover:text-white" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{DIBUJOS[dibujo]}</svg>
        <span className="min-w-0">
          <span className="block text-sm font-medium">{titulo}</span>
          <span className="mt-0.5 block text-xs text-tenue max-sm:line-clamp-2">{que}</span>
        </span>
      </span>
    </>
  );
}

/** Las fotos con las que se va a trabajar; en las acciones de zona, la foto sobre la que se pinta. */
function FotosElegidas({ accion: a, fotos, sacar, alPintar }: { accion: AccionFoto; fotos: string[]; sacar: (token: string) => void; alPintar: (mascara: (() => Promise<Blob>) | null) => void }) {
  const t = useTranslations("acciones");
  if (a.modo === "zona") return (
    <PincelZona key={fotos[0]} url={urlImagen(fotos[0]!)} alt={t("tuFoto")} alCambiar={alPintar}>
      <button type="button" className="boton" onClick={() => sacar(fotos[0]!)}>{t("quitarFoto")}</button>
    </PincelZona>
  );
  return (
    <ul className="flex list-none flex-wrap gap-2 p-0">
      {fotos.map((token) => (
        <li key={token} className="space-y-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
          <img src={urlImagen(token, true)} alt={t("tuFoto")} className="h-28 w-auto max-w-full rounded-[10px] border border-borde object-contain" />
          <button type="button" className="text-xs text-acento underline" onClick={() => sacar(token)}>{a.fotos[1] === 1 ? t("quitarFoto") : t("sacar")}</button>
        </li>
      ))}
    </ul>
  );
}

export function FormAccionFoto({ accion: a, foto, cerrar, alPedir }: { accion: AccionFoto & { id: IdAccion }; foto: string | null; cerrar: () => void; alPedir: (trabajo: string) => void }) {
  const t = useTranslations("acciones");
  const textos = useTextosAccion()(a.id);
  const { datos } = useEstudio("acciones");
  const [fotos, setFotos] = useState<string[]>(foto ? [foto] : []);
  const claves = Object.keys(a.opciones ?? {});
  const [opcion, setOpcion] = useState(claves[0]);
  const [texto, setTexto] = useState("");
  const [cantidad, setCantidad] = useState<1 | 2>(1);
  const [mascara, setMascara] = useState<(() => Promise<Blob>) | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const falta = faltaAccion(a, { fotos: fotos.length, texto, zona: !!mascara });

  const poner = (token: string) => setFotos((f) => (a.fotos[1] === 1 ? [token] : f.includes(token) ? f.filter((x) => x !== token) : [...f, token].slice(0, a.fotos[1])));
  const sacar = (token: string) => { setFotos((f) => f.filter((x) => x !== token)); setMascara(null); };

  async function hacer() {
    if (falta || enviando) return;
    setEnviando(true);
    setFallo(null);
    try {
      const zona = mascara && a.modo === "zona" ? (await subirImagen(await mascara(), "zona.png", true)).token : undefined;
      const variante = opcion && textos.opciones?.[opcion];
      const que = [textos.titulo, variante, texto.trim()].filter(Boolean).join(" · ").slice(0, 200);
      alPedir(await pedirEstudio({ herramienta: "acciones", accion: a.id, fotos, texto, opcion, mascara: zona, cantidad, que }));
    } catch (e) {
      setFallo((e as Error).message);
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta space-y-3 p-3 sm:p-4" onSubmit={(e) => { e.preventDefault(); void hacer(); }}>
      <button type="button" className="text-sm text-acento underline" onClick={cerrar}>← {t("volver")}</button>
      <div>
        <h2 className="text-lg font-semibold">{textos.titulo}</h2>
        <p className="text-sm text-tenue">{textos.que}</p>
      </div>
      {fotos.length > 0 && <FotosElegidas accion={a} fotos={fotos} sacar={sacar} alPintar={(m) => setMascara(() => m)} />}
      {fotos.length < a.fotos[1] && <ElegirImagen titulo={a.fotos[1] > 1 ? t("tusFotos") : t("tuFoto")} elegidas={fotos} alElegir={(img) => poner(img.token)} />}
      {claves.length > 0 && (
        <fieldset className="space-y-1.5 border-0 p-0">
          <legend className="text-sm font-medium">{a.modo === "ampliar" ? t("forma") : t("opcion")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {claves.map((k) => <button key={k} type="button" aria-pressed={opcion === k} onClick={() => setOpcion(k)} className={`pastilla-sutil ${opcion === k ? "bg-white/15 text-white" : ""}`}>{textos.opciones?.[k]}</button>)}
          </div>
        </fieldset>
      )}
      {a.texto && (
        <label className="block text-sm font-medium">{a.texto === "obligatorio" ? t("frase") : t("detalle")}
          <input className="campo mt-1" maxLength={MAX_TEXTO_ACCION} value={texto} placeholder={textos.pista} onChange={(e) => setTexto(e.target.value)} />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-tenue">{t("cuantas")}
          <select className="campo w-auto py-1" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value) as 1 | 2)}>
            <option value={1}>1</option><option value={2}>2</option>
          </select>
        </label>
        <button type="submit" className="boton boton-primario ml-auto" disabled={!!falta || enviando || datos?.listo.wan2gp === false}>{enviando ? t("enviando") : t("hacer")}</button>
      </div>
      {falta && <p className="text-xs text-tenue">{t(`falta.${falta}`)}</p>}
      <AvisoModelos listo={datos?.listo} cual="retoque" />
      {a.personaIA && <p className="text-xs text-amber-200">{t("avisoPersona")}</p>}
      <p className="text-xs text-tenue">{t("tarda")}{a.tema === "retratos" ? ` ${t("avisoRostro")}` : ""}</p>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </form>
  );
}
