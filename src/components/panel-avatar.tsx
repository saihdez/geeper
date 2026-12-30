"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { AvatarV } from "./avatares";
import { EnlaceDiagnostico, Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import { enlaceAvatares } from "@/lib/asistente-avatar";

interface Datos {
  wan2gp: { listo: boolean; falta: string | null };
  avatares: AvatarV[];
  delVideo: { avatar: string; producto?: string } | null;
  encuadres: Record<Encuadre, string>;
  ejemplos: string[];
  /** Protagonista (protagonista.ts): una toma por escena, minutos estimados y si antes cambia la voz. */
  plan: { escenas: number; tomas: number; segundos: number; minutos: number; voz: string | null; error: string | null } | null;
  /** Ya es protagonista y después cambió lo que se dice: hay que ponerlo otra vez. */
  desfasado?: boolean;
  trabajos: { id: string; tipo: string; estado: string; etapa: string; progreso: number; escena: string | null }[];
}
type Encuadre = "cara" | "medio" | "completo";

/** Las tarjetas para elegir avatar (o el aviso para crear uno). */
function ElegirAvatar({ avatares, elegido, elegir, proyectoId }: { avatares: AvatarV[]; elegido: string | null; elegir: (id: string) => void; proyectoId: string }) {
  const t = useTranslations("paneles.avatar");
  if (!avatares.length) return <p className="text-xs">{t.rich("crearPrimero", { a: (c) => <Link className="text-acento underline" href={enlaceAvatares(proyectoId)}>{c}</Link> })}</p>;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {avatares.map((a) => (
        <button key={a.id} type="button" aria-pressed={elegido === a.id} onClick={() => elegir(a.id)}
          className={`overflow-hidden rounded border text-left ${elegido === a.id ? "border-acento ring-2 ring-acento" : "border-borde"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.retrato} alt="" className="aspect-[2/3] w-full object-cover" />
          <span className="block truncate px-1 py-0.5 text-xs">{a.nombre}</span>
        </button>
      ))}
    </div>
  );
}

function Opciones<T extends string>({ valor, opciones, cambiar }: { valor: T; opciones: { id: T; titulo: string; texto?: string }[]; cambiar: (v: T) => void }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => cambiar(o.id)}
          className={`rounded border p-2 text-left ${valor === o.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
          <span className="block text-sm font-medium">{o.titulo}</span>
          {o.texto && <span className="block text-xs text-tenue">{o.texto}</span>}
        </button>
      ))}
    </div>
  );
}

/** Sube la foto del producto al proyecto; devuelve su ruta. */
function SubirProducto({ proyectoId, producto, cambiar }: { proyectoId: string; producto: string | null; cambiar: (p: string | null) => void }) {
  const t = useTranslations("paneles.avatar");
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function subir(f: File) {
    setError(null);
    setSubiendo(true);
    try {
      const fd = new FormData();
      fd.set("producto", f);
      const r = await pedir<{ producto: string }>(`/api/proyectos/${proyectoId}/avatar`, { method: "POST", body: fd });
      cambiar(r.producto);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  }
  return (
    <div className="space-y-1 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <label className="boton cursor-pointer">
          {subiendo ? t("subiendo") : producto ? t("cambiarFoto") : t("subirFoto")}
          <input type="file" className="sr-only" accept=".png,.jpg,.jpeg,.webp" onChange={(e) => e.target.files?.[0] && void subir(e.target.files[0])} />
        </label>
        {producto && <button type="button" className="boton" onClick={() => cambiar(null)}>{t("sinProducto")}</button>}
      </div>
      {producto && <p className="text-emerald-300">{t("productoListo")}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

/**
 * «Tu avatar en el video» (nivel proyecto): el avatar protagoniza el video, en cada escena dentro del fondo
 * del tema y como única persona (protagonista.ts). Comentar en una ventana encima del video es el
 * «Presentador». Decisiones del dueño, 2026-11-21 a 23.
 */
export function PanelAvatarVideo({ proyectoId, ocupado }: { proyectoId: string; ocupado: boolean }) {
  const t = useTranslations("paneles.avatar");
  const tp = useTranslations("paneles.comun");
  const [encuadre, setEncuadre] = useState<"medio" | "completo">("medio");
  const [avatar, setAvatar] = useState<string | null>(null);
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/avatar${avatar ? `?avatar=${avatar}` : ""}`, 5000, [`trabajos:${proyectoId}`, `proyecto:${proyectoId}`]);
  const [producto, setProducto] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  if (!datos) return null;
  const faltaGuardar = faltanConGuardar(guarde);
  const elegido = avatar ?? datos.delVideo?.avatar ?? datos.avatares[0]?.id ?? null;
  const nombre = datos.avatares.find((a) => a.id === elegido)?.nombre ?? t("tuAvatar");
  // El streamer lo sigue el «Presentador»; aquí, lo que pone al avatar de protagonista.
  const enCurso = datos.trabajos.filter((x) => x.tipo === "avatar.escenas");
  const plan = datos.plan;

  async function enviar() {
    if (!elegido) return;
    setError(null);
    setOk(null);
    setEnviando(true);
    try {
      await postJson(`/api/proyectos/${proyectoId}/avatar`, { accion: "proponer", avatar: elegido, cuerpo: encuadre, ...(producto ? { producto } : {}) });
      setOk(t("listoEnCamino", { nombre }));
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const confirmacionVideo = function () {
    return (
      <button type="button" className="boton boton-primario" disabled={enviando || ocupado || !datos.wan2gp.listo || enCurso.length > 0 || !plan || !!plan.error || faltaGuardar.length > 0}
        aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined} onClick={() => void enviar()}>
        {enviando ? tp("enviando") : t("ponerProtagonista", { nombre })}
      </button>
    );
  };

  return (
    <section className="tarjeta space-y-4 p-4" aria-label={t("tituloVideo")}>
      <div>
        <h2 className="text-lg font-semibold">{t("tituloVideo")} <span className="text-sm font-normal text-tenue">{t("protagonista")}</span></h2>
        <p className="text-sm text-tenue">{t.rich("introVideo", { b: (c) => <b>{c}</b> })}</p>
      </div>
      {!datos.wan2gp.listo && <Aviso tipo="alerta">{t.rich("faltaWan", { a: (c) => <EnlaceDiagnostico>{c}</EnlaceDiagnostico> })}</Aviso>}
      {datos.desfasado && !enCurso.length && <Aviso tipo="alerta">{t("desfasado")}</Aviso>}
      {enCurso.map((x) => (
        <div key={x.id} className="space-y-1">
          <p className="text-xs">{x.estado === "pendiente" ? tp("enEspera") : x.etapa || tp("trabajando")}</p>
          <Barra valor={x.progreso} />
        </div>
      ))}
      <fieldset className="space-y-2">
        <legend className="font-medium">{t("paso1")}</legend>
        <ElegirAvatar avatares={datos.avatares} elegido={elegido} elegir={setAvatar} proyectoId={proyectoId} />
      </fieldset>
      {elegido && (
        <>
          <fieldset className="space-y-2">
            <legend className="font-medium">{t("paso2Video")}</legend>
            <Opciones valor={encuadre} cambiar={setEncuadre} opciones={[
              { id: "medio", titulo: t("medio"), texto: t("encuadre.medioTexto") },
              { id: "completo", titulo: t("completo"), texto: t("completoTexto") },
            ]} />
          </fieldset>
          <div className="space-y-2 text-sm">
            <p className="font-medium">{t("paso3Producto")}</p>
            <SubirProducto proyectoId={proyectoId} producto={producto} cambiar={setProducto} />
          </div>
          {plan?.error && <Aviso tipo="alerta">{plan.error}</Aviso>}
          {plan && !plan.error && (
            <div className="space-y-1 text-xs text-tenue">
              {plan.voz && <p>{t("voz", { nombre, voz: plan.voz })}</p>}
              <p>{t("plan", { tomas: plan.tomas, segundos: plan.segundos, minutos: plan.minutos })}</p>
              <p>{t("despues")}</p>
            </div>
          )}
          {error && <Aviso tipo="error">{error}</Aviso>}
          {ok && <Aviso tipo="ok">{ok}</Aviso>}
          <AvisoTarjeta g={guarde} />
          {confirmacionVideo()}
          <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
        </>
      )}
    </section>
  );
}

/** «Tu avatar en esta escena»: qué hace, cómo se ve y dónde. Se carga al abrirlo. */
export function PanelAvatarEscena({ proyectoId, escena, numero, ocupado }: { proyectoId: string; escena: string; numero: number; ocupado: boolean }) {
  const t = useTranslations("paneles.avatar");
  const [abierto, setAbierto] = useState(false);
  return (
    <details className="text-sm" open={abierto} onToggle={(ev) => setAbierto((ev.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-tenue">{t("escenaResumen")} <span className="text-xs">{t("escenaResumenAyuda")}</span></summary>
      {abierto && <FormAvatarEscena proyectoId={proyectoId} escena={escena} numero={numero} ocupado={ocupado} />}
    </details>
  );
}

function FormAvatarEscena({ proyectoId, escena, numero, ocupado }: { proyectoId: string; escena: string; numero: number; ocupado: boolean }) {
  const t = useTranslations("paneles.avatar");
  const tc = useTranslations("comun");
  const tp = useTranslations("paneles.comun");
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/avatar`, 4000, [`trabajos:${proyectoId}`, `proyecto:${proyectoId}`]);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [tipo, setTipo] = useState<"habla" | "accion">("habla");
  const [encuadre, setEncuadre] = useState<Encuadre>("medio");
  const [lugar, setLugar] = useState<"escena" | "estudio" | "describir">("escena");
  const [donde, setDonde] = useState("");
  const [que, setQue] = useState("");
  const [producto, setProducto] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const guarde = useGuardeAntes();
  if (!datos) return <p className="mt-2 text-xs text-tenue">{tc("cargando")}</p>;
  const faltaGuardar = faltanConGuardar(guarde);
  const elegido = avatar ?? datos.delVideo?.avatar ?? datos.avatares[0]?.id ?? null;
  const trabajo = datos.trabajos.find((x) => x.escena === escena);
  const falta = tipo === "accion" && !que.trim() ? t("faltaAccion") : lugar === "describir" && !donde.trim() ? t("faltaDonde") : null;

  async function enviar() {
    if (!elegido) return;
    setError(null);
    setEnviando(true);
    try {
      await postJson(`/api/proyectos/${proyectoId}/avatar`, {
        accion: "escena",
        escena,
        pedido: { avatar: elegido, tipo, encuadre, que: que.trim(), lugar, donde: donde.trim(), ...(producto ? { producto } : {}) },
      });
      setEnviado(true);
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const confirmacionAvatar = function () {
    return (
      enviado ? (
        <Aviso tipo="ok">{tp("enCamino")}</Aviso>
      ) : (
        <>
          <button type="button" className="boton boton-primario" disabled={!!falta || enviando || ocupado || !datos.wan2gp.listo || faltaGuardar.length > 0}
            aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined} onClick={() => void enviar()}>
            {enviando ? tp("enviando") : t("poner", { numero })}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
        </>
      )
    );
  };

  return (
    <div className="mt-3 space-y-4 rounded border border-borde p-3">
      {trabajo ? (
        <div className="space-y-1">
          <p className="text-xs">{trabajo.estado === "pendiente" ? tp("enEspera") : trabajo.etapa || tp("trabajando")}</p>
          <Barra valor={trabajo.progreso} />
          <p className="text-xs text-tenue">{t("cuandoTermine", { numero })}</p>
        </div>
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="font-medium">{t("paso1")}</legend>
            <ElegirAvatar avatares={datos.avatares} elegido={elegido} elegir={setAvatar} proyectoId={proyectoId} />
          </fieldset>
          {elegido && (
            <>
              <fieldset className="space-y-2">
                <legend className="font-medium">{t("queHace")}</legend>
                <Opciones valor={tipo} cambiar={setTipo} opciones={[
                  { id: "habla", titulo: t("habla"), texto: t("hablaTexto") },
                  { id: "accion", titulo: t("accion"), texto: t("accionTexto") },
                ]} />
                {tipo === "accion" && (
                  <div className="space-y-2">
                    <input className="campo" maxLength={400} value={que} onChange={(e) => setQue(e.target.value)} placeholder={t("ejemploAccion")} aria-label={t("queHaceAria")} />
                    <div className="flex flex-wrap gap-1">
                      {datos.ejemplos.map((x) => <button key={x} type="button" className="rounded-full border border-borde px-2 py-0.5 text-xs hover:border-acento" onClick={() => setQue(x)}>{x}</button>)}
                    </div>
                  </div>
                )}
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="font-medium">{t("paso3Escena")}</legend>
                <Opciones valor={encuadre} cambiar={setEncuadre} opciones={(["cara", "medio", "completo"] as const).map((k) => ({ id: k, titulo: t(`encuadre.${k}`), texto: t(`encuadre.${k}Texto`) }))} />
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="font-medium">{t("paso4")}</legend>
                <Opciones valor={lugar} cambiar={setLugar} opciones={[
                  { id: "escena", titulo: t("lugar.escena"), texto: t("lugar.escenaTexto") },
                  { id: "estudio", titulo: t("lugar.estudio"), texto: t("lugar.estudioTexto") },
                  { id: "describir", titulo: t("lugar.describir"), texto: t("lugar.describirTexto") },
                ]} />
                {lugar === "describir" && <input className="campo" maxLength={300} value={donde} onChange={(e) => setDonde(e.target.value)} placeholder={t("ejemploDonde")} aria-label={t("dondeAria")} />}
              </fieldset>
              <SubirProducto proyectoId={proyectoId} producto={producto} cambiar={setProducto} />
              <AvisoTarjeta g={guarde}>{tipo === "habla" ? t("tardaHabla") : t("tardaAccion")}</AvisoTarjeta>
              {(error || falta) && <Aviso tipo={error ? "error" : "info"}>{error ?? falta}</Aviso>}
              {confirmacionAvatar()}
            </>
          )}
        </>
      )}
    </div>
  );
}
