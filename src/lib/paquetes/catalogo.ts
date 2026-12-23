/**
 * Plantillas de campaña: qué dice cada producto de Dimerso y cómo se adapta a cada plataforma.
 *
 * Los datos del producto salen de lo que cada repo dice de sí mismo (README). Las afirmaciones nacen SIN
 * aprobar: la revisión de Anuncios las marca hasta que alguien aporte la prueba. Aquí no hay cifras,
 * premios ni resultados inventados.
 */
import type { ProductoDimerso } from "../anuncios/esquema";
import type { IdSeccion } from "./secciones";

export type Parte = "gancho" | "dolor" | "promesa" | "prueba" | "cta";

export interface Tema {
  id: string;
  nombre: string;
  marco: "pas" | "aida" | "bab" | "fab" | "4p" | "historia";
  gancho: string;
  dolor: string;
  promesa: string;
  prueba: string;
  cta: string;
  hipotesis: string;
  afirmaciones: { id: string; texto: string }[];
}

export interface InfoProducto {
  id: ProductoDimerso;
  nombre: string;
  /** Una línea, en palabras simples. */
  que: string;
  audiencia: string;
  botonCta: "Más información" | "Reservar" | "Contactar" | "Registrarte";
  categoria: "ninguna";
  etiquetas: string[];
  temas: Tema[];
  /** Dónde llevar a la gente. Vacío = lo decide la persona (es lo primero que se le pide). */
  destino: string;
  /** De dónde sale la prueba de las afirmaciones, para que quien aprueba sepa qué confirmar. */
  fuente: string;
  /** Lo que mejor encaja con su audiencia: plataformas y calendario ya elegidos. */
  recomendadas: string[];
  calendario: string;
}

export const PRODUCTOS: Record<ProductoDimerso, InfoProducto> = {
  farol: {
    id: "farol",
    nombre: "Farol",
    que: "La plataforma de gestión para pymes costarricenses: conecta ventas, operación y dinero.",
    audiencia: "Dueñas y dueños de pymes en Costa Rica que hoy llevan ventas, inventario y cobros en hojas sueltas y sólo piensan en facturación cuando toca.",
    botonCta: "Más información",
    categoria: "ninguna",
    etiquetas: ["#Farol", "#PymesCR", "#FacturaciónElectrónica", "#CostaRica", "#GestiónEmpresarial"],
    destino: "",
    fuente: "Descripción de Farol en su repositorio (README) y lo que el dueño confirma que hoy hace el producto",
    recomendadas: ["linkedin-video", "facebook-feed", "instagram-reels"],
    calendario: "lanzamiento-4",
    temas: [
      {
        id: "factura", nombre: "Facturación sin sustos", marco: "pas",
        gancho: "¿La factura electrónica te quita el sueño?",
        dolor: "Si tu negocio es pequeño, facturar a mano o con tres programas distintos te roba tiempo cada semana.",
        promesa: "Con Farol facturas en el mismo lugar donde llevas tus ventas.",
        prueba: "Farol entra por la facturación electrónica, que toda pyme costarricense tiene que resolver.",
        cta: "Conoce Farol",
        hipotesis: "Empezar por la facturación, que es la obligación, atrae más a quien aún no usa nada.",
        afirmaciones: [{ id: "af-factura", texto: "Farol permite emitir facturas electrónicas desde el mismo sistema donde se llevan las ventas" }],
      },
      {
        id: "todo-junto", nombre: "Ventas, inventario y cobros juntos", marco: "bab",
        gancho: "Tus ventas en un lado, el inventario en otro y los cobros en tu cabeza.",
        dolor: "Cuando cada cosa vive en un lugar distinto, nunca sabes qué tienes ni qué te deben.",
        promesa: "Farol conecta ventas, operación y dinero para que veas todo en un solo lugar.",
        prueba: "Pedidos, compras, inventario, cobros y finanzas viven dentro de la misma plataforma.",
        cta: "Mira cómo funciona",
        hipotesis: "Mostrar el antes desordenado y el después ordenado se entiende sin explicar funciones.",
        afirmaciones: [{ id: "af-junto", texto: "Farol conecta ventas, pedidos, compras, inventario, cobros y finanzas en una sola plataforma" }],
      },
      {
        id: "numeros", nombre: "Tus números claros", marco: "aida",
        gancho: "¿Sabes cuánto ganó tu negocio este mes?",
        dolor: "Muchas pymes lo adivinan porque los datos están repartidos.",
        promesa: "Con la operación y el dinero conectados, las cuentas dejan de ser una sorpresa.",
        prueba: "Farol lleva la operación y las finanzas en el mismo sitio.",
        cta: "Pide una demostración",
        hipotesis: "Una pregunta directa sobre el número que no se sabe engancha más que una función.",
        afirmaciones: [{ id: "af-numeros", texto: "Farol permite ver las finanzas del negocio junto con sus ventas y su operación" }],
      },
      {
        id: "no-es-factura", nombre: "No es sólo facturar", marco: "fab",
        gancho: "Farol no es un programa de facturación.",
        dolor: "Pensar que sólo sirve para facturar hace que la pyme se quede corta cuando crece.",
        promesa: "Se empieza facturando y se crece hacia pedidos, compras, inventario, cobros y finanzas.",
        prueba: "Cada negocio usa lo que necesita ahora y suma el resto después.",
        cta: "Descubre Farol",
        hipotesis: "Corregir la idea equivocada («sólo facturación») genera curiosidad.",
        afirmaciones: [{ id: "af-crece", texto: "Farol crece de la facturación a pedidos, compras, inventario, cobros y finanzas" }],
      },
    ],
  },
  booka: {
    id: "booka",
    nombre: "Booka",
    que: "Reservas en línea para negocios de belleza y bienestar en Costa Rica (BeautyBox Reservas).",
    audiencia: "Dueñas y dueños de salones, barberías, spas y centros de estética en Costa Rica que hoy agendan por llamadas y mensajes.",
    botonCta: "Reservar",
    categoria: "ninguna",
    etiquetas: ["#Booka", "#ReservasEnLínea", "#Belleza", "#Bienestar", "#CostaRica"],
    destino: "https://www.dimerso.com/es#product-booka",
    fuente: "Descripción de Booka (BeautyBox Reservas) en su repositorio (README) y lo que el dueño confirma que hoy hace el producto",
    recomendadas: ["instagram-reels", "tiktok-infeed", "facebook-reels"],
    calendario: "lanzamiento-4",
    temas: [
      {
        id: "reservas", nombre: "Reservas sin llamadas", marco: "pas",
        gancho: "¿Cuántas veces al día contestas «¿tienes campo hoy?»",
        dolor: "Agendar por llamadas y mensajes te interrumpe mientras atiendes a quien ya está en la silla.",
        promesa: "Con Booka tus clientes reservan en línea, y tú ves la agenda completa.",
        prueba: "Booka incluye reserva pública para que la clienta elija su cita por su cuenta.",
        cta: "Reserva una demostración",
        hipotesis: "Nombrar la pregunta que todos contestan veinte veces al día conecta de inmediato.",
        afirmaciones: [{ id: "af-reserva", texto: "Booka permite que los clientes reserven en línea desde una página pública del negocio" }],
      },
      {
        id: "agenda", nombre: "Sucursales y equipo en orden", marco: "fab",
        gancho: "Dos sucursales, seis personas y una sola agenda.",
        dolor: "Cuando crece el equipo, la agenda de papel o de chat se cruza y alguien espera de más.",
        promesa: "Booka organiza sucursales, recursos y personas en un solo calendario.",
        prueba: "La agenda de Booka separa sucursales y recursos, y se conecta con calendarios.",
        cta: "Mira la agenda",
        hipotesis: "Un ejemplo concreto de equipo grande atrae a negocios que ya sienten el desorden.",
        afirmaciones: [{ id: "af-agenda", texto: "Booka maneja sucursales y recursos con su agenda y se integra con calendarios" }],
      },
      {
        id: "clientes", nombre: "Conoce a tus clientas", marco: "bab",
        gancho: "¿Recuerdas qué se hizo tu clienta la última vez?",
        dolor: "Sin historial, cada visita empieza de cero y se pierde la atención personal.",
        promesa: "Booka guarda a tus clientes y sus citas para que cada visita se sienta personal.",
        prueba: "Booka incluye gestión de clientes y reportes del negocio.",
        cta: "Conoce Booka",
        hipotesis: "El trato personal es lo que más valoran los negocios de belleza.",
        afirmaciones: [{ id: "af-clientes", texto: "Booka incluye gestión de clientes, mensajes y reportes" }],
      },
      {
        id: "factura-cita", nombre: "Cita, cobro y factura", marco: "aida",
        gancho: "La cita termina, ¿y la factura?",
        dolor: "Después de atender hay que cobrar y facturar, y eso se acumula al cierre del día.",
        promesa: "Booka lleva la reserva y la facturación fiscal en la misma herramienta.",
        prueba: "Booka incluye facturación fiscal junto con las reservas.",
        cta: "Pide tu demostración",
        hipotesis: "Mostrar que la facturación está resuelta evita una objeción antes de que aparezca.",
        afirmaciones: [{ id: "af-fiscal", texto: "Booka incluye facturación fiscal junto con la reserva" }],
      },
    ],
  },
  delfin: {
    id: "delfin",
    nombre: "Delfín",
    que: "El asistente que contesta WhatsApp, Messenger e Instagram de un negocio con datos al momento.",
    audiencia: "Negocios que reciben muchos mensajes por WhatsApp, Messenger e Instagram y no alcanzan a contestarlos todos a tiempo.",
    botonCta: "Contactar",
    categoria: "ninguna",
    etiquetas: ["#Delfín", "#WhatsAppBusiness", "#AtenciónAlCliente", "#Mensajería", "#CostaRica"],
    destino: "https://www.dimerso.com/es/delfin",
    fuente: "Descripción de Delfín en su repositorio (README) y lo que el dueño confirma que hoy hace el producto",
    recomendadas: ["facebook-reels", "instagram-reels", "tiktok-infeed"],
    calendario: "lanzamiento-4",
    temas: [
      {
        id: "respuesta", nombre: "Respuestas al momento", marco: "pas",
        gancho: "Te escriben a las 10 de la noche. ¿Quién contesta?",
        dolor: "Un cliente que no recibe respuesta a tiempo se va con otro negocio.",
        promesa: "Delfín contesta por WhatsApp, Messenger e Instagram con precios, horarios y espacios al momento.",
        prueba: "Delfín consulta los datos del negocio en el momento: servicios, precios, horarios y disponibilidad.",
        cta: "Habla con nosotros",
        hipotesis: "La hora incómoda de un mensaje es una situación que todo dueño reconoce.",
        afirmaciones: [{ id: "af-respuesta", texto: "Delfín responde mensajes de WhatsApp, Messenger e Instagram con datos consultados en el momento" }],
      },
      {
        id: "equipo", nombre: "Tu equipo sigue al mando", marco: "fab",
        gancho: "«¿Y si el asistente dice algo que no es?»",
        dolor: "El miedo a que una herramienta conteste mal frena a muchos negocios.",
        promesa: "Lo que Delfín no sabe, se lo deja a tu equipo, y se pausa cuando una persona contesta.",
        prueba: "Delfín mantiene el contexto de cada conversación y separa lo que debe revisar una persona.",
        cta: "Conoce Delfín",
        hipotesis: "Responder la objeción más común en el gancho baja la barrera de confianza.",
        afirmaciones: [{ id: "af-equipo", texto: "Delfín deja para el equipo lo que no puede responder y se pausa cuando una persona del negocio contesta" }],
      },
      {
        id: "contexto", nombre: "No pregunta lo mismo dos veces", marco: "bab",
        gancho: "«Ya te dije mi nombre tres veces.»",
        dolor: "Que cada mensaje empiece de cero cansa al cliente.",
        promesa: "Delfín recuerda lo que se habló en cada conversación y sigue desde ahí.",
        prueba: "Delfín mantiene el contexto de cada conversación.",
        cta: "Mira una conversación",
        hipotesis: "Una queja de cliente conocida se entiende al instante y se comparte.",
        afirmaciones: [{ id: "af-contexto", texto: "Delfín mantiene el contexto de cada conversación" }],
      },
      {
        id: "canales", nombre: "Tres canales, un solo asistente", marco: "aida",
        gancho: "WhatsApp, Messenger e Instagram a la vez.",
        dolor: "Revisar tres bandejas distintas hace que algo siempre se quede sin respuesta.",
        promesa: "Delfín atiende los tres canales con la misma información del negocio.",
        prueba: "Delfín lee los datos del negocio por su API y atiende los tres canales.",
        cta: "Pídelo para tu negocio",
        hipotesis: "Nombrar los tres canales hace que cada persona se vea reflejada en uno.",
        afirmaciones: [{ id: "af-canales", texto: "Delfín atiende WhatsApp, Messenger e Instagram con los datos del negocio" }],
      },
    ],
  },
};

/** Cómo se adapta un mismo mensaje a cada plataforma: qué partes dice, en qué orden y qué cuidar. */
export interface PerfilPlataforma {
  /** Id de ubicación de Anuncios (lib/anuncios/catalogo.ts). */
  ubicacion: string;
  partes: Parte[];
  /** Hora de partida, para ajustarla luego con «Cómo les fue». */
  hora: string;
  /** Cuántas etiquetas llevar. */
  etiquetas: number;
  /** Veces por semana con las que arranca el plan en esta plataforma. */
  porSemana: number;
  consejos: string[];
}

export const PERFILES: PerfilPlataforma[] = [
  { ubicacion: "tiktok-infeed", partes: ["gancho", "dolor", "promesa", "cta"], hora: "19:00", etiquetas: 4, porSemana: 3,
    consejos: ["El gancho en la primera frase: si no engancha en dos segundos, se pasan.", "Subtítulos grandes y un solo mensaje por video.", "Tono cercano, como hablar con un conocido."] },
  { ubicacion: "instagram-reels", partes: ["gancho", "promesa", "prueba", "cta"], hora: "12:30", etiquetas: 5, porSemana: 3,
    consejos: ["Imagen cuidada y texto corto en pantalla.", "Cuida que el texto no quede detrás de los botones de la app.", "Las etiquetas van al final de la descripción."] },
  { ubicacion: "youtube-shorts", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "18:00", etiquetas: 3, porSemana: 2,
    consejos: ["Un título claro: YouTube lo usa para buscar.", "Puede explicar un poco más que TikTok.", "Cierra con una pregunta para que comenten."] },
  { ubicacion: "instagram-stories", partes: ["gancho", "promesa", "cta"], hora: "09:00", etiquetas: 0, porSemana: 4,
    consejos: ["Muy corto: una sola idea.", "Cierra con un llamado claro (un enlace o una pregunta).", "Desaparece en 24 horas: sirve para recordar y avisar."] },
  { ubicacion: "instagram-feed", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "12:00", etiquetas: 5, porSemana: 2,
    consejos: ["Formato cuadrado: el mensaje se entiende aun sin sonido.", "Una descripción que se lea sola.", "Ideal para lo que quieres que se quede en tu perfil."] },
  { ubicacion: "facebook-reels", partes: ["gancho", "dolor", "promesa", "cta"], hora: "20:00", etiquetas: 2, porSemana: 2,
    consejos: ["Funciona bien con quien ya sigue tu página.", "Pocas etiquetas, mejor una pregunta al final.", "Mensaje práctico y fácil de compartir."] },
  { ubicacion: "facebook-feed", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "11:00", etiquetas: 2, porSemana: 2,
    consejos: ["Cuadrado y con subtítulos: muchos lo ven sin sonido.", "Un texto de acompañamiento breve y con el enlace.", "Útil para negocios locales."] },
  { ubicacion: "linkedin-video", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "08:30", etiquetas: 3, porSemana: 2,
    consejos: ["Tono más serio y de negocio.", "Habla del resultado para el negocio, no de la función.", "Mejor entre semana, por la mañana."] },
  { ubicacion: "youtube-instream", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "18:00", etiquetas: 3, porSemana: 1,
    consejos: ["Formato horizontal: más espacio para explicar.", "Lo importante en los primeros segundos: se puede saltar.", "Sólo si lo vas a pautar como anuncio."] },
];

export function perfil(ubicacion: string): PerfilPlataforma | undefined {
  return PERFILES.find((p) => p.ubicacion === ubicacion);
}

/** Piezas que no son un video con guion: se hacen en otra sección. */
export interface PiezaSeccion {
  seccion: Exclude<IdSeccion, "nuevo-video" | "resultados">;
  nombre: (p: string, t: Tema) => string;
  nota: (p: string, t: Tema) => string;
}

export const PIEZAS_SECCION: PiezaSeccion[] = [
  { seccion: "avatares", nombre: (p, t) => `Presentador: ${t.nombre}`, nota: (p, t) => `Una persona dice a cámara el guion de «${t.nombre}». Crea o elige tu avatar en Avatares.` },
  { seccion: "clips", nombre: (p) => `Clips de una demostración de ${p}`, nota: (p) => `Graba entre 3 y 5 minutos de ${p} en pantalla, explicando un caso real, y saca los mejores momentos en Clips.` },
  { seccion: "escenas-3d", nombre: (p) => `Título animado de ${p}`, nota: (p, t) => `Título en 3D, listo para pegar. Texto principal: «${p}». Línea de abajo: «${t.promesa}». Úsalo para abrir o cerrar los videos; Escenas 3D tiene plantillas.` },
  { seccion: "workflows", nombre: (p) => `Imagen de portada de ${p}`, nota: (p, t) => `Descripción lista para la IA: «fondo limpio y moderno para ${p}, pensado para un negocio pequeño en Costa Rica; tema: ${t.nombre.toLowerCase()}; sin texto, sin logos ajenos y sin personas reales». Revisa el resultado antes de usarlo.` },
  { seccion: "invitaciones", nombre: (p) => `Invitación a una demostración de ${p}`, nota: (p, t) => `Invitación lista para llenar. Título: «Demostración en vivo de ${p}». Texto: «${t.promesa} Confirma tu lugar.» Sólo falta la fecha y la hora de la demostración.` },
  { seccion: "juegos", nombre: (p) => `Minijuego de ${p}`, nota: (p) => `Un juego corto con la marca ${p} para que la gente interactúe. Opcional: empieza por los videos.` },
];
