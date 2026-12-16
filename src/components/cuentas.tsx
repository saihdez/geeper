"use client";
import { useTranslations } from "next-intl";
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
  publicaciones: { id: string; estado: string; titulo: string; urlExterna: string | null; creado: string }[];
}
export interface Ajustes { vpn: "apagado" | "requerido"; ipEsperada: string; paisEsperado: string }
export interface Vpn {
  ok: boolean;
  estado: "activo" | "caido" | "sin_dato" | "apagado" | "sin_configurar";
  detalle: string;
  salida: { ip: string | null; pais: string | null; fuente: string | null; medido: string } | null;
}
export interface DatosCuentas { cuentas: CuentaInfo[]; redes: RedInfo[]; ajustes: Ajustes; vpn: Vpn; privadosBloquean?: boolean }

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

function TarjetaCuenta({ c, red, puedeConectar, alCambiar, avisar }: {
  c: CuentaInfo; red: RedInfo; puedeConectar: boolean; alCambiar: () => void;
  avisar: (m: { tipo: "ok" | "error"; t: string }) => void;
}) {
  const t = useTranslations("ajustes.cuentas.tarjeta");
  const fr = useFraseServidor();
  const [editando, setEditando] = useState(false);
  const [alias, setAlias] = useState(c.alias ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [sinFoto, setSinFoto] = useState(false);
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
  const desconectarla = () => {
    if (!confirm(t("confirmar", { nombre, red: red.nombre }))) return;
    void hacer(() => pedir(`/api/cuentas/${c.id}`, { method: "DELETE" }), t("desconectada", { nombre }));
  };

  return (
    <li className="tarjeta flex gap-3 p-3">
      {c.avatarUrl && !sinFoto ? (
        // Si la foto no carga (la red la borró o cambió), queda la inicial en el mismo círculo.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.avatarUrl} alt={t("foto", { usuario: c.usuario })} referrerPolicy="no-referrer" width={48} height={48} onError={() => setSinFoto(true)} className="h-12 w-12 shrink-0 rounded-full bg-slate-800 object-cover" />
      ) : (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-800 text-lg" aria-hidden>{inicial(c.usuario)}</div>
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{nombre}</span>
          {c.alias && <span className="min-w-0 text-sm text-tenue">{c.usuario}</span>}
          <Estado valor={c.estado} />
        </div>
        {editando && (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void renombrar(); }}>
            <label className="sr-only" htmlFor={`alias-${c.id}`}>{t("aliasDe", { usuario: c.usuario })}</label>
            <input id={`alias-${c.id}`} className="campo min-w-0 flex-1 py-1" value={alias} maxLength={80} placeholder="GTA VI Shorts" onChange={(e) => setAlias(e.target.value)} />
            <button type="submit" className="boton boton-primario py-1" disabled={ocupado}>{t("guardar")}</button>
            <button type="button" className="boton py-1" onClick={() => { setAlias(c.alias ?? ""); setEditando(false); }}>{t("cancelar")}</button>
          </form>
        )}
        <p className="text-xs text-tenue">
          {c.estado === "desconectada" ? t("sinPermiso") : c.expira ? t("vence", { fecha: fecha(c.expira) }) : t("noVence")}
        </p>
        {c.error && <p className="line-clamp-3 text-xs text-red-300" title={fr(c.error, true)}>{fr(c.error, true)}</p>}
        {c.publicaciones.length > 0 && (
          <ul className="space-y-0.5 text-xs">
            {c.publicaciones.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <Estado valor={p.estado} />
                {p.urlExterna ? <a className="min-w-0 text-acento hover:underline" href={p.urlExterna} target="_blank" rel="noreferrer">{p.titulo}</a> : <span className="min-w-0">{p.titulo}</span>}
                <span className="text-tenue">{fecha(p.creado)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {!editando && <button type="button" className="boton py-1" disabled={ocupado} onClick={() => setEditando(true)}>{t("renombrar")}</button>}
          {puedeConectar
            ? <a className={`boton py-1 ${c.estado !== "conectada" ? "boton-primario" : ""}`} href={enPc(`/api/cuentas/conectar/${red.id}?cuenta=${encodeURIComponent(c.id)}`)}>{t("reconectar")}</a>
            : <button type="button" className="boton py-1" disabled>{t("reconectar")}</button>}
          {c.estado !== "desconectada" && <button type="button" className="boton boton-peligro py-1" disabled={ocupado} onClick={desconectarla}>{t("desconectar")}</button>}
        </div>
      </div>
    </li>
  );
}

function SeccionRed({ red, cuentas, vpn, bloqueada, alCambiar, avisar, alPreparar }: {
  alPreparar: (red: string) => void;
  red: RedInfo; cuentas: CuentaInfo[]; vpn: Vpn; bloqueada: boolean; alCambiar: () => void;
  avisar: (m: { tipo: "ok" | "error"; t: string }) => void;
}) {
  const t = useTranslations("ajustes.cuentas");
  const fr = useFraseServidor();
  const puedeConectar = red.configurada && vpn.ok;
  return (
    <section className="space-y-3" aria-labelledby={`red-${red.id}`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={`red-${red.id}`} className="text-lg font-medium">{red.nombre}</h2>
        <span className="text-xs text-tenue">{red.formatos.join(" · ")}</span>
        {red.configurada && (
          puedeConectar
            ? <a className="boton boton-primario ml-auto" href={enPc(`/api/cuentas/conectar/${red.id}`)}>{t("red.conectar", { red: red.nombre })}</a>
            : <button type="button" className="boton boton-primario ml-auto" disabled title={fr(vpn.detalle)}>{t("red.conectar", { red: red.nombre })}</button>
        )}
      </div>
      {!red.configurada && bloqueada && (
        <p className="text-sm text-amber-300">{t("red.protegerPrimero")}</p>
      )}
      {!red.configurada && !bloqueada && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton" onClick={() => alPreparar(red.id)}>{t("red.conectar", { red: red.nombre })}</button>
          <p className="text-sm text-tenue">{t("red.primeraVez")}</p>
        </div>
      )}
      {red.id === "youtube" && red.configurada && (
        // Exigido por las políticas para desarrolladores de los Servicios de API de YouTube.
        <p className="text-xs text-tenue">
          {t.rich("red.youtube", {
            terminos: (c) => <a className="text-acento underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">{c}</a>,
            privacidad: (c) => <a className="text-acento underline" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">{c}</a>,
            seguridad: (c) => <a className="text-acento underline" href="https://security.google.com/settings/security/permissions" target="_blank" rel="noreferrer">{c}</a>,
          })}
        </p>
      )}
      {red.configurada && !vpn.ok && <p className="text-xs text-amber-300">{t("red.noSePuede", { detalle: fr(vpn.detalle) })}</p>}
      {cuentas.length > 0 ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {cuentas.map((c) => <TarjetaCuenta key={c.id} c={c} red={red} puedeConectar={puedeConectar} alCambiar={alCambiar} avisar={avisar} />)}
        </ul>
      ) : red.configurada && <p className="text-sm text-tenue">{t("red.sinCuentas")}</p>}
    </section>
  );
}

export function Cuentas({ ok, error, aviso }: { ok: string | null; error: string | null; aviso: string | null }) {
  const t = useTranslations("ajustes.cuentas");
  const fr = useFraseServidor();
  const { datos, error: errorCarga, recargar } = useSondeo<DatosCuentas>("/api/cuentas", 30_000, undefined, { recordar: true });
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  const [vuelta] = useState(() => ({ ok, error, aviso }));
  const [conexion, setConexion] = useState<{ abierto: boolean; red: string | null }>({ abierto: false, red: null });
  const preparar = (red: string) => {
    setConexion({ abierto: true, red });
    setTimeout(() => document.getElementById("ajustes-conexion")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  // El resultado del OAuth llega en la URL: se muestra una vez y se limpia para que no quede al recargar.
  useEffect(() => {
    if (ok || error || aviso) window.history.replaceState(null, "", "/cuentas");
  }, [ok, error, aviso]);

  const n = Number(vuelta.ok);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="text-sm text-tenue">
          {t("intro")}
        </p>
      </header>
      {vuelta.ok && <Aviso tipo="ok">{t("seConecto", { n })}</Aviso>}
      {vuelta.aviso && <Aviso tipo="alerta">{fr(vuelta.aviso, true)}</Aviso>}
      {vuelta.error && <Aviso tipo="error">{t("noSePudo", { error: fr(vuelta.error, true) })}</Aviso>}
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      {errorCarga && !datos && <Aviso tipo="error">{errorCarga}</Aviso>}
      {!datos && !errorCarga && <p className="text-tenue">{t("cargando")}</p>}
      {datos && (
        <>
          <AvisoPrivados alCambiar={() => void recargar()} />
          {/* El VPN sólo sale arriba si está frenando algo; lo demás vive en «Ajustes de conexión». */}
          {!datos.vpn.ok && <BarraVpn ajustes={datos.ajustes} vpn={datos.vpn} alCambiar={() => void recargar()} />}
          {datos.redes.map((r) => (
            <SeccionRed key={r.id} red={r} cuentas={datos.cuentas.filter((c) => c.red === r.id)} vpn={datos.vpn} bloqueada={!!datos.privadosBloquean} alCambiar={() => void recargar()} avisar={setMsg} alPreparar={preparar} />
          ))}
          <details id="ajustes-conexion" className="rounded-lg border border-borde p-3" open={conexion.abierto}
            onToggle={(e) => { const abierto = e.currentTarget.open; setConexion((c) => ({ ...c, abierto })); }}>
            <summary className="cursor-pointer text-sm font-medium">{t("ajustesConexion")}</summary>
            <div className="mt-3 space-y-4">
              <AppsRedes key={conexion.red} abrir={conexion.red} alCambiar={() => void recargar()} />
              {datos.vpn.ok && <BarraVpn ajustes={datos.ajustes} vpn={datos.vpn} alCambiar={() => void recargar()} />}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
