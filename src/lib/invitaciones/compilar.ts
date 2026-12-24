/**
 * `invitacion.json` → `index.html` de un solo archivo (CSS, JS, letras, foto y audio dentro) y su `.ics`.
 * Función pura: no lee disco ni red; `construir.ts` le pasa los recursos ya leídos.
 *
 * Todo texto de la persona pasa por `esc` (o va en el JSON de datos con `<` escapado) y los enlaces se
 * arman aquí con valores ya validados por el esquema: nada del usuario entra como HTML.
 */
import { TIPOS_INFO } from "./catalogo";
import { nombreDeZona } from "./zonas";
import { instanteUTC, partesCuentaAtras, semanasDelMes, textosFecha } from "./calendario";
import { ics, mensajeConfirmacion, urlGoogleCalendar, urlMaps, urlReproductor, urlWaze, urlYoutubeOculto, type Evento } from "./enlaces";
import type { IconoMomento, Invitacion, Retoques } from "./esquema";
import { ordenarMomentos } from "./cronograma";
import { divisor, esquinas, estiloDe, pilaLetra, scriptParticulas, texturaFondo, type Estilo } from "./estilo";
import { datosEfecto, scriptEfectoSobre } from "./efecto-sobre";
import { cssEscenario, htmlEscenario, scriptEscenario, semillaDe } from "./escenario";

export interface Recursos {
  /** `@font-face` con las letras en base64 ("" si no hubo internet: quedan las del sistema). */
  fuentesCss: string;
  fotoB64?: string;
  /** Fondo realista (WebP) de toda la página: reemplaza las siluetas del escenario. */
  fondoB64?: string;
  /** Copia diminuta y oscurecida del fondo para los lados en pantallas anchas (ya se ve desenfocada). */
  fondoBorrosoB64?: string;
  /** Figuras del efecto propio del sobre (WebP con transparencia). */
  figurasB64?: string[];
  musicaB64?: string;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Título del evento («Nuestra boda») y nombre largo para el calendario («Boda de Ana & Luis»). */
export function titulos(inv: Invitacion): { corto: string; largo: string } {
  const t = TIPOS_INFO[inv.tipo];
  const corto = inv.titulo ?? t.titulo;
  const largo = inv.tipo === "otro" ? `${corto} · ${inv.nombres}` : `${t.nombre} de ${inv.nombres}`;
  return { corto, largo };
}

export function armarEvento(inv: Invitacion): Evento {
  const inicio = instanteUTC(inv.fecha, inv.hora, inv.zona);
  const { largo } = titulos(inv);
  return {
    titulo: largo,
    descripcion: [inv.mensaje ?? TIPOS_INFO[inv.tipo].mensajes[0], inv.urlPublica].filter(Boolean).join("\n\n"),
    lugar: [inv.lugar.nombre, inv.lugar.direccion].filter(Boolean).join(", "),
    inicio,
    fin: inicio + (inv.duracionHoras ?? 5) * 3_600_000,
    uid: `${inv.slug}@invitaciones.geeper`,
  };
}

/** «Adeline & Marcos» → «A&M»; «Sofía» → «S». */
export function iniciales(nombres: string): string {
  const partes = nombres.split(/\s*(?:&|\by\b|\be\b|,|\+)\s*/i).map((p) => p.trim()).filter(Boolean);
  const letras = partes.slice(0, 2).map((p) => p[0]!.toUpperCase());
  return letras.join("&") || "♥";
}

/** URL donde quedará la portada para la vista previa de WhatsApp (sólo con la invitación publicada). */
export function urlOg(inv: Invitacion): string | null {
  if (!inv.urlPublica) return null;
  const base = inv.urlPublica.replace(/[?#].*$/, "").replace(/\/index\.html?$/i, "").replace(/\/?$/, "/");
  // ?v= cambia con cada guardado: WhatsApp vuelve a bajar la imagen en vez de usar la vieja.
  return `${base}portada-og.jpg?v=${Date.parse(inv.actualizada) || 0}`;
}

/** La imagen del enlace es el QR con dibujo (cuadrada) sólo si se pidió y ese QR lleva esta dirección. */
export function vistaPreviaQr(inv: Invitacion): boolean {
  return inv.vistaPrevia === "qr" && !!inv.urlPublica && inv.qrArte?.url === inv.urlPublica;
}

const ICONO = {
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v3M17 2v3M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/></svg>',
  mapa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.8 7L4 20l1.1-4A8 8 0 1 1 20 12z"/></svg>',
  nota: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  reloj: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
  corazon: '<svg viewBox="0 0 24 24" aria-hidden="true" class="corazon"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
};

/** Íconos de los momentos del cronograma (trazo, se pintan con el color de acento). */
const ICONO_MOMENTO: Record<IconoMomento, string> = {
  llegada: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18"/><circle cx="14.5" cy="12.5" r=".8"/>',
  ceremonia: '<circle cx="9" cy="14" r="5"/><circle cx="15" cy="14" r="5"/><path d="M10 6l2-3 2 3"/>',
  iglesia: '<path d="M12 2v5M10 4h4M5 21v-9l7-5 7 5v9M3 21h18M10 21v-4a2 2 0 0 1 4 0v4"/>',
  civil: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>',
  coctel: '<path d="M5 4h14l-7 8zM12 12v8M8 20h8"/>',
  fotos: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  entrada: '<path d="M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z"/>',
  vals: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2.5"/><circle cx="17" cy="16" r="2.5"/>',
  brindis: '<path d="M6 3h5l-1 7a2 2 0 0 1-3 0zM8.5 10.5V20M6 20h5M13 5h5l-1 7a2 2 0 0 1-3 0zM15.5 12.5V20M13 20h5"/>',
  cena: '<path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10"/>',
  baile: '<circle cx="12" cy="13" r="7"/><path d="M12 2v4M5 13h14M12 6c-3 3-3 11 0 14M12 6c3 3 3 11 0 14"/>',
  pastel: '<path d="M4 21h16M5 21v-7h14v7M7 14v-3h10v3M12 11V8.5M12 8c-1-1-1-2 0-3.5 1 1.5 1 2.5 0 3.5z"/>',
  sorpresa: '<path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0"/>',
  despedida: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
};

/** Los momentos del cronograma en orden de hora (la madrugada va al final). */
function horaPartida(hora: string): string {
  // «4:00 p.m.» → el número grande y «p.m.» chiquito debajo: la columna de la hora queda angosta.
  const m = /^(\S+)\s+(.+)$/.exec(hora);
  return m ? `${esc(m[1]!)}<i>${esc(m[2]!)}</i>` : esc(hora);
}

function momentosDe(inv: Invitacion) {
  return ordenarMomentos(inv.cronograma ?? [], inv.hora);
}

/** Negro o blanco, el que se lea mejor sobre ese color. */
function textoSobre(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  // El de mayor contraste (WCAG): blanco 1.05/(l+.05), casi negro (l+.05)/(0.011+.05).
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.061 ? "#ffffff" : "#1b1b1b";
}

function css(e: Estilo, colorBoton?: string): string {
  const c = e.colores;
  const boton = colorBoton ?? c.tinta;
  const textoBoton = colorBoton ? textoSobre(colorBoton) : c.tarjeta;
  return `
:root{--boton:${boton};--boton-texto:${textoBoton};--fondo:${c.fondo};--fondo2:${c.fondo2};--tarjeta:${c.tarjeta};--tinta:${c.tinta};--claro:${c.claro};--acento:${c.acento};--sobre:${c.sobre};--sello:${c.sello};
--f-titulos:${pilaLetra(e.letras.titulos)};--f-texto:${pilaLetra(e.letras.texto)}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;background:var(--fondo)}
body{margin:0;min-height:100vh;background:${texturaFondo(e.fondo)}radial-gradient(120% 900px at 50% 0%,var(--fondo2),var(--fondo)) no-repeat var(--fondo);color:var(--claro);font-family:var(--f-texto);font-size:18px;line-height:1.55}
.pagina{position:relative;z-index:2;max-width:480px;margin:0 auto;padding:0 18px 96px;overflow-x:hidden}
canvas.particulas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}canvas.particulas.delante{z-index:3}
.portada{position:relative}.esquina{position:absolute;width:118px;height:118px;pointer-events:none;opacity:.55}.esquina svg{width:100%;height:100%;fill:color-mix(in srgb,var(--acento) 30%,transparent);stroke:var(--acento);stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round}
.e1{top:14px;left:-10px}.e2{bottom:14px;right:-10px;transform:rotate(180deg)}
.portada{min-height:100svh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:40px 0}
.pre{letter-spacing:.32em;text-transform:uppercase;font-size:.78rem;margin:0}
.script{font-family:var(--f-titulos);font-weight:400;line-height:1.1;margin:0}
.nombres{font-size:clamp(2.3rem,11vw,3.7rem);max-width:100%}
.sobre{position:relative;width:min(84vw,340px);aspect-ratio:3/2;margin:46px 0 10px;perspective:1000px;transition:margin-top .6s ease .3s}
.sobre-fondo{position:absolute;inset:0;background:color-mix(in srgb,var(--sobre) 80%,#000);border-radius:8px;box-shadow:0 22px 44px rgba(0,0,0,.38)}
.carta{position:absolute;left:6%;right:6%;top:6%;bottom:6%;z-index:1;background:var(--tarjeta);color:var(--tinta);border-radius:6px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;transform-origin:50% 100%}
.carta img{width:100%;height:100%;object-fit:cover}
.carta .script{font-size:2.1rem}
.rotulo{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:6% 7%;text-align:center}
.rotulo.con-foto{color:#fff;background:radial-gradient(ellipse at center,rgba(0,0,0,.42),rgba(0,0,0,.12) 75%);text-shadow:0 1px 3px rgba(0,0,0,.7),0 2px 14px rgba(0,0,0,.55)}
.rotulo .pre{font-size:.58rem;letter-spacing:.26em}.rotulo .script{font-size:2rem;line-height:1.05;max-width:100%}
.oculto{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.frente{position:absolute;inset:0;z-index:2;background:var(--sobre);clip-path:polygon(0 0,50% 55%,100% 0,100% 100%,0 100%);border-radius:8px}
.solapa{position:absolute;left:0;right:0;top:0;height:62%;z-index:3;background:color-mix(in srgb,var(--sobre) 88%,#fff);clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:top center;transition:transform .7s ease,z-index 0s .35s}
.sello{position:absolute;left:50%;top:62%;z-index:4;width:76px;height:76px;margin:-38px 0 0 -38px;border:0;border-radius:50%;cursor:pointer;font-family:var(--f-titulos);font-size:1.5rem;color:color-mix(in srgb,var(--sello) 35%,#000);
background:radial-gradient(circle at 35% 30%,color-mix(in srgb,var(--sello) 55%,#fff),var(--sello) 55%,color-mix(in srgb,var(--sello) 70%,#000));box-shadow:0 4px 10px rgba(0,0,0,.35),inset 0 0 0 5px color-mix(in srgb,var(--sello) 85%,#000);transition:opacity .3s,transform .3s}
.sello:focus-visible{outline:3px solid var(--claro);outline-offset:4px}
.pista{font-size:.85rem;letter-spacing:.08em;opacity:.85;margin:0}
.abierto .solapa{transform:rotateX(180deg);z-index:0}
.abierto .sello{opacity:0;transform:scale(.5);pointer-events:none}
.abierto .carta{z-index:5;transform:translateY(-34%) scale(1.08);box-shadow:0 18px 40px rgba(0,0,0,.45);animation:sale-carta 1.7s cubic-bezier(.22,.8,.24,1) .55s both}
@keyframes sale-carta{0%{z-index:1;transform:translateY(0) scale(1);box-shadow:none}52%{z-index:1;transform:translateY(-86%) scale(1);box-shadow:0 8px 18px rgba(0,0,0,.25)}53%{z-index:5}100%{z-index:5;transform:translateY(-34%) scale(1.08);box-shadow:0 18px 40px rgba(0,0,0,.45)}}
.desliza{font-size:.85rem;letter-spacing:.08em;margin:6px 0 0;opacity:0;transition:opacity .6s ease 2.4s}
.abierto .desliza{opacity:.85}.abierto .desliza span{display:inline-block;animation:baja 1.6s ease-in-out 3s infinite}
@keyframes baja{0%,100%{transform:translateY(0)}50%{transform:translateY(6px)}}
.abierto .pista{visibility:hidden}
.abierto .sobre{margin-top:min(40vw,170px)}
.cerrado .resto{display:none}
.tarjeta{background:var(--tarjeta);color:var(--tinta);border-radius:22px;padding:30px 22px;margin:26px 0;text-align:center;box-shadow:0 14px 34px rgba(0,0,0,.22)}
.arco{border-radius:min(190px,46vw) min(190px,46vw) 22px 22px;padding-top:clamp(58px,17vw,78px)}
.arco>h2{padding:0 6%}
.tarjeta h2{font-family:var(--f-titulos);font-weight:400;font-size:clamp(1.9rem,9.5vw,2.5rem);line-height:1.1;margin:0 0 10px}
h1,h2,.script,.mayus,caption,.pre{text-wrap:balance}
.tarjeta p{overflow-wrap:break-word}
.adorno{width:150px;height:16px;fill:none;stroke:var(--acento);stroke-width:1.5;display:block;margin:6px auto 14px}
.adorno .relleno{fill:color-mix(in srgb,var(--acento) 35%,transparent);stroke-linecap:round;stroke-linejoin:round}
.mayus{letter-spacing:.24em;text-transform:uppercase;font-size:.8rem}
.grande{font-size:1.25rem;font-weight:600}
.botones{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:16px}
.boton{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 20px;border-radius:999px;border:1.5px solid var(--boton);color:var(--boton-texto);background:var(--boton);text-decoration:none;font:inherit;font-size:.95rem;cursor:pointer}
.boton svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.boton:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid var(--acento);outline-offset:2px}
table.mes{margin:10px auto 0;border-collapse:collapse;font-size:.95rem}
.mes caption{font-family:var(--f-titulos);font-size:clamp(1.8rem,9vw,2.3rem);margin-bottom:6px}
.mes th{font-weight:600;font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;padding:4px 6px}
.mes td{width:40px;height:38px;text-align:center;position:relative}
.mes .dia-evento{font-weight:700}
.mes .corazon{position:absolute;inset:2px 3px;width:auto;height:auto;fill:none;stroke:var(--acento);stroke-width:1.6}
.cuenta{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:14px}
.cuenta div{border:1px solid color-mix(in srgb,var(--tinta) 25%,transparent);border-radius:14px;padding:10px 2px}
.cuenta b{display:block;font-size:1.9rem;line-height:1.1;font-variant-numeric:tabular-nums}
.cuenta span{font-size:.72rem;text-transform:uppercase;letter-spacing:.08em}
.colores{display:flex;justify-content:center;gap:12px;margin:14px 0}
.colores span{width:46px;height:46px;border-radius:50%;border:2px solid color-mix(in srgb,var(--tinta) 30%,transparent)}
form{text-align:left;margin-top:14px}
label{display:block;font-size:.9rem;margin:12px 0 4px}
input[type=text],select,textarea{width:100%;min-height:46px;padding:10px 12px;border-radius:12px;border:1.5px solid color-mix(in srgb,var(--tinta) 35%,transparent);background:#fff;color:#111;font:inherit;font-size:16px}
fieldset{border:0;padding:0;margin:12px 0 0}legend{font-size:.9rem;margin-bottom:6px}
.opciones{display:flex;gap:10px}.opciones label{flex:1;margin:0;display:flex;align-items:center;gap:8px;min-height:46px;padding:0 12px;border-radius:12px;border:1.5px solid color-mix(in srgb,var(--tinta) 35%,transparent);cursor:pointer}
form .boton{width:100%;margin-top:18px}
.reproductor{width:100%;border:0;border-radius:12px;margin-top:12px}
.tarjeta.itinerario{padding:24px 14px 20px}
.crono{list-style:none;margin:12px 0 0;padding:0;text-align:left}
.crono li{position:relative;display:grid;grid-template-columns:3.3em 30px 1fr;gap:0 9px;align-items:start;padding-bottom:12px}
.crono li:last-child{padding-bottom:0}
.crono li:not(:last-child)::before{content:"";position:absolute;left:calc(3.3em + 23px);top:31px;bottom:1px;width:1.5px;background:color-mix(in srgb,var(--acento) 45%,transparent)}
.crono time{padding-top:3px;text-align:right;font-weight:700;font-size:.9rem;line-height:1.05;color:var(--acento);white-space:nowrap}
.crono time i{display:block;font-style:normal;font-weight:600;font-size:.68rem;letter-spacing:.04em;opacity:.85}
.crono time.repite{color:transparent}
.crono .ico{width:30px;height:30px;border-radius:50%;border:1.5px solid var(--acento);display:flex;align-items:center;justify-content:center;background:var(--tarjeta)}
.crono .ico svg{width:16px;height:16px;fill:none;stroke:var(--acento);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.crono b{display:block;padding-top:4px;font-size:1rem;line-height:1.2}
.crono small{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;margin-top:1px;font-size:.84rem;line-height:1.3;opacity:.8}
.crono.denso2 small{-webkit-line-clamp:2}.crono.denso li{padding-bottom:8px}.crono.denso small{-webkit-line-clamp:1}
.crono.minimo li{padding-bottom:6px}.crono.minimo small{display:none}
.crono li.mas{cursor:pointer}.crono li.abierto small{display:block;-webkit-line-clamp:unset;overflow:visible}
.crono li.mas b::after{content:" ›";opacity:.5;font-weight:400}.crono li.abierto b::after{content:""}
.yt-oculto{position:fixed;left:-10px;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none}
.nota{font-size:.85rem;opacity:.85}
.pie{text-align:center;padding:30px 0 10px}.pie .pre{margin-bottom:6px}.pie .script{font-size:2.6rem}
.musica{position:fixed;right:16px;bottom:16px;z-index:10;width:52px;height:52px;border-radius:50%;border:0;background:var(--boton);color:var(--boton-texto);box-shadow:0 6px 18px rgba(0,0,0,.35);cursor:pointer;display:flex;align-items:center;justify-content:center}
.musica[hidden]{display:none}
.musica svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.musica[aria-pressed=false]{opacity:.7}.musica[aria-pressed=false]::after{content:"";position:absolute;width:30px;height:2px;background:currentColor;transform:rotate(-45deg)}
.aparece{opacity:0;transform:translateY(26px);transition:opacity .6s cubic-bezier(.23,1,.32,1),transform .6s cubic-bezier(.23,1,.32,1)}.aparece.visible{opacity:1;transform:none}
canvas.confeti{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:20}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.abierto .desliza span{animation:none}}
`;
}

function calendarioHtml(t: number, zona: string): string {
  const { mes, anio, dia } = textosFecha(t, zona);
  const mesNum = +new Intl.DateTimeFormat("en-US", { timeZone: zona, month: "numeric" }).format(t);
  const filas = semanasDelMes(anio, mesNum)
    .map((s) => `<tr>${s.map((d) => (d === null ? "<td></td>" : d === dia ? `<td class="dia-evento" aria-current="date">${ICONO.corazon}<span>${d}</span></td>` : `<td>${d}</td>`)).join("")}</tr>`)
    .join("");
  const dias = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map((d) => `<th scope="col">${d}</th>`).join("");
  return `<table class="mes"><caption>${esc(mes)}</caption><thead><tr>${dias}</tr></thead><tbody>${filas}</tbody></table>`;
}

/** Script de la página. Recibe los datos por JSON (no por interpolación de texto). */
/**
 * Versión de la página que arma `compilar`. Súbela cuando cambie lo que ve el invitado: las invitaciones
 * hechas con una versión anterior se vuelven a armar solas la próxima vez que se abren (asegurarVigente).
 */
export const VERSION_PAGINA = 9;

function script(): string {
  return `(function(){
var D=JSON.parse(document.getElementById('datos').textContent);
var cuenta=${partesCuentaAtras.toString()};
var mensaje=${mensajeConfirmacion.toString()};
var reducido=matchMedia('(prefers-reduced-motion: reduce)').matches;
var b=document.body,audio=document.getElementById('audio'),btnM=document.getElementById('musica');
// Un solo «Agregar al calendario»: en iPhone, iPad y Mac el archivo .ics abre su Calendario; en lo demás, Google Calendar.
var ac=document.getElementById('agregar-cal');
if(ac&&!/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)){ac.href=ac.getAttribute('data-gcal');ac.removeAttribute('download');ac.target='_blank';ac.rel='noopener'}
// La canción de YouTube suena con un reproductor oculto (API por postMessage). En la vista previa de Geeper
// la página corre aislada (origen «null») y YouTube no carga ahí: se le pide a Geeper que la toque.
var yt=document.getElementById('yt'),ytId=yt&&yt.getAttribute('data-id'),ytListo=false,ytPend=null,ytSuena=false;
function ytCmd(f){if(self.origin==='null'){parent.postMessage({geeperMusica:f==='playVideo'?'play':'pause',yt:ytId},'*');return}
 if(!ytListo){ytPend=f;return}yt.contentWindow.postMessage(JSON.stringify({event:'command',func:f,args:[]}),'*')}
if(yt&&self.origin!=='null'){yt.src=yt.getAttribute('data-src');yt.addEventListener('load',function(){yt.contentWindow.postMessage(JSON.stringify({event:'listening',id:1}),'*')});
 addEventListener('message',function(e){if(e.source!==yt.contentWindow)return;var d;try{d=JSON.parse(e.data)}catch(x){return}
  if(!ytListo&&(d.event==='onReady'||d.event==='initialDelivery'||d.event==='infoDelivery')){ytListo=true;if(ytPend){var f=ytPend;ytPend=null;ytCmd(f)}}
  if(d.info&&typeof d.info.playerState==='number'&&btnM){ytSuena=d.info.playerState===1||d.info.playerState===3;if(d.info.playerState===1||d.info.playerState===2)btnM.setAttribute('aria-pressed',String(ytSuena))}})}
if(yt&&self.origin==='null')parent.postMessage({geeperMusica:'cargar',yt:ytId},'*');
var pista=audio?{play:function(){return audio.play()},pause:function(){audio.pause()},suena:function(){return !audio.paused}}
 :ytId?{play:function(){ytSuena=true;ytCmd('playVideo');return Promise.resolve()},pause:function(){ytSuena=false;ytCmd('pauseVideo')},suena:function(){return ytSuena}}:null;
// Títulos que siempre caben: si una palabra no entra con la letra final, se achica ese título (hasta 55 %).
function ajustar(){document.querySelectorAll('.tarjeta h2,.nombres,.pie .script,.carta .script,.mes caption,.pre').forEach(function(e){if(!e.clientWidth)return;e.style.fontSize='';
 var t=0,base=parseFloat(getComputedStyle(e).fontSize);while(e.scrollWidth>e.clientWidth+1&&t++<14){e.style.fontSize=(base*Math.pow(.95,t))+'px'}});ajustarCrono()}
// Itinerario en una sola pantalla: si no cabe, los detalles se acortan a una línea y luego se esconden; tocar un momento los muestra.
function ajustarCrono(){var ol=document.querySelector('.crono');if(!ol)return;var sec=ol.closest('section');ol.classList.remove('denso2','denso','minimo');
 var pasos=['denso2','denso','minimo'],k=0;while(sec.offsetHeight&&sec.offsetHeight>innerHeight-24&&k<pasos.length){if(k)ol.classList.remove(pasos[k-1]);ol.classList.add(pasos[k++])}
 ol.querySelectorAll('li').forEach(function(li){var s=li.querySelector('small');if(li.classList.contains('abierto'))return;var mas=!!s&&(s.offsetHeight===0||s.scrollHeight>s.clientHeight+1);li.classList.toggle('mas',mas);if(mas)li.setAttribute('aria-expanded','false');else li.removeAttribute('aria-expanded')})}
document.addEventListener('click',function(e){var li=e.target.closest&&e.target.closest('.crono li.mas,.crono li.abierto');if(!li)return;var ab=li.classList.toggle('abierto');li.classList.toggle('mas',!ab);li.setAttribute('aria-expanded',String(ab))});
ajustar();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(ajustar);var rt;addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(ajustar,150)});
// Al abrir: la animación del sobre completa (2,3 s) y luego baja sola, suave, hasta la primera sección.
// Si la persona toca o desliza antes, se respeta lo que hizo.
function bajarA(el){var mano=false,fin=function(){mano=true};['touchstart','wheel','keydown'].forEach(function(n){addEventListener(n,fin,{once:true,passive:true})});
 setTimeout(function(){if(mano||!el)return;var y0=scrollY,y1=el.getBoundingClientRect().top+scrollY-Math.max(16,innerHeight*.08),dur=1600,t0=null;if(y1<=y0+4)return;
 (function paso(t){if(mano)return;if(t0===null)t0=t;var k=Math.min(1,(t-t0)/dur),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;scrollTo(0,y0+(y1-y0)*e);if(k<1)requestAnimationFrame(paso)})(performance.now())},2500)}
function abrir(){if(b.classList.contains('abierto'))return;b.classList.add('abierto');b.classList.remove('cerrado');ajustar();
 setTimeout(function(){if(window.efectoSobre)window.efectoSobre()},650);
 if(!b.classList.contains('editor'))bajarA(document.querySelector('.resto>.tarjeta,.resto>section,.resto>footer'));
 if(pista){pista.play().then(function(){btnM.hidden=false;btnM.setAttribute('aria-pressed','true')}).catch(function(){btnM.hidden=false;btnM.setAttribute('aria-pressed','false')});}
 }
document.getElementById('sello').addEventListener('click',abrir);
if(btnM&&pista)btnM.addEventListener('click',function(){if(pista.suena()){pista.pause();btnM.setAttribute('aria-pressed','false')}else{pista.play();btnM.setAttribute('aria-pressed','true')}});
var els=document.querySelectorAll('.aparece');
if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('visible');io.unobserve(e.target)}})},{threshold:.15});els.forEach(function(e){io.observe(e)})}else els.forEach(function(e){e.classList.add('visible')});
// Sólo si el reloj del invitado marca otra hora ese día (Costa Rica y Guatemala, por ejemplo, van iguales).
try{var hz=function(z){return new Intl.DateTimeFormat('en-US',{timeZone:z,dateStyle:'short',timeStyle:'short'}).format(new Date(D.inicio))};if(hz(undefined)!==hz(D.zona)){document.querySelectorAll('.nota-zona').forEach(function(e){e.hidden=false})}}catch(e){}
var nums={dias:document.getElementById('c-dias'),horas:document.getElementById('c-horas'),minutos:document.getElementById('c-min'),segundos:document.getElementById('c-seg')};
var estado=document.getElementById('c-estado'),antes=null;
function tic(){var ahora=Date.now(),p=cuenta(D.inicio,ahora);nums.dias.textContent=p.dias;nums.horas.textContent=p.horas;nums.minutos.textContent=p.minutos;nums.segundos.textContent=p.segundos;
 if(p.listo){estado.textContent=ahora<D.fin?'¡Hoy es el día!':'Gracias por acompañarnos';if(antes===false||(antes===null&&ahora<D.fin))confeti();}
 antes=p.listo;}
if(nums.dias){tic();setInterval(tic,1000);}
function confeti(){if(reducido)return;var c=document.createElement('canvas');c.className='confeti';c.setAttribute('aria-hidden','true');document.body.appendChild(c);
 var x=c.getContext('2d'),w=c.width=innerWidth,h=c.height=innerHeight,cs=[D.acento,D.claro,D.tarjeta],ps=[];
 for(var i=0;i<140;i++)ps.push({x:Math.random()*w,y:-20-Math.random()*h*.5,v:2+Math.random()*3,g:Math.random()*6,r:4+Math.random()*5,c:cs[i%3]});
 var t0=performance.now();(function f(t){x.clearRect(0,0,w,h);ps.forEach(function(p){p.y+=p.v;p.g+=.1;x.fillStyle=p.c;x.fillRect(p.x+Math.sin(p.g)*12,p.y,p.r,p.r*.6)});
 if(t-t0<3500)requestAnimationFrame(f);else c.remove()})(t0);}
var f=document.getElementById('rsvp');
if(f)f.addEventListener('submit',function(e){e.preventDefault();var fd=new FormData(f);
 var txt=mensaje({evento:D.evento,nombre:String(fd.get('nombre')||''),asiste:fd.get('asiste')==='si',personas:Number(fd.get('personas')||1),nota:String(fd.get('nota')||'')});
 var url='https://wa.me/'+D.whatsapp+'?text='+encodeURIComponent(txt);var w=window.open(url,'_blank');if(w){try{w.opener=null}catch(e){}}else location.href=url;});
})();`;
}

/**
 * Los textos de la página que se pueden corregir a mano, con lo que Geeper pone en cada uno.
 * Las claves son estables: un retoque guardado se aplica mientras su `base` siga siendo esa.
 */
export function basesDe(inv: Invitacion): Record<string, string> {
  const tx = estiloDe(inv).textos;
  const ev = armarEvento(inv);
  const f = textosFecha(ev.inicio, inv.zona, inv.formatoHora === "24");
  const { corto } = titulos(inv);
  const b: Record<string, string> = {
    ...(inv.textoFoto
      ? { "foto-pre": inv.textoFoto.titulo ?? corto, "foto-nombres": inv.textoFoto.nombres ?? inv.nombres, "foto-fecha": inv.textoFoto.fecha ?? f.fecha }
      : { pre: corto, nombres: inv.nombres }),
    pista: tx.pista,
    saludo: tx.saludo, mensaje: inv.mensaje ?? TIPOS_INFO[inv.tipo].mensajes[0], firma: inv.nombres,
    fecha: f.fecha, hora: f.hora, "btn-ics": "Agregar al calendario",
    faltan: tx.faltan,
    ubicacion: tx.ubicacion, lugar: inv.lugar.nombre, "btn-mapa": "Google Maps",
    rsvp: tx.rsvp, "btn-wa": "Enviar por WhatsApp",
    "pie-pre": corto, "pie-nombres": inv.nombres, "pie-fecha": f.fecha,
  };
  // Sólo los textos que están en la página (sin foto en el sobre, con canción, con código de vestimenta…).
  if (!inv.foto && !inv.textoFoto) b.carta = corto;
  if (inv.musica.tipo === "spotify") Object.assign(b, { cancion: tx.cancion, "cancion-nota": "Toca ▶ para escucharla" });
  if (inv.dressCode.colores.length || inv.dressCode.estilo || inv.dressCode.evitar) b.dress = tx.dress;
  if (inv.regalos) b.regalos = tx.regalos;
  if (inv.hashtag) b.comparte = "Comparte";
  if (inv.lugar.direccion) b.direccion = inv.lugar.direccion;
  const momentos = momentosDe(inv);
  if (momentos.length) b.cronograma = tx.cronograma;
  momentos.forEach((m, i) => {
    b[`crono-${i}`] = m.titulo;
    if (m.detalle) b[`crono-${i}-detalle`] = m.detalle;
  });
  if (inv.dressCode.estilo) b["dress-estilo"] = inv.dressCode.estilo;
  if (inv.dressCode.evitar) b["dress-evitar"] = inv.dressCode.evitar;
  if (inv.confirmarAntes) b["rsvp-limite"] = `Por favor, antes del ${textosFecha(instanteUTC(inv.confirmarAntes, "12:00", inv.zona), inv.zona).fecha}`;
  if (inv.pases) b["rsvp-pases"] = `Pases para ${inv.pases} ${inv.pases === 1 ? "persona" : "personas"}`;
  if (inv.regalos) b["regalos-texto"] = inv.regalos;
  return b;
}

/** Los retoques que siguen valiendo (su texto base no cambió) y los que ya no. */
export function retoquesVigentes(inv: Invitacion): { vigentes: Retoques; viejos: string[] } {
  const bases = basesDe(inv);
  const vigentes: Retoques = {};
  const viejos: string[] = [];
  for (const [k, r] of Object.entries(inv.retoques ?? {})) {
    if (bases[k] === r.base) vigentes[k] = r;
    else viejos.push(k);
  }
  return { vigentes, viejos };
}

/** Script del modo «Corregir a mano»: textos editables, botones para ocultar y avisos al editor de Geeper. */
function scriptEditor(): string {
  return `(function(){var b=document.body;b.classList.add('abierto','editor');b.classList.remove('cerrado');
document.querySelectorAll('.aparece').forEach(function(e){e.classList.add('visible')});
function enviar(m){m.geeper='retoque';parent.postMessage(m,'*')}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a,form button,#sello');if(a)e.preventDefault()},true);
document.addEventListener('submit',function(e){e.preventDefault()},true);
document.querySelectorAll('[data-ed]').forEach(function(el){el.contentEditable='plaintext-only';if(el.contentEditable!=='plaintext-only')el.contentEditable='true';
 el.spellcheck=true;el.setAttribute('role','textbox');el.setAttribute('aria-label','Texto: '+el.textContent.slice(0,40));
 el.addEventListener('keydown',function(e){if(e.key==='Enter'&&!el.hasAttribute('data-varias')){e.preventDefault();el.blur()}});
 el.addEventListener('paste',function(e){if(el.contentEditable==='true'){e.preventDefault();document.execCommand('insertText',false,(e.clipboardData||window.clipboardData).getData('text/plain'))}});
 el.addEventListener('input',function(){enviar({clave:el.dataset.ed,texto:el.innerText.replace(/\u00a0/g,' ').trim()})});});
document.querySelectorAll('[data-sec]').forEach(function(s){var bt=document.createElement('button');bt.type='button';bt.className='ed-ocultar';
 function pintar(){var o=s.classList.contains('ed-oculta');bt.textContent=o?'Mostrar esta parte':'Ocultar esta parte';bt.setAttribute('aria-pressed',o?'true':'false')}
 bt.addEventListener('click',function(){s.classList.toggle('ed-oculta');pintar();enviar({seccion:s.dataset.sec,oculta:s.classList.contains('ed-oculta')})});pintar();s.prepend(bt)});
})();`;
}

const CSS_EDITOR = `.editor [data-ed]{outline:1.5px dashed color-mix(in srgb,currentColor 45%,transparent);outline-offset:3px;border-radius:4px;cursor:text;min-width:1ch;display:inline-block}
.editor [data-ed]:hover{outline-color:currentColor}.editor [data-ed]:focus{outline:2px solid #06b6d4;background:color-mix(in srgb,#06b6d4 10%,transparent)}
.editor section[data-sec]{position:relative}.ed-oculta{opacity:.35}.ed-oculta>*:not(.ed-ocultar){filter:grayscale(1)}
.ed-ocultar{position:absolute;top:8px;right:8px;z-index:5;font:600 12px/1 system-ui,sans-serif;padding:7px 10px;border-radius:999px;border:0;background:#0f172a;color:#fff;cursor:pointer;opacity:.85}
.ed-oculta .ed-ocultar{background:#06b6d4;color:#00222a;opacity:1}`;

export interface OpcionesCompilar {
  /** Página para «Corregir a mano»: textos editables y las partes ocultas se ven atenuadas. */
  editor?: boolean;
}

function seccionesEditables(inv: Invitacion, ed: boolean) {
  const bases = basesDe(inv);
  const { vigentes } = retoquesVigentes(inv);
  /** Texto con su clave: el retoque si sigue valiendo; en el editor, envuelto para poder escribirlo. */
  const t = (clave: string, varias = false) => {
    const texto = esc(vigentes[clave]?.texto ?? bases[clave] ?? "").replace(/\n/g, "<br>");
    return ed ? `<span data-ed="${clave}"${varias ? " data-varias" : ""}>${texto}</span>` : texto;
  };
  const ocultas = new Set<string>(inv.ocultas ?? []);
  const secciones: string[] = [];
  /** Una parte de la página: fuera si está oculta; en el editor, atenuada y con su botón. */
  const sec = (clave: string, html: string) => {
    const oculta = ocultas.has(clave);
    if (oculta && !ed) return;
    secciones.push(html.replace(/^<section ([^>]*?)class="/, `<section data-sec="${clave}" $1class="${oculta ? "ed-oculta " : ""}`));
  };
  return { t, sec, secciones };
}

type Secciones = ReturnType<typeof seccionesEditables>;

function agregarDetalles(inv: Invitacion, t: Secciones["t"], sec: Secciones["sec"], ADORNO: string) {
  const colores = inv.dressCode.colores.length ? inv.dressCode.colores : [];
  const momentos = momentosDe(inv);
  if (momentos.length) {
    const filas = momentos.map((m, i) => {
      const hora = textosFecha(instanteUTC(inv.fecha, m.hora, inv.zona), inv.zona, inv.formatoHora === "24").hora;
      const icono = m.icono ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONO_MOMENTO[m.icono]}</svg>` : ICONO.reloj;
      // Varios momentos a la misma hora: la hora se ve sólo en el primero (los lectores de pantalla la oyen en todos).
      const repite = i > 0 && momentos[i - 1]!.hora === m.hora;
      return `<li><time datetime="${m.hora}"${repite ? ' class="repite"' : ""}>${horaPartida(hora)}</time><span class="ico">${icono}</span><div><b>${t(`crono-${i}`)}</b>${m.detalle ? `<small>${t(`crono-${i}-detalle`)}</small>` : ""}</div></li>`;
    }).join("");
    sec("cronograma", `<section class="tarjeta itinerario aparece" aria-labelledby="t-crono"><h2 id="t-crono">${t("cronograma")}</h2>${ADORNO}<ol class="crono">${filas}</ol></section>`);
  }
  if (colores.length || inv.dressCode.estilo || inv.dressCode.evitar) {
    sec("dress", `<section class="tarjeta aparece" aria-labelledby="t-dress"><h2 id="t-dress">${t("dress")}</h2>${ADORNO}${inv.dressCode.estilo ? `<p class="mayus">${t("dress-estilo")}</p>` : ""}
${colores.length ? `<div class="colores" role="list" aria-label="Colores sugeridos">${colores.map((c) => `<span role="listitem" style="background:${c}" aria-label="color ${c}"></span>`).join("")}</div>` : ""}${inv.dressCode.evitar ? `<p class="nota">${t("dress-evitar")}</p>` : ""}</section>`);
  }
}

function portada(inv: Invitacion, r: Recursos, t: Secciones["t"]) {
  const img = r.fotoB64 ? `<img src="data:image/webp;base64,${r.fotoB64}" alt="">` : "";
  const carta = inv.textoFoto
    ? `${img}<div class="rotulo${img ? " con-foto" : ""}"><p class="pre">${t("foto-pre")}</p><p class="script">${t("foto-nombres")}</p><p class="pre">${t("foto-fecha")}</p></div>`
    : img || `<p class="mayus" style="margin:0">${t("carta")}</p><p class="script">${esc(iniciales(inv.nombres))}</p>`;
  const cabecera = inv.textoFoto
    ? `<h1 class="oculto">${esc(inv.nombres)}</h1>`
    : `<p class="pre">${t("pre")}</p><h1 class="script nombres">${t("nombres")}</h1>`;
  const botonMusica = `<button id="musica" class="musica" type="button" aria-label="Música" aria-pressed="false" hidden>${ICONO.nota}</button>`;
  const audio = r.musicaB64 && inv.musica.tipo === "archivo"
    ? `<audio id="audio" src="data:audio/mpeg;base64,${r.musicaB64}" loop preload="auto"></audio>${botonMusica}`
    : inv.musica.tipo === "youtube"
    ? `<iframe id="yt" class="yt-oculto" data-id="${esc(inv.musica.id)}" data-src="${esc(urlYoutubeOculto(inv.musica.id))}" title="Música" tabindex="-1" aria-hidden="true" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe>${botonMusica}`
    : "";
  return { carta, cabecera, audio };
}

export function compilar(inv: Invitacion, r: Recursos, ahora = Date.now(), op: OpcionesCompilar = {}): { html: string; ics: string } {
  const e = estiloDe(inv);
  const ed = !!op.editor;
  const escena = htmlEscenario(e, semillaDe(inv.slug), inv.fondo ? r.fondoB64 : undefined, inv.fondo ? r.fondoBorrosoB64 : undefined);
  const { t, sec, secciones } = seccionesEditables(inv, ed);
  const ADORNO = divisor(e.adorno);
  const ev = armarEvento(inv);
  const { largo } = titulos(inv);
  const f = textosFecha(ev.inicio, inv.zona, inv.formatoHora === "24");
  const og = urlOg(inv);
  const reproductor = urlReproductor(inv.musica);
  const datos = { inicio: ev.inicio, fin: ev.fin, zona: inv.zona, whatsapp: inv.whatsapp, evento: largo, acento: e.colores.acento, claro: e.colores.claro, tarjeta: e.colores.tarjeta, efecto: datosEfecto(inv, e, r.figurasB64) };
  // Sin pases definidos no se pregunta cuántos vienen: cada invitado confirma por sí mismo.
  const maxPersonas = inv.pases ?? 1;
  const descripcionOg = `${f.fecha} · ${inv.lugar.nombre}`;

  sec("mensaje", `<section id="mensaje" class="tarjeta arco aparece"><h2>${t("saludo")}</h2>${ADORNO}<p>${t("mensaje", true)}</p><p class="script" style="font-size:2rem;margin-top:14px">${t("firma")}</p></section>`);
  // YouTube suena al abrir el sobre con un reproductor oculto; Spotify no deja tocarlo desde la página: va su tarjeta.
  if (reproductor && inv.musica.tipo === "spotify") {
    const alto = 152;
    sec("cancion", `<section class="tarjeta aparece"><h2>${t("cancion")}</h2>${ADORNO}<p class="nota">${t("cancion-nota")}</p><iframe class="reproductor" title="Canción de la invitación" src="${esc(reproductor)}" height="${alto}" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe></section>`);
  }
  sec("fecha", `<section class="tarjeta aparece" aria-labelledby="t-fecha"><h2 id="t-fecha" class="sr">Fecha</h2>${calendarioHtml(ev.inicio, inv.zona)}
<p class="grande" style="margin-top:14px">${t("fecha")}</p><p>${t("hora")} <span class="nota nota-zona" hidden>(hora de ${esc(nombreDeZona(inv.zona))})</span></p>
<div class="botones"><a id="agregar-cal" class="boton" href="invitacion.ics" download="invitacion.ics" data-gcal="${esc(urlGoogleCalendar(ev))}">${ICONO.cal}${t("btn-ics")}</a></div></section>`);
  sec("cuenta", `<section class="tarjeta aparece" aria-labelledby="t-cuenta"><h2 id="t-cuenta">${t("faltan")}</h2>
<div class="cuenta" role="timer" aria-live="off"><div><b id="c-dias">0</b><span>días</span></div><div><b id="c-horas">0</b><span>horas</span></div><div><b id="c-min">0</b><span>min</span></div><div><b id="c-seg">0</b><span>seg</span></div></div><p id="c-estado" class="grande" style="margin:14px 0 0" aria-live="polite"></p></section>`);
  sec("lugar", `<section class="tarjeta aparece" aria-labelledby="t-lugar"><h2 id="t-lugar">${t("ubicacion")}</h2>${ADORNO}<p class="mayus">${t("lugar")}</p>${inv.lugar.direccion ? `<p>${t("direccion")}</p>` : ""}
<div class="botones"><a class="boton" href="${esc(urlMaps(inv.lugar))}" target="_blank" rel="noopener">${ICONO.mapa}${t("btn-mapa")}</a><a class="boton" href="${esc(urlWaze(inv.lugar))}" target="_blank" rel="noopener">${ICONO.mapa}Waze</a></div></section>`);
  agregarDetalles(inv, t, sec, ADORNO);
  const opcionesPersonas = Array.from({ length: maxPersonas }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join("");
  sec("rsvp", `<section class="tarjeta arco aparece" aria-labelledby="t-rsvp"><h2 id="t-rsvp">${t("rsvp")}</h2>${ADORNO}
${inv.confirmarAntes ? `<p class="nota">${t("rsvp-limite")}</p>` : ""}${inv.pases ? `<p class="nota">${t("rsvp-pases")}</p>` : ""}
<form id="rsvp"><label for="r-nombre">Tu nombre</label><input id="r-nombre" name="nombre" type="text" autocomplete="name" required maxlength="80">
<fieldset><legend>¿Asistirás?</legend><div class="opciones"><label><input type="radio" name="asiste" value="si" checked> Sí, ahí estaré</label><label><input type="radio" name="asiste" value="no"> No podré</label></div></fieldset>
${maxPersonas > 1 ? `<label for="r-personas">¿Cuántas personas?</label><select id="r-personas" name="personas">${opcionesPersonas}</select>
` : ""}<label for="r-nota">Mensaje (opcional)</label><textarea id="r-nota" name="nota" rows="2" maxlength="300"></textarea>
<button class="boton" type="submit">${ICONO.wa}${t("btn-wa")}</button></form></section>`);
  if (inv.regalos) sec("regalos", `<section class="tarjeta aparece"><h2>${t("regalos")}</h2>${ADORNO}<p>${t("regalos-texto", true)}</p></section>`);
  if (inv.hashtag) sec("comparte", `<section class="tarjeta aparece"><h2>${t("comparte")}</h2><p class="grande">#${esc(inv.hashtag.replace(/^#/, ""))}</p></section>`);

  const { carta, cabecera, audio } = portada(inv, r, t);

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="geeper-pagina" content="${VERSION_PAGINA}"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(largo)}</title><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="${e.colores.fondo}">
<meta name="description" content="${esc(descripcionOg)}"><meta property="og:type" content="website"><meta property="og:title" content="${esc(largo)}"><meta property="og:description" content="${esc(descripcionOg)}">
${og ? `<meta property="og:image" content="${esc(og)}"><meta property="og:image:width" content="800"><meta property="og:image:height" content="800"><meta property="og:url" content="${esc(inv.urlPublica!)}"><meta name="twitter:card" content="summary_large_image">` : ""}
<style>${r.fuentesCss}${css(e, inv.colorBoton)}${cssEscenario(e)}${ed ? CSS_EDITOR : ""}</style><noscript><style>.cerrado .resto{display:block}.aparece{opacity:1;transform:none}.sello,.pista{display:none}</style></noscript></head>
<body class="cerrado">${escena.fondo}<main class="pagina">
<section class="portada">${esquinas(e.adorno)}${cabecera}
<div class="sobre"><div class="sobre-fondo"></div><div class="carta">${carta}</div><div class="frente"></div><div class="solapa"></div>
<button id="sello" class="sello" type="button" aria-label="Abrir la invitación">${esc(iniciales(inv.nombres))}</button></div>
<p class="pista">${t("pista")}</p><p class="desliza" aria-hidden="true">Desliza para ver más <span>↓</span></p></section>
<div class="resto">${escena.camino}${secciones.join("\n")}
<footer class="pie aparece"><p class="pre">${t("pie-pre")}</p><p class="script">${t("pie-nombres")}</p><p class="mayus">${t("pie-fecha")}</p></footer></div>
</main>${escena.frente}${audio}
<script type="application/json" id="datos">${JSON.stringify(datos).replace(/</g, "\\u003c")}</script>
<script>${script()}${scriptEfectoSobre()}${scriptParticulas(e)}${scriptEscenario(e)}${ed ? scriptEditor() : ""}</script></body></html>`;

  return { html, ics: ics(ev, ahora) };
}
