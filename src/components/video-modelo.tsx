"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OpcionesVideoModelo } from "@/servicios/video-modelo";
import { Aviso, postJson, useSondeo } from "./comun";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;

/** «Video de modelo»: todo viene elegido; un botón lo hace entero. */
export function PaginaVideoModelo() {
  const titulo = useTranslations("destinos")("videoModelo.titulo");
  const t = useTranslations("comun");
  const { datos, error } = useSondeo<OpcionesVideoModelo>("/api/video-modelo", 60_000, undefined, { recordar: true });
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
  const [pedido, setPedido] = useState(opciones.porDefecto);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cambiar = (x: Partial<typeof pedido>) => setPedido((p) => ({ ...p, ...x }));
  const modelo = opciones.modelos.find((m) => m.id === pedido.modelo);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/video-modelo", pedido);
      router.push(`/proyectos/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5">
      <p className="text-sm text-tenue">{t("intro", { n: elegidas })}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="space-y-2">
        <button className="boton boton-primario" disabled={enviando}>{enviando ? t("creando") : t("crear")}</button>
        <p className="text-sm text-tenue">{t("tarda", { min: 15 + pedido.imagenes + elegidas * ((modelo?.minutos ?? 0) + 1) })}</p>
      </div>
      <section className="tarjeta space-y-5 p-4" aria-labelledby="ajustes-modelo">
        <h2 id="ajustes-modelo" className="font-medium">{t("ajustes")}</h2>
        <Pastillas nombre="genero" titulo={t("genero")} valor={pedido.genero} opciones={opciones.generos.map((g) => [g, t(`generos.${g}`)])} elegir={(genero) => cambiar({ genero })} />
        <Pastillas nombre="tema" titulo={t("tema")} valor={pedido.tema} opciones={opciones.temas.map((x) => [x, t(`temas.${x}`)])} elegir={(tema) => cambiar({ tema })} />
        <Pastillas nombre="formato" titulo={t("forma")} valor={pedido.formato} opciones={FORMATOS.map((f) => [f, `${tForma(`${f}.nombre`)} ${f}`])} elegir={(formato) => cambiar({ formato })} />
        <Pastillas nombre="imagenes" titulo={t("imagenes")} valor={pedido.imagenes} opciones={opciones.cantidades.map((n) => [n, String(n)])} elegir={(imagenes) => cambiar({ imagenes })} />
        <div>
          <label className="etiqueta" htmlFor="modelo-estilo">{t("estilo")}</label>
          <select id="modelo-estilo" className="campo" value={pedido.estilo} onChange={(e) => cambiar({ estilo: e.target.value as typeof pedido.estilo })}>
            {opciones.estilos.map((x) => <option key={x.id} value={x.id}>{x.id === opciones.porDefecto.estilo ? t("recomendado", { nombre: x.nombre }) : x.nombre}</option>)}
          </select>
        </div>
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

function Pastillas<T extends string | number>({ nombre, titulo, valor, opciones, elegir }: {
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
