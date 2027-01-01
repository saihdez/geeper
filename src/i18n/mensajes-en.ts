/**
 * Todos los textos en inglés: mensajes/en.json (lo de todas las pantallas) y un archivo por área en
 * mensajes/en/; el nombre del archivo es la clave del área: useTranslations("<área>.<pantalla>").
 */
import nucleo from "../../mensajes/en.json";
import editor from "../../mensajes/en/editor.json";
import paneles from "../../mensajes/en/paneles.json";
import ajustes from "../../mensajes/en/ajustes.json";
import anuncios from "../../mensajes/en/anuncios.json";
import media from "../../mensajes/en/media.json";
import invitaciones from "../../mensajes/en/invitaciones.json";
import escenas from "../../mensajes/en/escenas.json";
import shady from "../../mensajes/en/shady.json";
import shadyImagenes from "../../mensajes/en/shady-imagenes.json";
import shadySites from "../../mensajes/en/shady-sites.json";
import shadyProgramadas from "../../mensajes/en/shady-programadas.json";
import shadyProyectos from "../../mensajes/en/shady-proyectos.json";
import shadyMapas from "../../mensajes/en/shady-mapas.json";
import shadySeguridad from "../../mensajes/en/shady-seguridad.json";
import shadyAprendido from "../../mensajes/en/shady-aprendido.json";
import servidor from "../../mensajes/en/servidor.json";
import voces from "../../mensajes/en/voces.json";
import clientes from "../../mensajes/en/clientes.json";
import conversacion from "../../mensajes/en/conversacion.json";
import diagnostico from "../../mensajes/en/diagnostico.json";
import ensayo from "../../mensajes/en/ensayo.json";
import grabar from "../../mensajes/en/grabar.json";
import tv from "../../mensajes/en/tv.json";
import queFunciona from "../../mensajes/en/que-funciona.json";
import mediosLibres from "../../mensajes/en/medios-libres.json";
import acciones from "../../mensajes/en/acciones.json";
import musica from "../../mensajes/en/musica.json";
import frases_anuncios from "../../mensajes/en/frases/anuncios.json";
import frases_catalogos from "../../mensajes/en/frases/catalogos.json";
import frases_sistema from "../../mensajes/en/frases/sistema.json";
import frases_datos from "../../mensajes/en/frases/datos.json";

/** Frases del servidor y de los datos (src/lib/frases-servidor.ts): las de servidor.json y las de mensajes/en/frases/. */
const frases = { ...servidor.frases, ...frases_anuncios, ...frases_catalogos, ...frases_sistema, ...frases_datos };

const mensajes = { ...nucleo, editor, paneles, ajustes, anuncios, media, invitaciones, escenas, shady, shadyImagenes, shadySites, shadyProgramadas, shadyProyectos, shadyMapas, shadySeguridad, shadyAprendido, servidor: { ...servidor, frases }, voces, diagnostico, clientes, conversacion, ensayo, grabar, tv, queFunciona, mediosLibres, acciones, musica };
export default mensajes;
