"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useCatalogoInvitaciones } from "@/i18n/invitaciones";
import type { Pedido as PedidoGuardado } from "@/servicios/invitaciones/formularios";
import type { EstadoGoogle } from "@/servicios/invitaciones/google";
import { TIPOS, type Invitacion, type Tipo } from "@/lib/invitaciones/esquema";
import { zonaLocal, zonaRecordada } from "@/lib/invitaciones/zonas";
import { Aviso, pedir, postJson, useSondeo } from "./comun";
import { enPc } from "@/lib/web";

/** `nuevas`: cuántas preguntas sumó Geeper después de crear ese formulario. */
type Pedido = PedidoGuardado & { nuevas: number };

interface Datos {
  google: EstadoGoogle;
  pedidos: Pedido[];
}

const URL_CONECTAR = "/api/cuentas/conectar/formularios";

/** Cada cuánto se buscan respuestas nuevas mientras esta pantalla está abierta. */
const REVISAR_MS = 60_000;

/** Mientras la pantalla está abierta, busca respuestas nuevas de esos formularios y avisa si llegó alguna. */
function useBuscarRespuestas(conectado: boolean, pedidos: Pedido[] | undefined, alLlegar: () => void) {
  const pedidosRef = useRef<Pedido[]>([]);
  const alLlegarRef = useRef(alLlegar);
  useEffect(() => {
    pedidosRef.current = pedidos ?? [];
    alLlegarRef.current = alLlegar;
  });
  useEffect(() => {
    if (!conectado) return;
    let vivo = true;
    async function ronda() {
      if (document.hidden) return;
      let llego = false;
      // Los de los últimos 60 días: el cliente puede cambiar su respuesta y la invitación se actualiza.
      const recientes = pedidosRef.current.filter((p) => Date.now() - Date.parse(p.creado) < 60 * 86_400_000);
      for (const p of recientes) {
        const r = await postJson<{ nueva: boolean }>(`/api/invitaciones/formularios/${p.id}`, {}).catch(() => null);
        if (r?.nueva) llego = true;
      }
      if (llego && vivo) alLlegarRef.current();
    }
    const reloj = setInterval(ronda, REVISAR_MS);
    void ronda();
    return () => {
      vivo = false;
      clearInterval(reloj);
    };
  }, [conectado]);
}

function Copiar({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const t = useTranslations("invitaciones.formularios");
  const [listo, setListo] = useState(false);
  return (
    <button type="button" className="boton" onClick={async () => {
      await navigator.clipboard.writeText(texto).catch(() => {});
      setListo(true);
      setTimeout(() => setListo(false), 2000);
    }}>{listo ? t("copiado") : etiqueta}</button>
  );
}

function AppGoogle({ g, alGuardar }: { g: EstadoGoogle; alGuardar: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const [clientId, setClientId] = useState("");
  const [secreto, setSecreto] = useState("");
  const [falla, setFalla] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    setOcupado(true);
    setFalla(null);
    try {
      await pedir("/api/invitaciones/formularios/google", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId, clientSecret: secreto }) });
      alGuardar();
      // Con la app guardada, sigue directo al inicio de sesión de Google.
      window.location.href = enPc(URL_CONECTAR);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
      setOcupado(false);
    }
  }
  return (
    <div className="space-y-3 text-sm">
      <p>{t("unaVez")}</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>{t.rich("paso1", { api: (c) => <a className="underline" href="https://console.cloud.google.com/apis/library/forms.googleapis.com" target="_blank" rel="noopener">{c}</a>, b: (c) => <b>{c}</b> })}</li>
        <li>{t.rich("paso2", { b: (c) => <b>{c}</b> })}</li>
        <li>{t.rich("paso3", { credenciales: (c) => <a className="underline" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">{c}</a>, b: (c) => <b>{c}</b> })}</li>
        <li>{t.rich("paso4", { b: (c) => <b>{c}</b> })} <code className="break-all">{g.vuelta}</code> <Copiar texto={g.vuelta} etiqueta={t("copiar")} /></li>
        <li>{t("paso5")}</li>
      </ol>
      <input aria-label={t("idCliente")} className="campo" placeholder={t("idClienteEjemplo")} value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" />
      <input aria-label={t("secreto")} className="campo" type="password" placeholder={t("secreto")} value={secreto} onChange={(e) => setSecreto(e.target.value)} autoComplete="off" />
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      <button type="button" className="boton boton-primario" disabled={ocupado || !clientId.trim() || !secreto.trim()} onClick={guardar}>{ocupado ? t("guardando") : t("guardarYConectar")}</button>
    </div>
  );
}

function Nuevo({ alCrear }: { alCrear: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const cat = useCatalogoInvitaciones();
  const [referencia, setReferencia] = useState("");
  const [tipo, setTipo] = useState<Tipo | "">("");
  const [falla, setFalla] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function crear() {
    setOcupado(true);
    setFalla(null);
    try {
      await postJson("/api/invitaciones/formularios", { referencia, tipo: tipo || undefined, zona: zonaRecordada() ?? zonaLocal() });
      setReferencia("");
      alCrear();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input aria-label={t("paraQuien")} className="campo min-w-48 flex-1" maxLength={80} placeholder={t("paraQuienEjemplo")} value={referencia} onChange={(e) => setReferencia(e.target.value)} />
        <select aria-label={t("tipoEvento")} className="campo w-auto" value={tipo} onChange={(e) => setTipo(e.target.value as Tipo | "")}>
          <option value="">{t("loEligeCliente")}</option>
          {TIPOS.map((k) => <option key={k} value={k}>{cat.tipo(k)}</option>)}
        </select>
        <button type="button" className="boton boton-primario" disabled={ocupado || !referencia.trim()} onClick={crear}>{ocupado ? t("creando") : t("crearFormulario")}</button>
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
    </div>
  );
}

interface Resumen {
  slug: string;
  nombres: string;
  tipo: string;
  fecha: string;
  tema?: string;
  publicada: boolean;
}

/** «Pasar las respuestas a otra invitación»: actualiza una que ya tenía avance, sin perder su diseño. */
function PasarAOtra({ p, alCambiar }: { p: Pedido; alCambiar: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const [lista, setLista] = useState<Resumen[] | null>(null);
  const [destino, setDestino] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);

  async function abrir() {
    setFalla(null);
    try {
      const { invitaciones } = await pedir<{ invitaciones: Resumen[] }>("/api/invitaciones");
      const otras = invitaciones.filter((i) => i.slug !== p.slug);
      setLista(otras);
      setDestino(otras[0]?.slug ?? "");
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    }
  }
  async function pasar() {
    const elegida = lista?.find((i) => i.slug === destino);
    if (!elegida || !confirm(t("confirmarPasar", { nombres: elegida.nombres }))) return;
    setOcupado(true);
    setFalla(null);
    try {
      await postJson(`/api/invitaciones/formularios/${p.id}`, { destino });
      setLista(null);
      setListo(destino);
      alCambiar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-2">
      {lista === null ? (
        <button type="button" className="boton" onClick={abrir}>{t("pasarAOtra")}</button>
      ) : lista.length === 0 ? (
        <p className="text-xs text-tenue">{t("sinOtras")}</p>
      ) : (
        <div className="space-y-2 rounded-lg border border-white/10 p-3 text-sm">
          <p>{t("pasarExplica")}</p>
          <div className="flex flex-wrap gap-2">
            <select aria-label={t("cualInvitacion")} className="campo w-auto min-w-0 flex-1" value={destino} onChange={(e) => setDestino(e.target.value)}>
              {lista.map((i) => (
                <option key={i.slug} value={i.slug}>
                  {`${i.nombres} · ${i.tipo}${i.tema ? ` · ${i.tema}` : ""} · ${i.fecha} · ${i.publicada ? t("publicada") : t("sinPublicar")}`}
                </option>
              ))}
            </select>
            <button type="button" className="boton boton-primario" disabled={ocupado || !destino} onClick={pasar}>{ocupado ? t("actualizando") : t("actualizarEsa")}</button>
            <button type="button" className="boton" disabled={ocupado} onClick={() => setLista(null)}>{t("cancelar")}</button>
          </div>
        </div>
      )}
      {listo && (
        <Aviso tipo="info">
          {t("pasada")} <Link className="underline" href={`/invitaciones/${listo}`}>{t("verInvitacion")}</Link>
        </Aviso>
      )}
      {falla && <Aviso tipo="error">{falla}</Aviso>}
    </div>
  );
}

/** Cómo va un formulario: esperando, con algo por corregir o con la invitación al día. */
function EstadoPedido({ p }: { p: Pedido }) {
  const t = useTranslations("invitaciones.formularios");
  const [color, texto] = p.problemas.length ? ["text-amber-400", t("respondioFalta")]
    : !p.respuesta ? ["text-tenue", t("esperando")]
    : p.slug ? ["text-emerald-400", t(p.ajuste ? "respondioCambios" : "respondioLista")]
    : ["text-tenue", t("sinInvitacion")];
  return <span className={`text-xs ${color}`}>{texto}</span>;
}

/** Todo lo que se hace con un formulario. En la lista, sólo los que aún no tienen invitación; el resto, dentro de la suya. */
function FilaPedido({ p, conectado, alCambiar }: { p: Pedido; conectado: boolean; alCambiar: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const mensaje = p.ajuste
    ? `¡Hola! Si quieres cambiar algo de tu invitación, escríbelo aquí (llena sólo lo que cambia): ${p.enlace}`
    : `¡Hola! Para armar tu invitación digital, llena este formulario (toma unos 3 minutos): ${p.enlace}`;

  async function hacer(accion: () => Promise<unknown>) {
    setOcupado(true);
    setFalla(null);
    try {
      await accion();
      alCambiar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  const ruta = `/api/invitaciones/formularios/${p.id}`;

  return (
    <li className="space-y-2 rounded-lg border border-white/10 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words font-medium">{p.referencia}</span>
        <EstadoPedido p={p} />
      </div>
      {p.problemas.length > 0 && (
        <Aviso tipo="alerta">
          <ul className="list-disc pl-4">{p.problemas.map((x) => <li key={x}>{x}</li>)}</ul>
          {!p.slug && <Link className="boton mt-2" href={`/invitaciones/nueva?formulario=${p.id}`}>{t("completar")}</Link>}
        </Aviso>
      )}
      {p.avisos.length > 0 && !p.problemas.length && <ul className="list-disc pl-5 text-xs text-tenue">{p.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
      {conectado && p.nuevas > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-52 flex-1 text-tenue">{t("preguntasNuevas", { n: p.nuevas })}</span>
          <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer(() => postJson(ruta, { actualizar: true }))}>{t("ponerAlDia")}</button>
        </div>
      )}
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <a className={`boton ${p.respuesta ? "" : "boton-primario"}`} href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener">{t("whatsapp")}</a>
        <Copiar texto={p.enlace} etiqueta={t("copiarEnlace")} />
        {conectado && <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer(() => postJson(ruta, {}))}>{ocupado ? t("buscando") : t("buscarRespuesta")}</button>}
        <a className="boton" href={p.editar} target="_blank" rel="noopener">{t("abrirForms")}</a>
        <button type="button" className="boton" disabled={ocupado} onClick={() => { if (confirm(t("confirmarQuitar", { referencia: p.referencia }))) void hacer(() => pedir(ruta, { method: "DELETE" })); }}>{t("quitar")}</button>
      </div>
      {conectado && p.respuesta && !p.ajuste && <PasarAOtra p={p} alCambiar={alCambiar} />}
    </li>
  );
}

/** Dentro de una invitación: el formulario del que salió o, si no tiene, crear uno para que el cliente pida cambios. */
export function FormularioDeInvitacion({ inv, alLlegar }: { inv: Invitacion; alLlegar: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const { datos, error, recargar } = useSondeo<Datos>("/api/invitaciones/formularios", 120_000);
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const pedidos = datos?.pedidos.filter((p) => p.slug === inv.slug);
  const conectado = !!datos?.google.conectado;
  const cambio = () => { void recargar(); alLlegar(); };
  useBuscarRespuestas(conectado, pedidos, cambio);

  async function crear() {
    setOcupado(true);
    setFalla(null);
    try {
      await postJson("/api/invitaciones/formularios", { slug: inv.slug });
      await recargar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos || !pedidos) return null;
  return (
    <div className="space-y-3">
      <p className="text-sm text-tenue">{t(pedidos.length ? "seActualiza" : "pedirCambios")}</p>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {pedidos.length > 0 && <ul className="space-y-3">{pedidos.map((p) => <FilaPedido key={p.id} p={p} conectado={conectado} alCambiar={cambio} />)}</ul>}
      {!conectado ? <Link className="boton" href="/invitaciones?formularios=1">{t("conectar")}</Link>
        : !pedidos.length && <button type="button" className="boton" disabled={ocupado} onClick={() => void crear()}>{ocupado ? t("creando") : t("crearFormulario")}</button>}
    </div>
  );
}

/** «Pedir los datos con Google Forms»: el cliente llena un formulario y su respuesta arma la invitación. */
export function PanelFormularios({ alLlegar }: { alLlegar: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const params = useSearchParams();
  const { datos, error, recargar } = useSondeo<Datos>("/api/invitaciones/formularios", 120_000);
  const [abierto, setAbierto] = useState(params.has("google") || params.has("formularios"));
  const [falla, setFalla] = useState<string | null>(null);
  const g = datos?.google;
  const conectado = !!g?.conectado;
  const cambio = () => { void recargar(); alLlegar(); };
  useBuscarRespuestas(conectado, datos?.pedidos, cambio);
  const pendientes = datos?.pedidos.filter((p) => !p.slug) ?? [];
  const conInvitacion = datos?.pedidos.filter((p) => p.slug) ?? [];

  async function desconectar(tambienApp = false) {
    if (!confirm(t(tambienApp ? "confirmarCambiarApp" : "confirmarDesconectar"))) return;
    setFalla(null);
    try {
      await pedir(`/api/invitaciones/formularios/google${tambienApp ? "?app=1" : ""}`, { method: "DELETE" });
      await recargar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="tarjeta space-y-3 p-4">
      <button type="button" className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <span>
          <span className="block font-medium">{t("titulo")}</span>
          <span className="block text-sm text-tenue">{t("subtitulo")}</span>
        </span>
        <span aria-hidden className="text-tenue">{abierto ? "▲" : "▼"}</span>
      </button>
      {abierto && (
        <div className="space-y-4">
          {params.get("google") === "ok" && <Aviso tipo="info">{t("googleListo")}</Aviso>}
          {params.get("google") === "error" && <Aviso tipo="error">{params.get("error") ?? t("googleError")}</Aviso>}
          {error && <Aviso tipo="error">{error}</Aviso>}
          {falla && <Aviso tipo="error">{falla}</Aviso>}
          {g && !g.app && <AppGoogle g={g} alGuardar={() => void recargar()} />}
          {g?.app && !g.conectado && (
            <div className="space-y-2 text-sm">
              {g.deYoutube && (
                <p className="text-tenue">
                  {t.rich("deYoutube", { api: (c) => <a className="underline" href="https://console.cloud.google.com/apis/library/forms.googleapis.com" target="_blank" rel="noopener">{c}</a> })} <code className="break-all">{g.vuelta}</code> <Copiar texto={g.vuelta} etiqueta={t("copiar")} />
                </p>
              )}
              <p>{t("conectaCuenta")}</p>
              <div className="flex flex-wrap items-center gap-3">
                <a className="boton boton-primario" href={enPc(URL_CONECTAR)}>{t("conectar")}</a>
                {!g.deYoutube && <button type="button" className="text-xs text-tenue underline" onClick={() => void desconectar(true)}>{t("cambiarApp")}</button>}
              </div>
            </div>
          )}
          {g?.conectado && (
            <>
              <p className="text-xs text-tenue">
                {g.correo ? t("conectadoComo", { correo: g.correo }) : t("conectado")}{" "}
                <a className="underline" href={enPc(URL_CONECTAR)}>{t("reconectar")}</a>{" · "}
                <button type="button" className="underline" onClick={() => void desconectar()}>{t("desconectar")}</button>
              </p>
              <Nuevo alCrear={() => void recargar()} />
            </>
          )}
          {!!datos?.pedidos.length && !conectado && <p className="text-xs text-amber-400">{t("sinConexionPedido")}</p>}
          {pendientes.length > 0 && (
            <ul className="space-y-3">
              {pendientes.map((p) => <FilaPedido key={p.id} p={p} conectado={conectado} alCambiar={cambio} />)}
            </ul>
          )}
          {conInvitacion.length > 0 && (
            <ul className="divide-y divide-white/10 rounded-lg border border-white/10">
              {conInvitacion.map((p) => (
                <li key={p.id}>
                  <Link href={`/invitaciones/${p.slug}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-white/5">
                    <span className="min-w-0 break-words font-medium">{p.referencia}</span>
                    <span className="flex items-center gap-3"><EstadoPedido p={p} /><span className="text-xs underline">{t("verInvitacion")}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {g?.conectado && !!datos?.pedidos.length && <p className="text-xs text-tenue">{t("buscaCadaMinuto")}</p>}
        </div>
      )}
    </section>
  );
}
