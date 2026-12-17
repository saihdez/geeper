/**
 * Frases del servidor y de los datos en español (las de servidor.json y las de mensajes/es/frases/). Va en lib, y no
 * dentro de i18n/mensajes-es.ts, para que frases-servidor.ts las reconozca sin depender de los mensajes de la interfaz.
 */
import servidor from "../../mensajes/es/servidor.json";
import frases_anuncios from "../../mensajes/es/frases/anuncios.json";
import frases_catalogos from "../../mensajes/es/frases/catalogos.json";
import frases_sistema from "../../mensajes/es/frases/sistema.json";
import frases_datos from "../../mensajes/es/frases/datos.json";

export const FRASES_ES = { ...servidor.frases, ...frases_anuncios, ...frases_catalogos, ...frases_sistema, ...frases_datos };
