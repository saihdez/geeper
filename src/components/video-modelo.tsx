"use client";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { OpcionesVideoModelo } from "@/servicios/video-modelo";
import type { AvatarV } from "./avatares";
import { Aviso, Barra, postJson, useSondeo } from "./comun";
import { ElegirPersona } from "./elegir-persona";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;

type Pedido = OpcionesVideoModelo["porDefecto"];
/** Los retratos pedidos y cómo era la persona al pedirlos: si eso cambia, dejan de valer. */
type Vistas = { propuesta: string; trabajo: string; aspecto: Pick<Pedido, "genero" | "tema" | "estilo" | "rasgos">; toma?: number };

// En el navegador, para no perder los retratos (tardan minutos) al salir de la página.
const CLAVE = "geeper-video-modelo";
function leerVistas(): Vistas | null {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Vistas | null;
  } catch {
    return null;
  }
}

/** «Video de modelo»: todo viene elegido; un botón lo hace entero, y antes se puede elegir a la persona. */
export function PaginaVideoModelo() {
  const titulo = useTranslations("destinos")("videoModelo.titulo");
  const t = useTranslations("comun");
  // Sin `recordar`: el formulario arranca con estos datos, y unos de una versión anterior lo rompen.
  const { datos, error } = useSondeo<OpcionesVideoModelo>("/api/video-modelo", 60_000);
  return (
    <div className="max-w-3xl space-y-3">
      <h1 className="titulo-pagina">{titulo}</h1>
      {datos ? <FormVideoModelo opciones={datos} /> : error ? <Aviso tipo="error">{error}</Aviso> : <p className="text-tenue">{t("cargando")}</p>}
    </div>
  );
}

function FormVideoModelo({ opciones }: { opciones: OpcionesVideoModelo }) {
  const { elegidas } = opciones;
  const t = useTranslations("videoModelo");
  const tForma = useTranslations("formas");
  const router = useRouter();
  const [vistas, setVistas] = useState(leerVistas);
  const [pedido, setPedido] = useState<Pedido>({ ...opciones.porDefecto, ...vistas?.aspecto });
  // «Video de modelo» en su tarjeta (avatares.tsx) lo trae elegido.
  const [avatar, setAvatar] = useState(useSearchParams().get("avatar"));
  const { datos: lib } = useSondeo<{ avatares: AvatarV[] }>("/api/avatares", 15_000);
  const personas = lib?.avatares.filter((a) => a.posa) ?? [];
  const persona = personas.find((a) => a.id === avatar);
  const [pidiendo, setPidiendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cambiar = (x: Partial<typeof pedido>) => setPedido((p) => ({ ...p, ...x }));
  const modelo = opciones.modelos.find((m) => m.id === pedido.modelo);

  const clave = (a: Vistas["aspecto"]) => JSON.stringify([a.genero, a.tema, a.estilo, ...opciones.rasgos.map((r) => a.rasgos[r.id] ?? "")]);
  const vigentes = vistas && clave(vistas.aspecto) === clave(pedido) ? vistas : null;

  function guardarVistas(v: Vistas) {
    setVistas(v);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(v));
    } catch {
      /* sin sitio para guardar: sólo se pierden al salir */
    }
  }

  async function verOpciones(otras: Vistas | null) {
    setPidiendo(true);
    setError(null);
    try {
      if (otras) {
        const r = await postJson<{ trabajo: string }>("/api/avatares/propuestas", { accion: "otras", propuesta: otras.propuesta });
        guardarVistas({ ...otras, trabajo: r.trabajo });
      } else {
        const { genero, tema, estilo, rasgos } = pedido;
        const r = await postJson<{ propuesta: string; trabajo: string }>("/api/video-modelo/opciones", pedido);
        // Los que se estaban haciendo con lo anterior ya no sirven: no ocupan la tarjeta.
        if (vistas) await postJson(`/api/trabajos/${vistas.trabajo}`, { accion: "cancelar" }).catch(() => {});
        guardarVistas({ ...r, aspecto: { genero, tema, estilo, rasgos } });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setPidiendo(false);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/video-modelo", { ...pedido, avatar: (lib ? persona?.id : avatar) ?? undefined, elegida: vigentes?.toma ? { propuesta: vigentes.propuesta, toma: vigentes.toma } : undefined });
      router.push(`/proyectos/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5">
      <p className="text-sm text-tenue">{t("intro", { n: elegidas })}</p>
      <section className="tarjeta space-y-5 p-4" aria-labelledby="persona-modelo">
        <h2 id="persona-modelo" className="font-medium">{t("persona")}</h2>
        {personas.length > 0 && (
          <fieldset>
            <legend className="etiqueta">{t("tusPersonas")}</legend>
            <ElegirPersona avatares={personas} valor={persona?.id ?? null} elegir={setAvatar} ninguno={t("personaNueva")} />
          </fieldset>
        )}
        {!persona && <Pastillas nombre="genero" titulo={t("genero")} valor={pedido.genero} opciones={opciones.generos.map((g) => [g, t(`generos.${g}`)])} elegir={(genero) => cambiar({ genero })} />}
        <Pastillas nombre="tema" titulo={t("tema")} valor={pedido.tema} opciones={opciones.temas.map((x) => [x, t(`temas.${x}`)])} elegir={(tema) => cambiar({ tema })} />
        {persona ? <p className="text-sm text-tenue">{t("conPersonaNota")}</p> : (<>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2">
            <label className="etiqueta" htmlFor="modelo-estilo">{t("estilo")}</label>
            <select id="modelo-estilo" className="campo" value={pedido.estilo} onChange={(e) => cambiar({ estilo: e.target.value as typeof pedido.estilo })}>
              {opciones.estilos.map((x) => <option key={x.id} value={x.id}>{x.id === opciones.porDefecto.estilo ? t("recomendado", { nombre: x.nombre }) : x.nombre}</option>)}
            </select>
          </div>
          {opciones.rasgos.map(({ id, valores }) => (
            <div key={id} className="min-w-0">
              <label className="etiqueta" htmlFor={`modelo-${id}`}>{t(`rasgos.${id}.titulo`)}</label>
              <select id={`modelo-${id}`} className="campo" value={pedido.rasgos[id] ?? ""} onChange={(e) => cambiar({ rasgos: { ...pedido.rasgos, [id]: e.target.value || undefined } })}>
                <option value="">{t("cualquiera")}</option>
                {valores.map((v) => <option key={v} value={v}>{t(`rasgos.${id}.${v}` as "rasgos.edad.veintes")}</option>)}
              </select>
            </div>
          ))}
        </div>
        {vigentes ? (
          <Retratos vistas={vigentes} pidiendo={pidiendo} elegir={(toma) => guardarVistas({ ...vigentes, toma })} pedirMas={(otras) => void verOpciones(otras ? vigentes : null)} />
        ) : (
          <div className="space-y-2">
            {vistas && <p className="text-sm">{t("cambiaste")}</p>}
            <button type="button" className="boton" disabled={pidiendo} onClick={() => void verOpciones(null)}>{pidiendo ? t("pidiendo") : t("verOpciones")}</button>
            <p className="text-sm text-tenue">{t("opcionesNota")}</p>
          </div>
        )}
        </>)}
      </section>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="space-y-2">
        <button className="boton boton-primario" disabled={enviando}>{enviando ? t("creando") : t("crear")}</button>
        <p className="text-sm">{persona ? t("conPersona", { nombre: persona.nombre }) : vigentes?.toma ? t("conElegida", { n: vigentes.toma }) : t("sinElegida")}</p>
        <p className="text-sm text-tenue">{t("tarda", { min: 15 + pedido.imagenes + elegidas * ((modelo?.minutos ?? 0) + 1) })}</p>
      </div>
      <section className="tarjeta space-y-5 p-4" aria-labelledby="ajustes-modelo">
        <h2 id="ajustes-modelo" className="font-medium">{t("ajustes")}</h2>
        <Pastillas nombre="formato" titulo={t("forma")} valor={pedido.formato} opciones={FORMATOS.map((f) => [f, `${tForma(`${f}.nombre`)} ${f}`])} elegir={(formato) => cambiar({ formato })} />
        <Pastillas nombre="imagenes" titulo={t("imagenes")} valor={pedido.imagenes} opciones={opciones.cantidades.map((n) => [n, String(n)])} elegir={(imagenes) => cambiar({ imagenes })} />
        <div>
          <label className="etiqueta" htmlFor="modelo-animacion">{t("modelo")}</label>
          <select id="modelo-animacion" className="campo" value={pedido.modelo} onChange={(e) => cambiar({ modelo: e.target.value })} aria-describedby="modelo-animacion-nota">
            {opciones.modelos.map((x) => <option key={x.id} value={x.id}>{x.id === opciones.porDefecto.modelo ? t("recomendado", { nombre: x.nombre }) : x.nombre}</option>)}
          </select>
          <p id="modelo-animacion-nota" className="mt-1 text-xs text-tenue">{modelo?.descripcion}</p>
        </div>
      </section>
    </form>
  );
}

type Avance = { estado: string; etapa: string; progreso: number; tomas: { numero: number; url: string }[] };
const enCurso = (a: Avance) => a.estado === "pendiente" || a.estado === "corriendo";

/** Los retratos a medida que salen, para tocar el que más guste. */
function Retratos({ vistas, pidiendo, elegir, pedirMas }: { vistas: Vistas; pidiendo: boolean; elegir: (toma: number) => void; pedirMas: (otras: boolean) => void }) {
  const t = useTranslations("videoModelo");
  const { datos, error } = useSondeo<Avance>(`/api/avatares/propuestas?propuesta=${vistas.propuesta}&trabajo=${vistas.trabajo}`, (d) => (d && !enCurso(d) ? 60_000 : 3000), ["trabajos"]);
  const haciendo = datos !== null && enCurso(datos);
  return (
    <div className="space-y-3">
      {error && !datos && <Aviso tipo="error">{error}</Aviso>}
      {haciendo && (
        <div className="space-y-1">
          <p role="status" className="text-sm">{datos.estado === "pendiente" ? t("enFila") : datos.etapa || t("dibujando")}</p>
          <Barra valor={datos.progreso} />
        </div>
      )}
      {datos && !haciendo && datos.estado !== "hecho" && <Aviso tipo="error">{t("sinOpciones")}</Aviso>}
      {datos && datos.tomas.length > 0 && (
        <fieldset>
          <legend className="etiqueta">{t("toca")}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {datos.tomas.map(({ numero, url }) => (
              <label key={numero} className="opcion-tarjeta overflow-hidden has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
                <input type="radio" name="retrato" checked={vistas.toma === numero} onChange={() => elegir(numero)} className="sr-only" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={t("opcion", { n: numero })} className="aspect-[832/1216] w-full object-cover" />
                <span aria-hidden className="block px-2 py-1.5 text-sm">{t("opcion", { n: numero })}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <button type="button" className="boton" disabled={pidiendo || haciendo || (!datos && !error)} onClick={() => pedirMas(datos !== null)}>
        {pidiendo ? t("pidiendo") : datos || !error ? t("verOtras") : t("verOpciones")}
      </button>
    </div>
  );
}

export function Pastillas<T extends string | number>({ nombre, titulo, valor, opciones, elegir }: {
  nombre: string; titulo: string; valor: T; opciones: [T, string][]; elegir: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="etiqueta">{titulo}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map(([v, texto]) => (
          <label key={v} className="opcion">
            <input type="radio" name={nombre} checked={valor === v} onChange={() => elegir(v)} className="sr-only" />
            {texto}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
