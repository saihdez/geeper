/**
 * Todos los textos en español: mensajes/es.json (lo de todas las pantallas) y un archivo por área en
 * mensajes/es/; el nombre del archivo es la clave del área: useTranslations("<área>.<pantalla>").
 */
import nucleo from "../../mensajes/es.json";
import editor from "../../mensajes/es/editor.json";
import paneles from "../../mensajes/es/paneles.json";
import ajustes from "../../mensajes/es/ajustes.json";
import anuncios from "../../mensajes/es/anuncios.json";
import media from "../../mensajes/es/media.json";
import invitaciones from "../../mensajes/es/invitaciones.json";
import escenas from "../../mensajes/es/escenas.json";
import shady from "../../mensajes/es/shady.json";
import shadyImagenes from "../../mensajes/es/shady-imagenes.json";
import shadySites from "../../mensajes/es/shady-sites.json";
import shadyProgramadas from "../../mensajes/es/shady-programadas.json";
import shadyProyectos from "../../mensajes/es/shady-proyectos.json";
import shadyMapas from "../../mensajes/es/shady-mapas.json";
import servidor from "../../mensajes/es/servidor.json";
import voces from "../../mensajes/es/voces.json";
import frases_anuncios from "../../mensajes/es/frases/anuncios.json";
import frases_catalogos from "../../mensajes/es/frases/catalogos.json";
import frases_sistema from "../../mensajes/es/frases/sistema.json";
import frases_datos from "../../mensajes/es/frases/datos.json";

/** Frases del servidor y de los datos (src/lib/frases-servidor.ts): las de servidor.json y las de mensajes/es/frases/. */
const frases = { ...servidor.frases, ...frases_anuncios, ...frases_catalogos, ...frases_sistema, ...frases_datos };

const mensajes = { ...nucleo, editor, paneles, ajustes, anuncios, media, invitaciones, escenas, shady, shadyImagenes, shadySites, shadyProgramadas, shadyProyectos, shadyMapas, servidor: { ...servidor, frases }, voces };
export default mensajes;
