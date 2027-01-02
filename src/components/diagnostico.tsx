"use client";
/**
 * «Diagnóstico»: se pega un enlace, Geeper sabe solo de qué es y lo revisa. Un perfil de red social se copia a mano
 * (las redes no dejan leerlos). Arriba el pedido, abajo el resultado y los que ya se hicieron.
 */
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { negocioActivo } from "@/lib/negocios";
import { anteriorDe, tipoDeEnlace, type Diagnostico as Datos } from "@/lib/diagnostico/tipos";
import { Campo } from "./anuncios/ui";
import { ClientesPosibles } from "./clientes-posibles";
import { Conversacion } from "./conversacion";
import { Aviso, Cargando, haceCuanto, pedir, postJson, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { ResultadoDiagnostico } from "./diagnostico-resultado";
import { CabeceraEstudio } from "./estudio-comun";
import { useNegocios } from "./use-negocios";

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));
const PARTES = ["pagina", "clientes", "hablan"] as const;
type Parte = (typeof PARTES)[number];
const PERFIL_VACIO = { nombre: "", oficio: "", bio: "", ganchos: "", alcance: "", visitas: "", clics: "" };
const entero = (t: string) => (/\d/.test(t) ? Number(t.replace(/\D/g, "")) : undefined);

export function Diagnostico() {
  const t = useTranslations("diagnostico");
  const tGente = useTranslations("conversacion");
  const { lista } = useNegocios();
  const negocio = lista ? negocioActivo(lista) : null;
  const { datos, error, recargar } = useSondeo<{ diagnosticos: Datos[]; vigila: boolean }>("/api/diagnostico", (d) => (d?.diagnosticos.some((x) => x.estado === "corriendo") ? 1500 : 60_000));
  const deNegocio = useDeNegocio(datos?.diagnosticos);
  const [escrito, setEscrito] = useState<string | null>(null);
  const [perfil, setPerfil] = useState(PERFIL_VACIO);
  const [enlaceBio, setEnlaceBio] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const ver = useSearchParams().get("ver");
  const [parte, setParte] = useState<Parte>(PARTES.find((p) => p === ver) ?? "pagina");
  const idAyuda = useId();

  // El enlace de su negocio ya puesto: con un toque sale el primer diagnóstico.
  const propio = negocio && tipoDeEnlace(negocio.enlace) ? negocio.enlace : "";
  const enlace = escrito ?? propio;
  const que = tipoDeEnlace(enlace);
  const bioEnlace = enlaceBio ?? propio;
  const falta = !que || (que.tipo === "perfil" && perfil.oficio.trim().length < 3);

  async function revisar(cual: string, conPerfil: boolean) {
    setOcupado(true);
    setFallo(null);
    try {
      const d = await postJson<Datos>("/api/diagnostico", {
        enlace: cual,
        ...(conPerfil && {
          perfil: {
            nombre: perfil.nombre, oficio: perfil.oficio, bio: perfil.bio, enlaceBio: bioEnlace,
            ganchos: perfil.ganchos.split("\n").map((g) => g.trim().slice(0, 300)).filter(Boolean).slice(0, 12),
            alcance: entero(perfil.alcance), visitas: entero(perfil.visitas), clics: entero(perfil.clics),
          },
        }),
      });
      setAbierto(d.id);
      await recargar();
    } catch (e) {
      setFallo(mensaje(e));
    }
    setOcupado(false);
  }

  async function vigilar(vigila: boolean) {
    try {
      await pedir("/api/diagnostico", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ vigila }) });
      await recargar();
    } catch (e) {
      setFallo(mensaje(e));
    }
  }

  async function borrar(id: string) {
    try {
      await pedir(`/api/diagnostico/${id}`, { method: "DELETE" });
      setAbierto(null);
      await recargar();
    } catch (e) {
      setFallo(mensaje(e));
    }
  }

  const campo = (k: keyof typeof PERFIL_VACIO) => ({ value: perfil[k], onChange: (e: { target: { value: string } }) => setPerfil({ ...perfil, [k]: e.target.value }) });
  const visibles = deNegocio.visibles;
  const actual = datos?.diagnosticos.find((d) => d.id === abierto) ?? visibles?.[0];
  const anterior = actual && anteriorDe(actual, datos?.diagnosticos ?? []);

  function camposPerfil(red: string | undefined) {
    const en = red === "LinkedIn" ? "linkedin" : "perfil";
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta={t("perfil.oficio")}><input className="campo" maxLength={200} placeholder={t("perfil.oficioEjemplo")} {...campo("oficio")} /></Campo>
        <Campo etiqueta={t(`${en}.nombre`)} ayuda={t(`${en}.nombreAyuda`)}><input className="campo" maxLength={220} {...campo("nombre")} /></Campo>
        <Campo etiqueta={t(`${en}.bio`)}><textarea className="campo" rows={4} maxLength={2600} {...campo("bio")} /></Campo>
        <Campo etiqueta={t("perfil.ganchos")} ayuda={t("perfil.ganchosAyuda")}><textarea className="campo" rows={4} {...campo("ganchos")} /></Campo>
        <Campo etiqueta={t("perfil.enlaceBio")}><input className="campo" inputMode="url" maxLength={500} value={bioEnlace} onChange={(e) => setEnlaceBio(e.target.value)} /></Campo>
        <fieldset>
          <legend className="etiqueta">{t("perfil.numeros")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {(["alcance", "visitas", "clics"] as const).map((k) => (
              <label key={k} className="flex flex-col justify-between gap-1 text-xs text-tenue">{t(`perfil.${k}`)}<input className="campo" inputMode="numeric" maxLength={15} {...campo(k)} /></label>
            ))}
          </div>
        </fieldset>
      </div>
    );
  }

  function pedido() {
    return (
      <form className="tarjeta space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); if (!falta && !ocupado) void revisar(enlace, que.tipo === "perfil"); }}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input className="campo min-w-0 flex-1" aria-label={t("enlace")} aria-describedby={idAyuda} inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={500}
            placeholder={t("ejemplo")} value={enlace} onChange={(e) => setEscrito(e.target.value)} />
          <button type="submit" className="boton boton-primario" disabled={falta || ocupado}>{ocupado ? t("revisando") : t("revisar")}</button>
        </div>
        <p id={idAyuda} className="text-sm text-tenue" aria-live="polite">{que ? t(`es.${que.tipo}`, { red: que.red ?? "" }) : t("sinIa")}</p>
        {que?.tipo === "perfil" && camposPerfil(que.red)}
        {datos && propio && (
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={datos.vigila} onChange={(e) => void vigilar(e.target.checked)} />
            <span>{t("vigila.texto")}<span className="block text-xs text-tenue">{t("vigila.ayuda")}</span></span>
          </label>
        )}
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      </form>
    );
  }

  function yaHecho(d: Datos) {
    return (
      <li key={d.id}>
        <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm" aria-current={d.id === actual?.id ? "true" : undefined} onClick={() => { setAbierto(d.id); scrollTo({ top: 0 }); }}>
          <span className="w-8 text-right font-semibold tabular-nums">{d.resultado.nota ?? "–"}</span>
          <span className={`min-w-0 flex-1 truncate ${d.id === actual?.id ? "font-medium" : ""}`}>{d.nombre}</span>
          <span className="shrink-0 text-xs text-tenue">{haceCuanto(d.creado)}</span>
        </button>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <CabeceraEstudio titulo={t("titulo")} texto={parte === "hablan" ? tGente("intro") : t("texto")} />
      <div className="segmentado max-w-full" role="group" aria-label={t("partes.etiqueta")}>
        {PARTES.map((p) => <button key={p} type="button" className="segmento min-w-0" aria-pressed={parte === p} onClick={() => setParte(p)}>{t(`partes.${p}`)}</button>)}
      </div>
      {parte === "clientes" ? <ClientesPosibles revisarWeb={(e) => { setParte("pagina"); setEscrito(e); void revisar(e, false); }} /> : parte === "hablan" ? <Conversacion /> : paginas()}
    </div>
  );

  function paginas() {
    return (
      <>
      {pedido()}

      {deNegocio.barra}
      {!visibles && (error ? <Aviso tipo="error">{error}</Aviso> : <Cargando />)}
      {!actual && deNegocio.vacio}
      {actual && (
        <ResultadoDiagnostico key={actual.id} d={actual} anterior={anterior} ocupado={ocupado} recargar={recargar} borrar={() => borrar(actual.id)}
          otraVez={actual.tipo === "perfil" ? undefined : () => void revisar(actual.enlace, false)} />
      )}

      {!!visibles && visibles.length > 1 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t("anteriores")}</h2>
          <ul className="tarjeta divide-y divide-borde">
            {visibles.map(yaHecho)}
          </ul>
        </section>
      )}
      </>
    );
  }
}
