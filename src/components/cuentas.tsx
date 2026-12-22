"use client";
import { useLocale, useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useEffect, useState } from "react";
import type { Traductor } from "@/i18n/ajustes";
import { AvisoPrivados } from "./aviso-privados";
import { AppsRedes } from "./apps-redes";
import { Aviso, Estado, fecha, inicial, pedir, useSondeo } from "./comun";
import { enPc } from "@/lib/web";

export interface RedInfo {
  id: string;
  nombre: string;
  configurada: boolean;
  /** La red todavía revisa la app de Geeper: sólo entran las cuentas autorizadas. */
  enPrueba?: boolean;
  formatos: string[];
  privacidades: string[];
  programar: boolean;
  callback: string;
}
export interface CuentaInfo {
  id: string;
  red: string;
  usuario: string;
  alias: string | null;
  avatarUrl: string | null;
  estado: string;
  expira: string | null;
  error: string | null;
  /** Ids de los negocios que publican en esta cuenta. */
  negocios?: string[];
  publicaciones: { id: string; estado: string; titulo: string; urlExterna: string | null; creado: string }[];
}
export interface Ajustes { vpn: "apagado" | "requerido"; ipEsperada: string; paisEsperado: string }
export interface Vpn {
  ok: boolean;
  estado: "activo" | "caido" | "sin_dato" | "apagado" | "sin_configurar";
  detalle: string;
  salida: { ip: string | null; pais: string | null; fuente: string | null; medido: string } | null;
}
export interface NegocioInfo { id: string; nombre: string }
export interface DatosCuentas {
  cuentas: CuentaInfo[]; redes: RedInfo[]; ajustes: Ajustes; vpn: Vpn; privadosBloquean?: boolean;
  negocios?: NegocioInfo[]; negocioActivo?: string | null;
}

/** El color de cada estado del VPN; su nombre es «ajustes.cuentas.vpn.<estado>». */
const COLOR_VPN: Record<Vpn["estado"], string> = {
  activo: "text-emerald-300",
  caido: "text-red-300",
  sin_dato: "text-amber-300",
  apagado: "text-tenue",
  sin_configurar: "text-amber-300",
};


/**
 * El aviso del VPN con la hora de la medida: la lista de cuentas ya no mide en cada refresco (WEB-09),
 * así que la medida puede ser de hace un rato.
 */
export function textoVpn(vpn: Pick<Vpn, "detalle" | "salida">, t: Traductor<"ajustes.cuentas">, decir: (texto: string) => string = (x) => x): string {
  return vpn.salida?.medido ? t("vpn.medido", { detalle: decir(vpn.detalle), fecha: fecha(vpn.salida.medido) }) : decir(vpn.detalle);
}

function FormAjustes({ inicial, alGuardar }: { inicial: Ajustes; alGuardar: (v: { ajustes: Ajustes; vpn: Vpn }) => void }) {
  const t = useTranslations("ajustes.cuentas.vpn");
  const [a, setA] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setMsg(null);
    try {
      const r = await pedir<{ ajustes: Ajustes; vpn: Vpn }>("/api/red", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
      setMsg({ tipo: "ok", t: t("guardado") });
      alGuardar(r);
    } catch (err) {
      setMsg({ tipo: "error", t: err instanceof Error ? err.message : String(err) });
    } finally {
      setGuardando(false);
    }
  }
  return (
    <form onSubmit={(e) => void guardar(e)} className="space-y-2 border-t border-borde pt-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="etiqueta" htmlFor="vpn-modo">{t("etiqueta")}</label>
          <select id="vpn-modo" className="campo" value={a.vpn} onChange={(e) => setA({ ...a, vpn: e.target.value as Ajustes["vpn"] })}>
            <option value="apagado">{t("opcionApagado")}</option>
            <option value="requerido">{t("opcionRequerido")}</option>
          </select>
        </div>
        <div>
          <label className="etiqueta" htmlFor="vpn-ip">{t("ipEsperada")}</label>
          <input id="vpn-ip" className="campo font-mono" value={a.ipEsperada} placeholder="203.0.113.7" inputMode="decimal" autoComplete="off"
            onChange={(e) => setA({ ...a, ipEsperada: e.target.value })} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="vpn-pais">{t("paisEsperado")}</label>
          <input id="vpn-pais" className="campo font-mono uppercase" value={a.paisEsperado} placeholder="AR" maxLength={2} autoComplete="off"
            onChange={(e) => setA({ ...a, paisEsperado: e.target.value.toUpperCase() })} />
        </div>
      </div>
      <p className="text-xs text-tenue">{t("ayuda")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="boton boton-primario" disabled={guardando}>{t("guardarAjustes")}</button>
        {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      </div>
    </form>
  );
}

function BarraVpn({ ajustes, vpn, alCambiar }: { ajustes: Ajustes; vpn: Vpn; alCambiar: () => void }) {
  const t = useTranslations("ajustes.cuentas");
  const fr = useFraseServidor();
  const [medido, setMedido] = useState<{ ajustes: Ajustes; vpn: Vpn } | null>(null);
  const [midiendo, setMidiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  // La medición forzada gana hasta que el sondeo traiga una más nueva.
  const actual = medido && (medido.vpn.salida?.medido ?? "") > (vpn.salida?.medido ?? "") ? medido.vpn : vpn;
  const e = { texto: t(`vpn.${actual.estado}`), color: COLOR_VPN[actual.estado] };
  async function medir() {
    setMidiendo(true);
    setError(null);
    try {
      setMedido(await pedir<{ ajustes: Ajustes; vpn: Vpn }>("/api/red"));
      alCambiar();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMidiendo(false);
    }
  }
  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="vpn-titulo">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="vpn-titulo" className="font-medium">{t("vpn.titulo")} <span className={e.color}>{e.texto}</span></h2>
        {actual.salida?.ip && <span className="font-mono text-sm text-tenue">{actual.salida.pais ?? "??"} · {actual.salida.ip}</span>}
        <div className="ml-auto flex gap-2">
          <button type="button" className="boton" disabled={midiendo} onClick={() => void medir()}>{midiendo ? t("vpn.midiendo") : t("vpn.medirAhora")}</button>
          <button type="button" className="boton" aria-expanded={abierto} aria-controls="vpn-ajustes" onClick={() => setAbierto(!abierto)}>{t("vpn.ajustes")}</button>
        </div>
      </div>
      <p className="text-sm text-tenue">{textoVpn(actual, t, fr)}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {abierto && (
        <div id="vpn-ajustes">
          <FormAjustes inicial={medido?.ajustes ?? ajustes} alGuardar={(r) => { setMedido(r); alCambiar(); }} />
        </div>
      )}
    </section>
  );
}

function TarjetaCuenta({ c, red, puedeConectar, alCambiar, avisar, negocios }: {
  c: CuentaInfo; red: RedInfo; puedeConectar: boolean; alCambiar: () => void;
  avisar: (m: { tipo: "ok" | "error"; t: string }) => void;
  negocios: NegocioInfo[];
}) {
  const t = useTranslations("ajustes.cuentas.tarjeta");
  const tn = useTranslations("ajustes.cuentas.negocio");
  const fr = useFraseServidor();
  const [editando, setEditando] = useState(false);
  const [alias, setAlias] = useState(c.alias ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [sinFoto, setSinFoto] = useState(false);
  const [opciones, setOpciones] = useState(false);
  const nombre = c.alias ?? c.usuario;

  async function hacer(fn: () => Promise<unknown>, ok: string) {
    setOcupado(true);
    try {
      await fn();
      avisar({ tipo: "ok", t: ok });
      alCambiar();
      return true;
    } catch (e) {
      avisar({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setOcupado(false);
    }
  }
  const renombrar = async () => {
    const hecho = await hacer(() => pedir(`/api/cuentas/${c.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias }) }),
      alias.trim() ? t("ahoraSeLlama", { alias: alias.trim() }) : t("aliasQuitado"));
    if (hecho) setEditando(false);
  };
  const deCuenta = c.negocios ?? [];
  const nombreDe = (id: string) => negocios.find((n) => n.id === id)?.nombre ?? id;
  const cambiarNegocio = (valor: string) => {
    if (valor === "varios") return;
    void hacer(() => pedir(`/api/cuentas/${c.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ negocios: valor ? [valor] : [] }) }),
      valor ? tn("cambiado", { nombre, negocio: nombreDe(valor) }) : tn("quitado", { nombre }));
  };
  const desconectarla = () => {
    if (!confirm(t("confirmar", { nombre, red: red.nombre }))) return;
    void hacer(() => pedir(`/api/cuentas/${c.id}`, { method: "DELETE" }), t("desconectada", { nombre }));
  };

  const bien = c.estado === "conectada";
  const reconectar = puedeConectar
    ? <a className={`boton py-1 ${bien ? "" : "boton-primario"}`} href={enPc(`/api/cuentas/conectar/${red.id}?cuenta=${encodeURIComponent(c.id)}`)}>{t("reconectar")}</a>
    : <button type="button" className="boton py-1" disabled>{t("reconectar")}</button>;

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center gap-3">
        {c.avatarUrl && !sinFoto ? (
          // Si la foto no carga (la red la borró o cambió), queda la inicial en el mismo círculo.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.avatarUrl} alt={t("foto", { usuario: c.usuario })} referrerPolicy="no-referrer" width={40} height={40} onError={() => setSinFoto(true)} className="h-10 w-10 shrink-0 rounded-full bg-slate-800 object-cover" />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800" aria-hidden>{inicial(c.usuario)}</div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium" title={nombre}>{nombre}</p>
          {c.alias && <p className="truncate text-xs text-tenue" title={c.usuario}>{c.usuario}</p>}
        </div>
        <Estado valor={c.estado} />
        <button type="button" className="boton-redondo" aria-expanded={opciones} aria-controls={`opciones-${c.id}`} aria-label={t("opciones", { nombre })} title={t("opciones", { nombre })} onClick={() => setOpciones(!opciones)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
        </button>
      </div>
      {negocios.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <span className="shrink-0 text-tenue">{tn("deCuenta")}</span>
          <select className="campo min-w-0 max-w-xs flex-1 py-1" disabled={ocupado} value={deCuenta.length > 1 ? "varios" : (deCuenta[0] ?? "")} onChange={(e) => cambiarNegocio(e.target.value)}>
            <option value="">{tn("ninguno")}</option>
            {deCuenta.length > 1 && <option value="varios" disabled>{tn("varios", { lista: deCuenta.map(nombreDe).join(", ") })}</option>}
            {negocios.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
          </select>
        </label>
      )}
      {c.error && <p className="line-clamp-3 text-xs text-red-300" title={fr(c.error, true)}>{fr(c.error, true)}</p>}
      {/* Si la cuenta necesita atención, «Reconectar» queda a la vista; si está bien, va en las opciones. */}
      {!bien && (
        <div className="flex flex-wrap items-center gap-2">
          {reconectar}
          {c.estado === "desconectada" && <span className="min-w-0 flex-1 text-xs text-tenue">{t("sinPermiso")}</span>}
        </div>
      )}
      {opciones && (
        <div id={`opciones-${c.id}`} className="space-y-2 rounded-[var(--radius-control)] bg-elevado/50 p-3">
          {editando ? (
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void renombrar(); }}>
              <label className="sr-only" htmlFor={`alias-${c.id}`}>{t("aliasDe", { usuario: c.usuario })}</label>
              <input id={`alias-${c.id}`} className="campo min-w-0 flex-1 py-1" value={alias} maxLength={80} placeholder="GTA VI Shorts" onChange={(e) => setAlias(e.target.value)} />
              <button type="submit" className="boton boton-primario py-1" disabled={ocupado}>{t("guardar")}</button>
              <button type="button" className="boton py-1" onClick={() => { setAlias(c.alias ?? ""); setEditando(false); }}>{t("cancelar")}</button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="boton py-1" disabled={ocupado} onClick={() => setEditando(true)}>{t("renombrar")}</button>
              {bien && reconectar}
              {c.estado !== "desconectada" && <button type="button" className="boton boton-peligro py-1" disabled={ocupado} onClick={desconectarla}>{t("desconectar")}</button>}
            </div>
          )}
          {c.estado !== "desconectada" && <p className="text-xs text-tenue">{c.expira ? t("vence", { fecha: fecha(c.expira) }) : t("noVence")}</p>}
        </div>
      )}
      {c.publicaciones.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-tenue">{t("publicaciones", { n: c.publicaciones.length })}</summary>
          <ul className="mt-2 space-y-1">
            {c.publicaciones.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <Estado valor={p.estado} />
                {p.urlExterna ? <a className="min-w-0 text-acento hover:underline" href={p.urlExterna} target="_blank" rel="noreferrer">{p.titulo}</a> : <span className="min-w-0">{p.titulo}</span>}
                <span className="text-tenue">{fecha(p.creado)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function SeccionRed({ red, cuentas, vpn, bloqueada, alCambiar, avisar, alPreparar, negocios, para }: {
  alPreparar: (red: string) => void;
  negocios: NegocioInfo[];
  /** El negocio elegido arriba: filtra la lista y recibe lo que se conecte. */
  para: NegocioInfo | null;
  red: RedInfo; cuentas: CuentaInfo[]; vpn: Vpn; bloqueada: boolean; alCambiar: () => void;
  avisar: (m: { tipo: "ok" | "error"; t: string }) => void;
}) {
  const t = useTranslations("ajustes.cuentas");
  const fr = useFraseServidor();
  const tn = useTranslations("ajustes.cuentas.negocio");
  const tOtra = useTranslations("ajustes.cuentas.otraCuenta");
  const puedeConectar = red.configurada && vpn.ok;
  const conectar = enPc(`/api/cuentas/conectar/${red.id}${para ? `?negocio=${encodeURIComponent(para.id)}` : ""}`);
  const hay = cuentas.length > 0;
  const textoConectar = hay ? t("red.conectarOtra") : t("red.conectar", { red: red.nombre });
  const etiqueta = hay ? t("red.conectarOtraDe", { red: red.nombre }) : undefined;
  const claseConectar = `boton shrink-0 ${hay ? "" : "boton-primario"}`;
  return (
    <section className="tarjeta flex min-w-0 flex-col gap-3 p-4" aria-labelledby={`red-${red.id}`}>
      <div className="flex items-center gap-3">
        <LogoRed id={red.id} />
        <div className="min-w-0 flex-1">
          <h2 id={`red-${red.id}`} className="truncate font-medium">{red.nombre}</h2>
          {hay && <p className="text-xs text-tenue">{t("red.cuantas", { n: cuentas.length })}</p>}
        </div>
        {red.configurada && (
          puedeConectar
            ? <a className={claseConectar} href={conectar} aria-label={etiqueta}>{textoConectar}</a>
            : <button type="button" className={claseConectar} disabled aria-label={etiqueta} title={fr(vpn.detalle)}>{textoConectar}</button>
        )}
      </div>
      {!red.configurada && bloqueada && (
        <p className="text-sm text-amber-300">{t("red.protegerPrimero")}</p>
      )}
      {!red.configurada && !bloqueada && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton" onClick={() => alPreparar(red.id)}>{t("red.conectar", { red: red.nombre })}</button>
          <p className="min-w-0 flex-1 text-sm text-tenue">{t("red.primeraVez")}</p>
        </div>
      )}
      {red.configurada && !vpn.ok && <p className="text-xs text-amber-300">{t("red.noSePuede", { detalle: fr(vpn.detalle) })}</p>}
      {hay ? (
        <ul className="divide-y divide-borde border-t border-borde">
          {cuentas.map((c) => <TarjetaCuenta key={c.id} c={c} red={red} puedeConectar={puedeConectar} alCambiar={alCambiar} avisar={avisar} negocios={negocios} />)}
        </ul>
      ) : red.configurada && <p className="text-sm text-tenue">{para ? tn("sinCuentas", { negocio: para.nombre }) : t("red.sinCuentas")}</p>}
      <div className="mt-auto space-y-2">
        {red.configurada && esRedConAyuda(red.id) && (
          hay ? (
            <details className="text-sm">
              <summary className="cursor-pointer text-acento">{t("red.ayudaOtra")}</summary>
              <p className="mt-2 text-tenue">{tOtra(red.id)}</p>
            </details>
          ) : <CrearCuenta id={red.id} nombre={red.nombre} />
        )}
        {red.id === "youtube" && red.configurada && (
          // Exigido por las políticas para desarrolladores de los Servicios de API de YouTube: siempre a la vista.
          <p className="text-xs text-tenue">
            {t.rich("red.youtube", {
              terminos: (c) => <a className="text-acento underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">{c}</a>,
              privacidad: (c) => <a className="text-acento underline" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">{c}</a>,
              seguridad: (c) => <a className="text-acento underline" href="https://security.google.com/settings/security/permissions" target="_blank" rel="noreferrer">{c}</a>,
            })}
          </p>
        )}
      </div>
    </section>
  );
}

/** El dibujo de cada red en su color, para encontrarla de un vistazo. */
const LOGOS: Record<string, { fondo: string; trazo: string }> = {
  youtube: { fondo: "bg-[#ff0033]", trazo: "M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15V9l5.2 3L10 15Z" },
  tiktok: { fondo: "bg-black", trazo: "M16.6 3h-3.3v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.5a6 6 0 1 0 5.1 5.9V9.1A7.6 7.6 0 0 0 21 10.5V7.2A4.4 4.4 0 0 1 16.6 3Z" },
  instagram: { fondo: "bg-gradient-to-tr from-[#feda75] via-[#d62976] to-[#4f5bd5]", trazo: "M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3H8Zm4 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm4.7-3.3a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z" },
  facebook: { fondo: "bg-[#0866ff]", trazo: "M14 21.5V14h2.6l.4-3.1h-3V9c0-.9.3-1.5 1.6-1.5H17V4.7a20 20 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.2H8V14h2.6v7.5H14Z" },
};

function LogoRed({ id }: { id: string }) {
  const l = LOGOS[id];
  if (!l) return null;
  return (
    <span className={`siempre-oscuro flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] ring-1 ring-white/10 ${l.fondo}`} aria-hidden>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="#fff" fillRule="evenodd"><path d={l.trazo} /></svg>
    </span>
  );
}

const REDES_CON_AYUDA = ["youtube", "tiktok", "instagram", "facebook"] as const;
function esRedConAyuda(id: string): id is (typeof REDES_CON_AYUDA)[number] {
  return (REDES_CON_AYUDA as readonly string[]).includes(id);
}

/** Las páginas oficiales para crear la cuenta y, donde hace falta, el canal o la página. */
const CREAR: Record<(typeof REDES_CON_AYUDA)[number], { cuenta: string; pagina: string }> = {
  youtube: { cuenta: "https://accounts.google.com/signup", pagina: "https://www.youtube.com/create_channel" },
  tiktok: { cuenta: "https://www.tiktok.com/signup", pagina: "https://www.tiktok.com/signup" },
  instagram: { cuenta: "https://www.instagram.com/accounts/emailsignup/", pagina: "https://www.facebook.com/pages/create" },
  facebook: { cuenta: "https://www.facebook.com/r.php", pagina: "https://www.facebook.com/pages/create" },
};

function CrearCuenta({ id, nombre }: { id: (typeof REDES_CON_AYUDA)[number]; nombre: string }) {
  const t = useTranslations("ajustes.cuentas.crearCuenta");
  const enlace = (href: string) => function Enlace(c: React.ReactNode) {
    return <a className="text-acento underline" href={href} target="_blank" rel="noreferrer">{c}</a>;
  };
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-acento">{t("titulo", { red: nombre })}</summary>
      <p className="mt-2 max-w-prose text-tenue">{t.rich(id, { cuenta: enlace(CREAR[id].cuenta), pagina: enlace(CREAR[id].pagina) })}</p>
    </details>
  );
}

/** Elegir el negocio: filtra las cuentas y lo que se conecte queda en él. */
function ElegirNegocio({ negocios, valor, cambiar }: { negocios: NegocioInfo[]; valor: string; cambiar: (v: string) => void }) {
  const t = useTranslations("ajustes.cuentas.negocio");
  const elegido = negocios.find((n) => n.id === valor);
  return (
    <div className="space-y-1">
      <label className="flex flex-wrap items-center gap-2">
        <span className="etiqueta">{t("etiqueta")}</span>
        <select className="campo max-w-xs" value={valor} onChange={(e) => cambiar(e.target.value)}>
          <option value="">{t("todos")}</option>
          {negocios.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
        </select>
      </label>
      <p className="text-xs text-tenue">{elegido ? t("ayudaUno", { negocio: elegido.nombre }) : t("ayudaTodos")}</p>
    </div>
  );
}

export function Cuentas({ ok, error, aviso, para }: { ok: string | null; error: string | null; aviso: string | null; para?: string | null }) {
  const t = useTranslations("ajustes.cuentas");
  const fr = useFraseServidor();
  const { datos, error: errorCarga, recargar } = useSondeo<DatosCuentas>("/api/cuentas", 30_000, undefined, { recordar: true });
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  const [vuelta] = useState(() => ({ ok, error, aviso, para }));
  // «?negocio=<id>» (desde Mi negocio → Marketing) abre Cuentas ya en ese negocio.
  const [negocioElegido, setNegocioElegido] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("negocio") ?? ""));
  const [conexion, setConexion] = useState<{ abierto: boolean; red: string | null }>({ abierto: false, red: null });
  const preparar = (red: string) => {
    setConexion({ abierto: true, red });
    setTimeout(() => document.getElementById("ajustes-conexion")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  // El resultado del OAuth llega en la URL: se muestra una vez y se limpia para que no quede al recargar.
  useEffect(() => {
    if (ok || error || aviso || para) window.history.replaceState(null, "", "/cuentas");
  }, [ok, error, aviso, para]);

  const n = Number(vuelta.ok);
  const negocios = datos?.negocios ?? [];
  const para0 = negocios.find((x) => x.id === negocioElegido) ?? null;

  const enPrueba = (datos?.redes ?? []).filter((r) => r.enPrueba).map((r) => r.nombre);
  const lista = new Intl.ListFormat(useLocale(), { type: "conjunction" });

  function ajustesConexion() {
    return (
      datos && (
        <>
          <AvisoPrivados alCambiar={() => void recargar()} />
          {/* El VPN sólo sale arriba si está frenando algo; lo demás vive en «Ajustes de conexión». */}
          {!datos.vpn.ok && <BarraVpn ajustes={datos.ajustes} vpn={datos.vpn} alCambiar={() => void recargar()} />}
          {negocios.length > 0 && <ElegirNegocio negocios={negocios} valor={para0?.id ?? ""} cambiar={setNegocioElegido} />}
          {enPrueba.length > 0 && <p className="text-sm text-tenue">{t("enPrueba", { redes: lista.format(enPrueba), n: enPrueba.length })}</p>}
          <div className="grid gap-4 lg:grid-cols-2 min-[112rem]:grid-cols-4">
          {datos.redes.map((r) => (
            <SeccionRed key={r.id} red={r} cuentas={datos.cuentas.filter((c) => c.red === r.id && (!para0 || (c.negocios ?? []).includes(para0.id)))} vpn={datos.vpn} bloqueada={!!datos.privadosBloquean} alCambiar={() => void recargar()} avisar={setMsg} alPreparar={preparar} negocios={negocios} para={para0} />
          ))}
          </div>
          <details id="ajustes-conexion" className="rounded-lg border border-borde p-3" open={conexion.abierto}
            onToggle={(e) => { const abierto = e.currentTarget.open; setConexion((c) => ({ ...c, abierto })); }}>
            <summary className="cursor-pointer text-sm font-medium">{t("ajustesConexion")}</summary>
            <div className="mt-3 space-y-4">
              <AppsRedes key={conexion.red} abrir={conexion.red} alCambiar={() => void recargar()} />
              {datos.vpn.ok && <BarraVpn ajustes={datos.ajustes} vpn={datos.vpn} alCambiar={() => void recargar()} />}
            </div>
          </details>
        </>
      )
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="text-sm text-tenue">
          {t("intro")}
        </p>
      </header>
      {vuelta.ok && <Aviso tipo="ok">{vuelta.para ? t("seConectoPara", { n, negocio: vuelta.para }) : t("seConecto", { n })}</Aviso>}
      {vuelta.aviso && <Aviso tipo="alerta">{fr(vuelta.aviso, true)}</Aviso>}
      {vuelta.error && <Aviso tipo="error">{t("noSePudo", { error: fr(vuelta.error, true) })}</Aviso>}
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      {errorCarga && !datos && <Aviso tipo="error">{errorCarga}</Aviso>}
      {!datos && !errorCarga && <p className="text-tenue">{t("cargando")}</p>}
      {ajustesConexion()}
    </div>
  );
}
