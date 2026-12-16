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
import servidor from "../../mensajes/es/servidor.json";
import voces from "../../mensajes/es/voces.json";

const mensajes = { ...nucleo, editor, paneles, ajustes, anuncios, media, invitaciones, escenas, shady, servidor, voces };
export default mensajes;
