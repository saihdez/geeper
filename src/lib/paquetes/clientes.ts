/**
 * Plantillas para los clientes de Farol, Booka y Delfín: el negocio que usa el producto y quiere sus
 * propios videos para sus propios clientes. Hablan en nombre del negocio (`{negocio}`), no de Dimerso.
 * Las afirmaciones nacen sin aprobar: el negocio confirma que son ciertas para él.
 */
import type { ProductoDimerso } from "../anuncios/esquema";
import type { InfoProducto, Tema } from "./catalogo";

export interface PlantillaCliente {
  id: string;
  producto: ProductoDimerso;
  nombre: string;
  que: string;
  /** A quién le habla el negocio. */
  audiencia: string;
  botonCta: InfoProducto["botonCta"];
  etiquetas: string[];
  temas: Tema[];
  recomendadas: string[];
  calendario: string;
}

/** La prueba de lo que dice un negocio es el propio negocio: él confirma cada frase antes de publicar. */
export const FUENTE_CLIENTE = "Lo confirma el dueño del negocio: es lo que el negocio ofrece hoy";

export const MARCADOR_NEGOCIO = "{negocio}";

export const CLIENTES: PlantillaCliente[] = [
  {
    id: "booka-belleza",
    producto: "booka",
    nombre: "Salón, barbería, spa o centro de estética",
    que: "Un negocio de belleza o bienestar que recibe reservas en línea con Booka.",
    audiencia: "Personas de la zona que buscan una cita y hoy tienen que llamar o escribir para conseguirla.",
    botonCta: "Reservar",
    etiquetas: ["#Belleza", "#Reservas", "#CostaRica", "#CitaEnLínea"],
    recomendadas: ["instagram-reels", "facebook-reels", "tiktok-infeed"],
    calendario: "constancia-8",
    temas: [
      {
        id: "reserva-ya", nombre: "Reserva tu cita en línea", marco: "pas",
        gancho: "¿Quieres cita en {negocio} y no te contestan?",
        dolor: "Llamar y esperar respuesta le quita las ganas a cualquiera.",
        promesa: "Ahora reservas tu cita en línea, a la hora que quieras, en {negocio}.",
        prueba: "Eliges el servicio, el día y la hora desde tu teléfono.",
        cta: "Reserva en el enlace",
        hipotesis: "Decir que ya no hay que llamar es el beneficio más claro para quien busca cita.",
        afirmaciones: [{ id: "af-reserva", texto: "En {negocio} se puede reservar cita en línea" }],
      },
      {
        id: "servicios", nombre: "Lo que hacemos", marco: "fab",
        gancho: "Esto es lo que puedes hacerte en {negocio}.",
        dolor: "No siempre es fácil saber qué servicios hay y cuánto tardan.",
        promesa: "Mira nuestros servicios y escoge el que quieres antes de llegar.",
        prueba: "Cada servicio se ve con su duración y se reserva con un clic.",
        cta: "Mira los servicios y reserva",
        hipotesis: "Enseñar el trabajo real genera más confianza que describirlo.",
        afirmaciones: [{ id: "af-servicios", texto: "En {negocio} se pueden ver los servicios y reservarlos en línea" }],
      },
      {
        id: "equipo", nombre: "Conoce al equipo", marco: "historia",
        gancho: "Ellas y ellos te atienden en {negocio}.",
        dolor: "Elegir un lugar nuevo da dudas: ¿quién me va a atender?",
        promesa: "Conoce al equipo y escoge con quién quieres tu cita.",
        prueba: "Cada persona del equipo tiene su propia agenda.",
        cta: "Reserva con quien prefieras",
        hipotesis: "Ver caras reales baja la duda de la primera visita.",
        afirmaciones: [{ id: "af-equipo", texto: "En {negocio} se puede reservar con una persona del equipo en particular" }],
      },
      {
        id: "recordatorio", nombre: "Tu cita, sin olvidos", marco: "bab",
        gancho: "Se te pasó la cita. A todas nos pasa.",
        dolor: "Olvidar una cita es incómodo para ti y deja un espacio vacío.",
        promesa: "Con tu reserva en línea tienes todo claro: día, hora y servicio.",
        prueba: "Recibes los datos de tu cita al reservar.",
        cta: "Reserva tu próxima cita",
        hipotesis: "Un problema que todos conocen invita a compartir el video.",
        afirmaciones: [{ id: "af-recordar", texto: "En {negocio} la persona recibe los datos de su cita al reservar" }],
      },
    ],
  },
  {
    id: "delfin-mensajes",
    producto: "delfin",
    nombre: "Negocio que atiende por WhatsApp, Messenger o Instagram",
    que: "Un negocio cuyo asistente Delfín contesta los mensajes de sus clientes.",
    audiencia: "Clientes que escriben por mensaje para preguntar precios, horarios o si hay lugar.",
    botonCta: "Contactar",
    etiquetas: ["#WhatsApp", "#AtenciónAlCliente", "#CostaRica"],
    recomendadas: ["facebook-reels", "instagram-reels", "instagram-stories"],
    calendario: "constancia-8",
    temas: [
      {
        id: "escribenos", nombre: "Escríbenos y te contestamos", marco: "aida",
        gancho: "Escríbele a {negocio} cuando quieras.",
        dolor: "Nadie quiere esperar horas para saber un precio.",
        promesa: "Pregunta por WhatsApp, Messenger o Instagram y recibe respuesta al momento.",
        prueba: "Te contestamos con los precios y horarios de hoy.",
        cta: "Escríbenos ahora",
        hipotesis: "Invitar a escribir, sin más pasos, es el llamado más fácil de seguir.",
        afirmaciones: [{ id: "af-escribe", texto: "{negocio} responde mensajes por WhatsApp, Messenger e Instagram" }],
      },
      {
        id: "horarios", nombre: "Horarios y precios sin esperar", marco: "pas",
        gancho: "¿A qué hora abren? ¿Cuánto cuesta?",
        dolor: "Estas dos preguntas se repiten todo el día.",
        promesa: "En {negocio} las respondemos al instante, a cualquier hora.",
        prueba: "Los datos que te damos son los vigentes.",
        cta: "Pregúntanos por mensaje",
        hipotesis: "Nombrar las preguntas más comunes hace que la persona se reconozca.",
        afirmaciones: [{ id: "af-horarios", texto: "{negocio} responde por mensaje horarios, precios y disponibilidad al momento" }],
      },
      {
        id: "persona", nombre: "Siempre hay una persona", marco: "fab",
        gancho: "¿Con quién hablas cuando escribes a {negocio}?",
        dolor: "A veces uno necesita a una persona, no a una máquina.",
        promesa: "Lo que el asistente no sabe, lo atiende nuestro equipo.",
        prueba: "Cuando una persona del equipo responde, el asistente se detiene.",
        cta: "Escríbenos",
        hipotesis: "Decir que hay una persona detrás da confianza a quien duda.",
        afirmaciones: [{ id: "af-persona", texto: "En {negocio}, una persona del equipo atiende lo que el asistente no puede responder" }],
      },
      {
        id: "fuera-horario", nombre: "Fuera de horario también", marco: "bab",
        gancho: "Es de noche y quieres reservar.",
        dolor: "Fuera de horario, nadie contesta y la idea se enfría.",
        promesa: "Escríbele a {negocio} y te respondemos aunque ya hayamos cerrado.",
        prueba: "Dejas tu mensaje y el equipo continúa en cuanto abre.",
        cta: "Déjanos tu mensaje",
        hipotesis: "La hora fuera de horario es cuando más se pierden clientes.",
        afirmaciones: [{ id: "af-noche", texto: "{negocio} responde mensajes también fuera de su horario" }],
      },
    ],
  },
  {
    id: "farol-pyme",
    producto: "farol",
    nombre: "Pyme que vende, factura y cobra con Farol",
    que: "Un negocio que lleva sus ventas, pedidos y facturas en Farol.",
    audiencia: "Clientes del negocio que compran, piden factura y quieren saber cuándo les llega su pedido.",
    botonCta: "Contactar",
    etiquetas: ["#PymesCR", "#CostaRica", "#FacturaElectrónica"],
    recomendadas: ["facebook-feed", "instagram-reels", "tiktok-infeed"],
    calendario: "constancia-8",
    temas: [
      {
        id: "factura", nombre: "Tu factura electrónica", marco: "pas",
        gancho: "¿Necesitas factura electrónica de tu compra?",
        dolor: "Pedir una factura y esperar días es una molestia.",
        promesa: "En {negocio} te la entregamos con tu compra.",
        prueba: "Llevamos nuestras ventas y facturas en un mismo sistema.",
        cta: "Compra en {negocio}",
        hipotesis: "Para quien compra para su negocio, la factura rápida es un motivo de elección.",
        afirmaciones: [{ id: "af-factura", texto: "{negocio} emite factura electrónica con la compra" }],
      },
      {
        id: "pedido", nombre: "Tu pedido, claro", marco: "aida",
        gancho: "¿Dónde está mi pedido?",
        dolor: "No saber cuándo llega algo genera llamadas y dudas.",
        promesa: "En {negocio} llevamos los pedidos al día para decirte con claridad cuándo llega el tuyo.",
        prueba: "Nuestros pedidos y compras están ordenados en un solo lugar.",
        cta: "Haz tu pedido",
        hipotesis: "Responder la pregunta más común antes de que se haga genera confianza.",
        afirmaciones: [{ id: "af-pedido", texto: "{negocio} lleva sus pedidos ordenados para informar cuándo llega cada uno" }],
      },
      {
        id: "detras", nombre: "Así trabajamos", marco: "historia",
        gancho: "Mira cómo preparamos tu pedido en {negocio}.",
        dolor: "Comprar a un negocio que no conoces da dudas.",
        promesa: "Te mostramos cómo trabajamos, sin filtros.",
        prueba: "Un negocio ordenado por dentro atiende mejor por fuera.",
        cta: "Conócenos",
        hipotesis: "Mostrar el detrás de cámaras acerca a la marca.",
        afirmaciones: [],
      },
      {
        id: "oferta", nombre: "Lo que tenemos esta semana", marco: "4p",
        gancho: "Esto es lo que tenemos esta semana en {negocio}.",
        dolor: "Si no sabes qué hay disponible, no compras.",
        promesa: "Te contamos lo disponible hoy, con precios claros.",
        prueba: "Nuestro inventario está al día.",
        cta: "Escríbenos para pedir",
        hipotesis: "Una lista corta y concreta es más fácil de pasar a la acción.",
        afirmaciones: [{ id: "af-inventario", texto: "{negocio} mantiene su inventario al día" }],
      },
    ],
  },
];

export function plantillaCliente(id: string): PlantillaCliente | undefined {
  return CLIENTES.find((x) => x.id === id);
}
