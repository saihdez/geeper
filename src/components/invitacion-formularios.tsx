"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useCatalogoInvitaciones } from "@/i18n/invitaciones";
import type { Pedido } from "@/lib/invitaciones/formularios";
import type { EstadoGoogle } from "@/lib/invitaciones/google";
import { TIPOS, type Tipo } from "@/lib/invitaciones/esquema";
import { Aviso, pedir, postJson, useSondeo } from "./comun";
import { enPc } from "@/lib/web";

interface Datos {
  google: EstadoGoogle;
  pedidos: Pedido[];
}

const zonaLocal = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Mexico_City";
  } catch {
    return "America/Mexico_City";
  }
};

const URL_CONECTAR = "/api/cuentas/conectar/formularios";

/** Cada cuánto se buscan respuestas nuevas mientras esta pantalla está abierta. */
const REVISAR_MS = 60_000;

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
      await postJson("/api/invitaciones/formularios", { referencia, tipo: tipo || undefined, zona: zonaLocal() });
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

function FilaPedido({ p, conectado, alCambiar }: { p: Pedido; conectado: boolean; alCambiar: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const mensaje = `¡Hola! Para armar tu invitación digital, llena este formulario (toma unos 3 minutos): ${p.enlace}`;

  async function revisar() {
    setOcupado(true);
    setFalla(null);
    try {
      await postJson(`/api/invitaciones/formularios/${p.id}`, {});
      alCambiar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  async function quitar() {
    if (!confirm(t("confirmarQuitar", { referencia: p.referencia }))) return;
    await pedir(`/api/invitaciones/formularios/${p.id}`, { method: "DELETE" });
    alCambiar();
  }

  return (
    <li className="tarjeta space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{p.referencia}</span>
        <span className={`text-xs ${p.slug && !p.problemas.length ? "text-emerald-400" : p.problemas.length ? "text-amber-400" : "text-tenue"}`}>
          {p.problemas.length ? t("respondioFalta") : p.slug ? t("respondioLista") : t("esperando")}
        </span>
      </div>
      {p.problemas.length > 0 && (
        <Aviso tipo="alerta">
          <ul className="list-disc pl-4">{p.problemas.map((x) => <li key={x}>{x}</li>)}</ul>
          <Link className="boton mt-2" href={`/invitaciones/nueva?formulario=${p.id}`}>{t("completar")}</Link>
        </Aviso>
      )}
      {p.avisos.length > 0 && !p.problemas.length && <ul className="list-disc pl-5 text-xs text-tenue">{p.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      <div className="flex flex-wrap gap-2">
        {p.slug && <Link className="boton boton-primario" href={`/invitaciones/${p.slug}`}>{t("verInvitacion")}</Link>}
        <a className="boton" href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener">{t("whatsapp")}</a>
        <Copiar texto={p.enlace} etiqueta={t("copiarEnlace")} />
        {conectado && <button type="button" className="boton" disabled={ocupado} onClick={revisar}>{ocupado ? t("buscando") : t("buscarRespuesta")}</button>}
        <a className="boton" href={p.editar} target="_blank" rel="noopener">{t("abrirForms")}</a>
        <button type="button" className="boton" onClick={quitar}>{t("quitar")}</button>
      </div>
      {conectado && p.respuesta && <PasarAOtra p={p} alCambiar={alCambiar} />}
      {!conectado && <p className="text-xs text-amber-400">{t("sinConexionPedido")}</p>}
      {p.slug && <p className="text-xs text-tenue">{t("seActualiza")}</p>}
    </li>
  );
}

/** «Pedir los datos con Google Forms»: el cliente llena un formulario y su respuesta arma la invitación. */
export function PanelFormularios({ alLlegar }: { alLlegar: () => void }) {
  const t = useTranslations("invitaciones.formularios");
  const params = useSearchParams();
  const { datos, error, recargar } = useSondeo<Datos>("/api/invitaciones/formularios", 120_000);
  const [abierto, setAbierto] = useState(params.has("google"));
  const [falla, setFalla] = useState<string | null>(null);
  const g = datos?.google;
  const pedidosRef = useRef<Pedido[]>([]);
  const alLlegarRef = useRef(alLlegar);
  useEffect(() => {
    pedidosRef.current = datos?.pedidos ?? [];
    alLlegarRef.current = alLlegar;
  });
  const conectado = !!g?.conectado;

  // Mientras esta pantalla está abierta, busca respuestas de los formularios que esperan una.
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
      if (llego && vivo) {
        await recargar();
        alLlegarRef.current();
      }
    }
    const t = setInterval(ronda, REVISAR_MS);
    void ronda();
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [conectado, recargar]);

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
          {!!datos?.pedidos.length && (
            <ul className="space-y-3">
              {datos.pedidos.map((p) => <FilaPedido key={p.id} p={p} conectado={conectado} alCambiar={() => { void recargar(); alLlegar(); }} />)}
            </ul>
          )}
          {g?.conectado && !!datos?.pedidos.length && <p className="text-xs text-tenue">{t("buscaCadaMinuto")}</p>}
        </div>
      )}
    </section>
  );
}
