import { esc } from "../invitaciones/compilar";
import type { Diseno } from "./diseno";

export type Producto = "delfin" | "booka";

const datos = {
  booka: {
    nombre:"Booka", titulo:"Tu agenda, en manos de tus clientes.", descripcion:"Recibe reservas para tu salón o centro de bienestar. Cada cliente elige el servicio y la hora. Tu equipo ve la cita en su agenda.",
    prueba:"Elige una hora", opciones:["9:00","11:30","15:00"],
    problema:"Una cita entre dos cortes de pelo.", situacion:"Mientras atiendes a alguien, otra persona quiere saber si tienes un espacio el viernes. Con Booka puede consultar tu disponibilidad y reservar desde el teléfono.",
    proceso:"De la reserva a la caja.", pasos:[["Tu cliente elige","Ve los servicios y horarios disponibles en la sede que le conviene."],["Tu equipo se organiza","La cita queda en la agenda del profesional y del recurso que necesita."],["Cierras la visita","Consulta el historial del cliente y prepara la factura al terminar."]],
    detalle:"Una agenda por sede. Una sola vista para ti.", explicacion:"Organiza los horarios de tu equipo, los espacios y los servicios de cada local. Quien reserva solo ve las opciones que puede elegir.",
    uso:"Un viernes en el salón", filas:[["09:00","Corte y acabado","Sofía"],["11:30","Manicura","Julia"],["15:00","Color y lavado","Sofía"]],
    inicio:"Antes de abrir tu agenda", lista:["Define qué servicios ofreces y cuánto dura cada uno.","Asigna a cada profesional sus horarios y su sede.","Prueba una reserva y comparte el enlace con tus clientes."],
    preguntas:[["¿Puedo trabajar con varias sedes?","Sí. Cada sede puede tener su propio equipo, recursos y horarios."],["¿Qué ve quien reserva?","Los servicios y los espacios disponibles. Los datos de otros clientes quedan en la agenda interna."],["¿Puedo verlo con mi equipo?","Escríbenos con el número de sedes y los servicios que ofreces para preparar una demostración."]],
    cierre:"Veamos cómo quedaría tu agenda.", boton:"Solicitar una demo",
  },
  delfin: {
    nombre:"Delfín AI", titulo:"Cada mensaje llega con contexto.", descripcion:"Delfín responde en WhatsApp, Instagram y Messenger con los datos de tu negocio. Cuando hace falta una persona, deja la conversación en manos de tu equipo.",
    prueba:"Elige una consulta", opciones:["Horarios","Disponibilidad","Hablar con alguien"],
    problema:"Tu equipo está atendiendo. El teléfono sigue sonando.", situacion:"Alguien pregunta a qué hora cierras. Otra persona quiere mover una cita. Delfín consulta lo que sabe tu negocio y aparta los casos que necesitan atención personal.",
    proceso:"Del primer mensaje a la respuesta.", pasos:[["Lee la conversación","Toma en cuenta lo que la persona ya preguntó en ese canal."],["Consulta tu información","Busca horarios, servicios y disponibilidad en las fuentes que conectaste."],["Te da el turno","Si no puede confirmar un dato, deja un pendiente. Cuando respondes, se pausa."]],
    detalle:"El precio sale de tu negocio.", explicacion:"Si cambias un servicio en tu sistema conectado, Delfín consulta el dato disponible al responder. Si falta información, tu equipo puede completar la respuesta.",
    uso:"Una mañana de consultas", filas:[["09:04","¿Abren hoy?","Respondida"],["09:26","¿Hay espacio para corte?","Consultada"],["09:32","Necesito cambiar mi cita","Pendiente"]],
    inicio:"Lo conectamos contigo", lista:["Elegimos el primer canal y las consultas más frecuentes.","Conectamos tu información y acordamos cuándo debe intervenir una persona.","Probamos las respuestas con tu equipo antes de atender clientes."],
    preguntas:[["¿Dónde responde Delfín?","En los canales que conectes de WhatsApp, Instagram y Messenger."],["¿Qué pasa si respondo yo?","Delfín se pausa para que puedas continuar la conversación."],["¿Y si no sabe la respuesta?","Deja una consulta pendiente para tu equipo cuando no puede confirmar la información."]],
    cierre:"Probemos con las preguntas de tus clientes.", boton:"Probar con mi negocio",
  },
};

/** Lo que el pedido dice del aspecto; lo que no dice sale del producto. */
function aspectoDe(agenda: boolean, texto: string) {
  const oscuro = /oscuro|oscura|dark/i.test(texto) || (!/claro|clara|light/i.test(texto) && (/dimerso/i.test(texto) || (!agenda && !/farol/i.test(texto))));
  const centrado = /centrad|farol/i.test(texto) || (agenda && !/dimerso|lateral/i.test(texto));
  const color = texto.match(/#[a-f\d]{6}\b/i)?.[0] ?? (oscuro ? "#64ead5" : "#ffc453");
  const rgb = [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
  const contraste = rgb[0]! * .299 + rgb[1]! * .587 + rgb[2]! * .114 > 148 ? "#092136" : "#ffffff";
  return { oscuro, centrado, color, contraste };
}

/** La muestra que se puede tocar en la portada. */
function demoDe(p: (typeof datos)[Producto], agenda: boolean) {
  const conversaciones = [
    ["¿Hasta qué hora abren hoy?", "Hoy atendemos hasta las 6 p. m. ¿Te gustaría consultar un horario?", "Horario del negocio"],
    ["¿Tienen espacio para un corte?", "Hoy hay espacio a las 11:30 y a las 3. ¿Cuál te conviene?", "Agenda de ejemplo"],
    ["Quiero cambiar una cita con Julia.", "Le dejo tu solicitud al equipo para que revise el cambio contigo.", "Pendiente para el equipo"]
  ];
  const muestra = p.opciones.map((op,i) => {
    const [pregunta,respuesta,fuente] = conversaciones[i]!;
    return `<div class="pd-estado pd-e${i}">${agenda ? `<div class="pd-evento"><strong>${op}</strong><div><b>Corte y acabado</b><br>Con Sofía · 45 min</div></div><p>Viernes 12 · Sede central</p><small>Horario elegido para la prueba</small>` :
      `<p class="pd-cliente">${pregunta}</p><p class="pd-voz">${respuesta}</p><small>✓ &nbsp; ${fuente}</small>`}</div>`;
  }).join("");
  return `<div id="ejemplo" class="pd-demo"><div class="pd-cab"><strong>${agenda ? "Viernes 12" : "WhatsApp"}</strong><small>Ejemplo interactivo</small></div>
  <div class="pd-pantalla">${muestra}</div><fieldset><legend>${p.prueba}</legend>${p.opciones.map((o,i)=>`<label><input type="radio" name="pd-opcion" value="${i}" ${i===0?"checked":""}><span>${o}</span></label>`).join("")}</fieldset></div>`;
}

function estilosProducto({ oscuro, centrado, color, contraste }: ReturnType<typeof aspectoDe>, agenda: boolean, opciones: string[]) {
  return `
.pd{--t:${oscuro?"#eff8ff":"#091c33"};--base:${oscuro?"#041324":"#faf9f5"};--suave:${oscuro?"#bacfdf":"#425369"};--linea:${oscuro?"#284256":"#d5d9dc"};--ac:${color};font:450 18px/1.55 "DM Sans",sans-serif;color:var(--t);background:var(--base);overflow:clip}
.pd :is(h1,h2,h3,p,ol){margin:0;padding:0;font-family:inherit;color:inherit}.pd :is(header,section,footer){width:min(1150px,90%);margin:auto}.pd :is(header,footer,nav,.pd-acciones,.pd-cab){display:flex;align-items:center;justify-content:space-between;gap:24px}.pd :is(header,footer){min-height:86px;font-size:16px}.pd header{position:relative;z-index:1}.pd a{color:inherit;text-decoration:none}.pd a:hover{text-decoration:underline;text-underline-offset:5px}.pd .pd-nombre{font-size:30px;font-weight:800;letter-spacing:-.055em}
.pd .pd-hablar,.pd .pd-cta{display:inline-block;padding:13px 23px;border-radius:13px;background:var(--t);color:var(--base);font-weight:700}.pd .pd-cta{background:var(--ac);color:${contraste};font-size:18px}.pd section{padding:clamp(64px,8vw,120px) 0;border-top:1px solid var(--linea);scroll-margin:15px}
.pd h1,.pd h2{font-weight:${oscuro?520:720};text-wrap:balance;line-height:1.02;letter-spacing:-.055em}.pd h1{font-size:clamp(52px,6vw,90px)}.pd h2{font-size:clamp(38px,4.4vw,68px);max-width:19ch}.pd h3{font-size:26px;line-height:1.15;letter-spacing:-.03em}.pd p{color:var(--suave);font-size:clamp(18px,1.55vw,23px)}
.pd .pd-portada{min-height:78vh;display:grid;align-items:center;grid-template-columns:${centrado?"1fr":"1.1fr 1fr"};gap:clamp(38px,5vw,82px);border:none;padding-top:${centrado?"52px":"90px"};isolation:isolate;position:relative}.pd-portada:before{content:"";position:absolute;inset:-90px -50vw 0;z-index:-1;background:${oscuro?"radial-gradient(ellipse at 74% 62%,#0c4772,transparent 37%),linear-gradient(165deg,#041324 38%,#072947 75%,#041324)":"radial-gradient(ellipse at 50% 68%,#ffdf9f99,transparent 42%)"}}
.pd-portada>div:first-child>p{margin:26px 0 32px;max-width:47ch}.pd .pd-acciones{justify-content:flex-start;font-size:16px;font-weight:650;flex-wrap:wrap}
${centrado?".pd-portada>div:first-child{text-align:center}.pd-portada h1{max-width:21ch;margin:auto}.pd .pd-portada>div:first-child>p{margin-inline:auto}.pd .pd-acciones{justify-content:center}":""}
.pd .pd-demo{width:min(100%,${centrado?660:510}px);margin:auto;border-radius:26px;background:#fff;color:#0a243d;box-shadow:0 28px 70px #00192d26;overflow:hidden;font-size:17px;scroll-margin:40px}.pd .pd-cab{background:#102d48;color:white;padding:20px 26px}.pd small{font-size:14px}.pd-pantalla{padding:28px;min-height:${agenda?205:260}px;background:#f3f7fa}.pd .pd-estado{display:none}.pd .pd-estado p{margin:0 0 18px;color:#17334d;font-size:17px}.pd .pd-estado small{color:#49657b}
${opciones.map((_,i)=>`.pd-demo:has(input[value="${i}"]:checked) .pd-e${i}{display:block}`).join("")}
.pd .pd-estado .pd-cliente,.pd .pd-estado .pd-voz{width:fit-content;max-width:88%;padding:13px 18px;border-radius:18px;background:white}.pd .pd-estado .pd-cliente{margin-left:auto;background:#b6f2e4;border-bottom-right-radius:3px}.pd .pd-estado .pd-voz{border-bottom-left-radius:3px}.pd-evento{display:flex;gap:22px;align-items:center;border-left:5px solid #e59920;background:#fff1ce;padding:20px;margin-bottom:16px;border-radius:10px}.pd-evento strong{font-size:32px}
.pd fieldset{border:0;padding:8px 20px 22px;margin:0;min-width:0}.pd legend{padding-top:18px;font-weight:700}.pd label{position:relative;display:inline-block;cursor:pointer;margin:4px}.pd input{position:absolute;opacity:0;width:1px}.pd label span{display:inline-block;border:1px solid #cddde6;padding:10px 13px;border-radius:12px;font-size:15px}.pd input:checked+span{background:#102d48;color:white}.pd input:focus-visible+span{outline:3px solid #147bbb}
.pd-par{display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:8%}.pd .pd-pasos{display:grid;grid-template-columns:repeat(3,1fr);list-style:none;gap:5%;margin-top:65px}.pd-pasos li{border-top:4px solid var(--ac);padding:24px 0}.pd li p,.pd details p{font-size:18px;margin-top:15px}.pd .pd-uso>p{margin:18px 0 30px}.pd-fila{display:grid;grid-template-columns:18% 1fr auto;gap:12px;padding:22px 0;border-top:1px solid var(--linea)}.pd-fila time,.pd-fila span{color:var(--suave)}.pd .pd-par ol{padding-left:24px}.pd .pd-par li,.pd details{padding:20px 0;border-bottom:1px solid var(--linea)}.pd summary{cursor:pointer;font-weight:650}.pd #contacto h2{margin-bottom:32px}.pd footer{border-top:1px solid var(--linea)}
@media(max-width:850px){.pd .pd-portada,.pd .pd-par,.pd .pd-pasos{grid-template-columns:1fr;gap:30px}.pd .pd-portada{padding-top:40px}.pd nav{display:none}.pd .pd-pasos{margin-top:40px}.pd .pd-acciones{gap:16px}.pd .pd-cab,.pd-pantalla{padding:18px}.pd .pd-nombre{font-size:25px}.pd .pd-acciones a{font-size:16px}.pd .pd-fila{font-size:15px}.pd .pd-evento{padding:12px;gap:12px}.pd fieldset{padding:8px 10px 18px}.pd footer{font-size:14px}.pd .pd-hablar{padding:10px 14px}.pd h1{font-size:clamp(42px,10vw,68px)}}
`;
}

export function paginaProducto(producto: Producto, texto: string): Diseno & { nombre: string; descripcion: string } {
  const p = datos[producto], agenda = producto === "booka";
  const frase = (campo: string, defecto: string) => esc(texto.match(new RegExp("(?:" + campo + ")" + '\\s*(?:de portada)?\\s*[:=]?\\s*["“«]([^"”»]{1,150})["”»]', 'i'))?.[1] || defecto);
  const titulo = frase("título|titular|headline",p.titulo);
  const boton = frase("(?:botón|cta)",p.boton);
  const correo = texto.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] ?? "hola@dimerso.com";
  const url = "mailto:" + correo + "?subject=" + encodeURIComponent("Quiero conocer " + p.nombre);
  const accion = `<a class="pd-cta" href="${url}">${boton}</a>`;
  const filas = p.filas.map(([hora,consulta,estado])=>`<div class="pd-fila"><time>${hora}</time><b>${consulta}</b><span>${estado}</span></div>`).join("");
  const html = `<div class="pd" id="inicio">
  <header><a class="pd-nombre" href="#inicio">${p.nombre}</a><nav><a href="#ejemplo">Demo</a><a href="#funciona">Cómo funciona</a><a href="#preguntas">Preguntas</a></nav><a class="pd-hablar" href="#contacto">Hablemos</a></header>
  <main><section class="pd-portada"><div><h1>${titulo}</h1><p>${p.descripcion}</p><div class="pd-acciones">${accion}<a href="#funciona">Cómo funciona</a></div></div>${demoDe(p, agenda)}</section>
  <section class="pd-par"><h2>${p.problema}</h2><p>${p.situacion}</p></section>
  <section id="funciona"><h2>${p.proceso}</h2><ol class="pd-pasos">${p.pasos.map(([a,b])=>`<li><h3>${a}</h3><p>${b}</p></li>`).join("")}</ol></section>
  <section class="pd-par"><h2>${p.detalle}</h2><p>${p.explicacion}</p></section>
  <section class="pd-uso"><h2>${p.uso}</h2><p>Datos de ejemplo</p>${filas}</section>
  <section class="pd-par"><h2>${p.inicio}</h2><ol>${p.lista.map(t=>`<li>${t}</li>`).join("")}</ol></section>
  <section class="pd-par" id="preguntas"><h2>Preguntas frecuentes</h2><div>${p.preguntas.map(([a,b])=>`<details><summary>${a}</summary><p>${b}</p></details>`).join("")}</div></section>
  <section id="contacto"><h2>${p.cierre}</h2>${accion}</section></main>
  <footer><a class="pd-nombre" href="#inicio">${p.nombre}</a><a href="mailto:${correo}">${correo}</a></footer></div>`;
  const css = estilosProducto(aspectoDe(agenda, texto), agenda, p.opciones);
  return { nombre:p.nombre, descripcion:p.descripcion, html, css, proyecto:{} };
}
