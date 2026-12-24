"use client";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useEffect, useState } from "react";
import type { Traductor } from "@/i18n/ajustes";
import { AvisoPrivados } from "./aviso-privados";
import { AppsRedes } from "./apps-redes";
import { Aviso, Estado, fecha, inicial, pedir, useSondeo } from "./comun";
import { useNegocios } from "./use-negocios";
import { alcance } from "@/lib/negocios";
import { enPc } from "@/lib/web";
import { esBorradorDeGeeper, leerOpciones, privacidadEfectiva, type OpcionesPublicar } from "@/servicios/redes/opciones";
import type { Privacidad } from "@/servicios/redes/tipos";
import { NotaPrivacidad, OpcionesRed, SelectorPrivacidad, Texto } from "./opciones-publicar";
import { Ventana } from "./ventana";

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
  /** Cómo publica (opciones.ts). */
  publicar?: OpcionesPublicar;
  publicaciones: { id: string; estado: string; titulo: string; urlExterna: string | null; creado: string; trabajoId?: string | null; idExterno?: string | null }[];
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
        {(abierto || actual.estado !== "apagado") && actual.salida?.ip && <span className="font-mono text-sm text-tenue">{actual.salida.pais ?? "??"} · {actual.salida.ip}</span>}
        <div className="ml-auto flex gap-2">
          {(abierto || actual.estado !== "apagado") && <button type="button" className="boton py-1 text-sm" disabled={midiendo} onClick={() => void medir()}>{midiendo ? t("vpn.midiendo") : t("vpn.medirAhora")}</button>}
          <button type="button" className="boton py-1 text-sm" aria-expanded={abierto} aria-controls="vpn-ajustes" onClick={() => setAbierto(!abierto)}>{t("vpn.ajustes")}</button>
        </div>
      </div>
      {(abierto || actual.estado !== "apagado") && <p className="text-sm text-tenue">{textoVpn(actual, t, fr)}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {abierto && (
        <div id="vpn-ajustes">
          <FormAjustes inicial={medido?.ajustes ?? ajustes} alGuardar={(r) => { setMedido(r); alCambiar(); }} />
        </div>
      )}
    </section>
  );
}

const enviarCambio = (id: string, cuerpo: unknown) => pedir(`/api/cuentas/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
const FILA = "flex items-center gap-3 text-sm";
const ROTULO = "w-24 shrink-0 text-tenue";

function Foto({ c }: { c: CuentaInfo }) {
  const t = useTranslations("ajustes.cuentas.tarjeta");
  const [sinFoto, setSinFoto] = useState(false);
  // Si la foto no carga (la red la borró o cambió), queda la inicial en el mismo círculo.
  return c.avatarUrl && !sinFoto
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={c.avatarUrl} alt={t("foto", { usuario: c.usuario })} referrerPolicy="no-referrer" width={40} height={40} onError={() => setSinFoto(true)} className="h-10 w-10 shrink-0 rounded-full bg-slate-800 object-cover" />
    : <span className="siempre-oscuro flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-slate-100" aria-hidden>{inicial(c.usuario)}</span>;
}

/** Una cuenta en una línea: quién es, de qué negocio y cómo publica. Al tocarla se abre todo lo demás. */
function FilaCuenta({ c, red, puedeConectar, alCambiar, avisar, negocios }: {
  c: CuentaInfo; red: RedInfo; puedeConectar: boolean; alCambiar: () => void;
  avisar: (m: { tipo: "ok" | "error"; t: string }) => void;
  negocios: NegocioInfo[];
}) {
  const t = useTranslations("ajustes.cuentas.tarjeta");
  const tn = useTranslations("ajustes.cuentas.negocio");
  const tp = useTranslations("ajustes.publicar.privacidad");
  const fr = useFraseServidor();
  const [abierta, setAbierta] = useState(false);
  const nombre = c.alias ?? c.usuario;
  const bien = c.estado === "conectada";
  const deCuenta = (c.negocios ?? []).map((id) => negocios.find((n) => n.id === id)?.nombre ?? id);
  const privacidad = tp(privacidadEfectiva(leerOpciones(c.publicar), red.privacidades as Privacidad[]));
  return (
    <li className="py-1">
      <button type="button" className="fila-cuenta" aria-haspopup="dialog" aria-label={t("opciones", { nombre })} onClick={() => setAbierta(true)}>
        <Foto c={c} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium" title={nombre}>{nombre}</span>
          <span className="block truncate text-xs text-tenue">
            {negocios.length > 0 && (deCuenta.length ? `${deCuenta.join(", ")} · ` : <><span className="text-acento">{tn("elegir")}</span>{" · "}</>)}{privacidad}
          </span>
        </span>
        {!bien && <Estado valor={c.estado} />}
        <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-tenue" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
      </button>
      {/* Si la cuenta necesita atención, el motivo y «Reconectar» quedan a la vista. */}
      {!bien && (
        <div className="space-y-2 pb-2">
          <p className="line-clamp-3 text-xs text-tenue">{c.error ? fr(c.error, true) : t("sinPermiso")}</p>
          <Reconectar c={c} red={red} puede={puedeConectar} />
        </div>
      )}
      <Ventana abierta={abierta} cerrar={() => setAbierta(false)} titulo={nombre} ancho="32rem">
        <FichaCuenta c={c} red={red} puedeConectar={puedeConectar} alCambiar={alCambiar} negocios={negocios} alDesconectar={(m) => { setAbierta(false); avisar(m); }} />
      </Ventana>
    </li>
  );
}

function Reconectar({ c, red, puede }: { c: CuentaInfo; red: RedInfo; puede: boolean }) {
  const t = useTranslations("ajustes.cuentas.tarjeta");
  const clase = `boton py-1 text-sm ${c.estado === "conectada" ? "" : "boton-primario"}`;
  return puede
    ? <a className={clase} href={enPc(`/api/cuentas/conectar/${red.id}?cuenta=${encodeURIComponent(c.id)}`)}>{t("reconectar")}</a>
    : <button type="button" className={clase} disabled>{t("reconectar")}</button>;
}

/** Todo lo de una cuenta. Cada cambio se guarda solo. */
function FichaCuenta({ c, red, puedeConectar, alCambiar, alDesconectar, negocios }: {
  c: CuentaInfo; red: RedInfo; puedeConectar: boolean; alCambiar: () => void;
  alDesconectar: (m: { tipo: "ok" | "error"; t: string }) => void;
  negocios: NegocioInfo[];
}) {
  const t = useTranslations("ajustes.cuentas.tarjeta");
  const tn = useTranslations("ajustes.cuentas.negocio");
  const to = useTranslations("ajustes.opcionesPublicar");
  const tb = useTranslations("ajustes.publicar");
  const [estado, setEstado] = useState<{ tipo: "guardando" | "ok" } | { tipo: "error"; t: string } | null>(null);
  // Lo recién cambiado se ve al momento; la lista del servidor llega después.
  const [cambios, setCambios] = useState<Partial<OpcionesPublicar>>({});
  const [deAhora, setDeAhora] = useState<string[] | null>(null);
  const publicar = { ...leerOpciones(c.publicar), ...cambios };
  const deCuenta = deAhora ?? c.negocios ?? [];
  const nombreDe = (id: string) => negocios.find((n) => n.id === id)?.nombre ?? id;

  async function guardar(cuerpo: unknown) {
    setEstado({ tipo: "guardando" });
    try {
      await enviarCambio(c.id, cuerpo);
      setEstado({ tipo: "ok" });
      alCambiar();
      return true;
    } catch (e) {
      setEstado({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
      return false;
    }
  }
  const cambiarPublicar = async (x: Partial<OpcionesPublicar>) => {
    setCambios((v) => ({ ...v, ...x }));
    if (!(await guardar({ publicar: x }))) setCambios((v) => Object.fromEntries(Object.entries(v).filter(([k]) => !(k in x))));
  };
  const cambiarNegocio = async (valor: string) => {
    const lista = valor ? [valor] : [];
    setDeAhora(lista);
    if (!(await guardar({ negocios: lista }))) setDeAhora(null);
  };
  const publicarBorrador = async (id: string) => {
    if (!confirm(tb("confirmarPublicar", { cuenta: c.alias ?? c.usuario }))) return;
    setEstado({ tipo: "guardando" });
    try {
      await pedir(`/api/publicaciones/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "publicar" }) });
      setEstado(null);
      alCambiar();
    } catch (e) {
      setEstado({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    }
  };
  const desconectar = async () => {
    const nombre = c.alias ?? c.usuario;
    if (!confirm(t("confirmar", { nombre, red: red.nombre }))) return;
    setEstado({ tipo: "guardando" });
    try {
      await pedir(`/api/cuentas/${c.id}`, { method: "DELETE" });
      alCambiar();
      alDesconectar({ tipo: "ok", t: t("desconectada", { nombre }) });
    } catch (e) {
      setEstado({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="space-y-4">
      <p className="-mt-3 flex justify-between gap-3 text-sm text-tenue">
        <span className="min-w-0 truncate">{red.nombre}{c.alias ? ` · ${c.usuario}` : ""}</span>
        <span role="status" className="shrink-0">{estado?.tipo === "guardando" ? t("guardando") : estado?.tipo === "ok" ? t("guardado") : ""}</span>
      </p>
      {estado?.tipo === "error" && <Aviso tipo="error">{estado.t}</Aviso>}
      <div className="space-y-2">
        {negocios.length > 0 && (
          <div className={FILA}>
            <label className={ROTULO} htmlFor={`negocio-${c.id}`}>{tn("etiqueta")}</label>
            <select id={`negocio-${c.id}`} className="campo min-w-0 flex-1 py-1" value={deCuenta.length > 1 ? "varios" : (deCuenta[0] ?? "")} onChange={(e) => void cambiarNegocio(e.target.value)}>
              <option value="">{tn("ninguno")}</option>
              {deCuenta.length > 1 && <option value="varios" disabled>{tn("varios", { lista: deCuenta.map(nombreDe).join(", ") })}</option>}
              {negocios.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
            </select>
          </div>
        )}
        <div className={FILA}>
          <label className={ROTULO} htmlFor={`privacidad-${c.id}`}>{to("sePublica")}</label>
          <SelectorPrivacidad id={`privacidad-${c.id}`} red={red} valor={publicar.privacidad} cambiar={(privacidad) => void cambiarPublicar({ privacidad })} />
        </div>
        <NotaPrivacidad red={red} valor={publicar.privacidad} />
      </div>
      <details className="border-t border-borde pt-3 text-sm">
        <summary className="cursor-pointer font-medium">{to("mas")}</summary>
        <div className="mt-3 space-y-3">
          <OpcionesRed pre={`op-${c.id}`} red={red} valor={publicar} cambiar={(x) => void cambiarPublicar(x)} conPie />
          <Texto id={`alias-${c.id}`} etiqueta={t("alias")} valor={c.alias ?? ""} max={80} ejemplo={c.usuario} cambiar={(alias) => void guardar({ alias })} />
        </div>
      </details>
      {c.publicaciones.length > 0 && (
        <details className="border-t border-borde pt-3 text-sm">
          <summary className="cursor-pointer font-medium">{t("publicaciones", { n: c.publicaciones.length })}</summary>
          <ul className="mt-2 space-y-1 text-xs">
            {c.publicaciones.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <Estado valor={p.estado} />
                {p.urlExterna ? <a className="min-w-0 text-acento hover:underline" href={p.urlExterna} target="_blank" rel="noreferrer">{p.titulo}</a> : <span className="min-w-0">{p.titulo}</span>}
                <span className="text-tenue">{fecha(p.creado)}</span>
                {esBorradorDeGeeper(p) && <button type="button" className="boton ml-auto py-0.5 text-xs" disabled={estado?.tipo === "guardando"} onClick={() => void publicarBorrador(p.id)}>{tb("publicarBorrador")}</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-4">
        <Reconectar c={c} red={red} puede={puedeConectar} />
        {c.estado !== "desconectada" && <button type="button" className="boton boton-peligro py-1 text-sm" disabled={estado?.tipo === "guardando"} onClick={() => void desconectar()}>{t("desconectar")}</button>}
      </div>
    </div>
  );
}

/** Lo que hay que saber antes de conectar, justo cuando hace falta: para qué negocio, con qué cuenta y cómo crearla. */
function VentanaConectar({ red, hay, negocios, para, abierta, cerrar }: { red: RedInfo; hay: boolean; negocios: NegocioInfo[]; para: string; abierta: boolean; cerrar: () => void }) {
  const t = useTranslations("ajustes.cuentas");
  const tn = useTranslations("ajustes.cuentas.negocio");
  const tOtra = useTranslations("ajustes.cuentas.otraCuenta");
  const [elegido, setElegido] = useState<string | null>(null);
  const negocio = elegido ?? para;
  return (
    <Ventana abierta={abierta} cerrar={cerrar} titulo={t("red.conectar", { red: red.nombre })} ancho="30rem">
      {negocios.length > 0 && (
        <div className={FILA}>
          <label className={ROTULO} htmlFor={`para-${red.id}`}>{tn("etiqueta")}</label>
          <select id={`para-${red.id}`} className="campo min-w-0 flex-1 py-1" value={negocio} onChange={(e) => setElegido(e.target.value)}>
            <option value="">{tn("ninguno")}</option>
            {negocios.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
          </select>
        </div>
      )}
      {(hay || red.id === "instagram") && esRedConAyuda(red.id) && <p className="text-sm text-tenue">{tOtra(red.id)}</p>}
      {red.enPrueba && <p className="text-sm text-tenue">{t("enPrueba", { red: red.nombre })}</p>}
      {esRedConAyuda(red.id) && <CrearCuenta id={red.id} nombre={red.nombre} />}
      <a className="boton boton-primario w-full" href={enPc(`/api/cuentas/conectar/${red.id}${negocio ? `?negocio=${encodeURIComponent(negocio)}` : ""}`)}>{t("red.continuar", { red: red.nombre })}</a>
      <p className="text-center text-xs text-tenue">{t("red.oficial")}</p>
    </Ventana>
  );
}

function SeccionRed({ red, cuentas, vpn, bloqueada, alCambiar, avisar, alPreparar, negocios, filtro, para }: {
  alPreparar: (red: string) => void;
  negocios: NegocioInfo[];
  /** El negocio elegido arriba, si hay uno. */
  filtro: NegocioInfo | null;
  /** El negocio que se propone al conectar. */
  para: string;
  red: RedInfo; cuentas: CuentaInfo[]; vpn: Vpn; bloqueada: boolean; alCambiar: () => void;
  avisar: (m: { tipo: "ok" | "error"; t: string }) => void;
}) {
  const t = useTranslations("ajustes.cuentas");
  const fr = useFraseServidor();
  const tn = useTranslations("ajustes.cuentas.negocio");
  const [conectando, setConectando] = useState(false);
  const hay = cuentas.length > 0;
  const bloqueo = !red.configurada ? (bloqueada ? t("red.protegerPrimero") : null) : vpn.ok ? null : t("red.noSePuede", { detalle: fr(vpn.detalle) });
  return (
    <section className="tarjeta min-w-0 px-4 pb-2 pt-4 max-sm:pb-0 max-sm:pt-2" aria-labelledby={`red-${red.id}`}>
      <div className="flex items-center gap-3 pb-2">
        <LogoRed id={red.id} />
        <h2 id={`red-${red.id}`} className="min-w-0 flex-1 truncate font-medium">{red.nombre}</h2>
        <button type="button" className={`boton shrink-0 py-1 text-sm ${hay ? "" : "boton-primario"}`} disabled={!!bloqueo} aria-label={hay ? t("red.conectarOtraDe", { red: red.nombre }) : t("red.conectar", { red: red.nombre })}
          onClick={() => (red.configurada ? setConectando(true) : alPreparar(red.id))}>{hay ? t("red.agregar") : t("red.conectarCorto")}</button>
      </div>
      {bloqueo && <p className="pb-2 text-xs text-amber-300">{bloqueo}</p>}
      {hay ? (
        <ul className="divide-y divide-borde border-t border-borde">
          {cuentas.map((c) => <FilaCuenta key={c.id} c={c} red={red} puedeConectar={red.configurada && vpn.ok} alCambiar={alCambiar} avisar={avisar} negocios={negocios} />)}
        </ul>
      ) : <p className="border-t border-borde py-4 text-sm text-tenue">{filtro ? tn("sinCuentas", { negocio: filtro.nombre }) : t("red.sinCuentas")}</p>}
      <VentanaConectar red={red} hay={hay} negocios={negocios} para={para} abierta={conectando} cerrar={() => setConectando(false)} />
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

export function Cuentas({ ok, error, aviso, para }: { ok: string | null; error: string | null; aviso: string | null; para?: string | null }) {
  const t = useTranslations("ajustes.cuentas");
  const fr = useFraseServidor();
  const { datos, error: errorCarga, recargar } = useSondeo<DatosCuentas>("/api/cuentas", 30_000, undefined, { recordar: true });
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  const [vuelta] = useState(() => ({ ok, error, aviso, para }));
  // «?negocio=<id>» (desde Mi negocio → Marketing) abre Cuentas ya en ese negocio.
  // Si no, en la marca en uso. Las cuentas sin marca se ven siempre: falta decir de quién son.
  const [negocioElegido, setNegocioElegido] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("negocio")));
  const { lista } = useNegocios();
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
  const para0 = negocios.find((x) => x.id === (negocioElegido ?? (negocios.length > 1 ? datos?.negocioActivo : ""))) ?? null;
  const suyos = para0 && (lista ? alcance(lista, para0.id) : new Set([para0.id]));
  const deAqui = (c: CuentaInfo) => !suyos || !c.negocios?.length || c.negocios.some((id) => suyos.has(id));

  function ajustesConexion() {
    return (
      datos && (
        <>
          <AvisoPrivados alCambiar={() => void recargar()} />
          {/* El VPN sólo sale arriba si está frenando algo; lo demás vive en «Ajustes de conexión». */}
          {!datos.vpn.ok && <BarraVpn ajustes={datos.ajustes} vpn={datos.vpn} alCambiar={() => void recargar()} />}
          <div className="grid gap-2 lg:grid-cols-2 lg:gap-4 min-[112rem]:grid-cols-4">
          {datos.redes.map((r) => (
            <SeccionRed key={r.id} red={r} cuentas={datos.cuentas.filter((c) => c.red === r.id && deAqui(c))} vpn={datos.vpn} bloqueada={!!datos.privadosBloquean} alCambiar={() => void recargar()} avisar={setMsg} alPreparar={preparar} negocios={negocios} filtro={para0} para={para0?.id ?? datos.negocioActivo ?? ""} />
          ))}
          </div>
          <details id="ajustes-conexion" open={conexion.abierto}
            onToggle={(e) => { const abierto = e.currentTarget.open; setConexion((c) => ({ ...c, abierto })); }}>
            <summary className="cursor-pointer text-sm text-tenue">{t("ajustesConexion")}</summary>
            <div className="mt-3 max-w-3xl space-y-4">
              <AppsRedes key={conexion.red} abrir={conexion.red} incluidas={datos.redes.filter((r) => r.configurada).map((r) => r.id)} alCambiar={() => void recargar()} />
              {datos.vpn.ok && <BarraVpn ajustes={datos.ajustes} vpn={datos.vpn} alCambiar={() => void recargar()} />}
            </div>
          </details>
          {datos.redes.some((r) => r.id === "youtube" && r.configurada) && (
            // Exigido por las políticas para desarrolladores de los Servicios de API de YouTube: siempre a la vista.
            <p className="text-xs text-tenue">
              {t.rich("red.youtube", {
                terminos: (c) => <a className="text-acento underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">{c}</a>,
                privacidad: (c) => <a className="text-acento underline" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">{c}</a>,
                seguridad: (c) => <a className="text-acento underline" href="https://security.google.com/settings/security/permissions" target="_blank" rel="noreferrer">{c}</a>,
              })}
            </p>
          )}
        </>
      )
    );
  }

  return (
    <div className="space-y-3 lg:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        {negocios.length > 1 && (
          <div className="w-48 sm:w-56"><select className="campo py-1.5 text-sm" aria-label={t("negocio.filtro")} value={para0?.id ?? ""} onChange={(e) => setNegocioElegido(e.target.value)}>
            <option value="">{t("negocio.todos")}</option>
            {negocios.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select></div>
        )}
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
