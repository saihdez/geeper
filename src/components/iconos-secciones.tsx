/**
 * Iconos del panel de la izquierda (barra.tsx): uno por sección de DESTINOS, y al final los de objetos sueltos
 * (carpeta, clip, papelera…). En la interfaz van éstos y nunca un emoji (`tests/aspecto-ia.test.ts`). Dibujados a mano en 24×24 con
 * trazo, para que se reconozcan también con el panel cerrado (sólo iconos).
 */
const TRAZOS: Record<string, React.ReactNode> = {
  // Inicio: cuatro cuadros (todas las herramientas).
  "/": <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><path d="M16.75 13.5v6.5M13.5 16.75H20" /></>,
  // Biblioteca: tres lomos en un estante, uno inclinado.
  "/biblioteca": <><path d="M4 20h16" /><rect x="5" y="5" width="3.5" height="15" rx="1" /><rect x="10" y="7" width="3.5" height="13" rx="1" /><path d="m15.5 8.2 3.4-.9 3.1 11.6-3.4.9z" /></>,
  // Mis videos: una pantalla con «reproducir».
  "/videos": <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3z" /></>,
  // Nuevo video: un más en un círculo.
  "/nuevo": <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  // Clips: tijeras.
  "/clips": <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" /></>,
  // Avatares: una persona.
  // One-shot: un cuadro vertical que se reproduce.
  "/foto-a-video": <><rect x="2.5" y="5" width="9" height="9" rx="1.5" /><path d="m3 12 2.500-2.500 3 3M14 8h2.500a2 2 0 0 1 2 2v1M16.500 9l2 2 2-2" /><rect x="11.500" y="14" width="10" height="7" rx="1.5" /><path d="m15.500 16 2.500 1.500-2.500 1.500z" /></>,
  "/one-shot": <><rect x="6" y="2.5" width="12" height="19" rx="2" /><path d="M10.5 9v6l4.5-3z" /></>,
  // Video de modelo: una persona con vestido entre dos bordes de pantalla.
  "/video-modelo": <><circle cx="12" cy="4.5" r="2" /><path d="M9.5 9h5l-1 4 2.5 5h-8l2.5-5zM10.5 18v3.5M13.5 18v3.5M3 4v16M21 4v16" /></>,
  "/grabar": <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /><circle cx="12" cy="10" r="2.5" /></>,
  "/avatares": <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></>,
  // Crear una imagen: una foto con un destello.
  "/imagen": <><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6" /><path d="m4 17 5-5 4 4 2-2 5 5M18 2.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" /></>,
  // Workflows: pasos conectados.
  "/workflows": <><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="12" cy="18" r="2.5" /><path d="M8.5 6h7M7.3 8.2l3.4 7.6M16.7 8.2l-3.4 7.6" /></>,
  // Escenas 3D: un cubo.
  "/audio": <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
  // Música: unos audífonos.
  "/musica": <path d="M4 17v-4a8 8 0 0 1 16 0v4M4 15.500h2.500v5H5.500A1.500 1.500 0 0 1 4 19zM20 15.500h-2.500v5h1A1.500 1.500 0 0 0 20 19z" />,
  "/angulos": <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M12 1v4M12 19v4M1 12h4M19 12h4" /></>,
  "/tablero": <><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></>,
  "/editar/foto": <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" />,
  "/editar/video": <path d="M3 4h18v16H3zM3 9h18M3 15h18M8 4v5M16 4v5M8 15v5M16 15v5" />,
  "/editar/portada": <path d="m12 19 7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6M11 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4" />,
  "/editar/textos": <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" />,
  // De foto a 3D: una foto y un cubo. Un lugar: montañas. Modelos 3D: un cubo que gira. Ayuda: una pregunta.
  "/foto-a-3d": <><path d="M3 5h10v10H3zM3 12l3-3 4 4" /><path d="m15 11 3-1.7 3 1.7v4l-3 1.7-3-1.7zM15 11l3 1.7 3-1.7M18 12.7v4M8 18v2h4" /></>,
  "/lugar-3d": <><path d="M2 19h20M4 19l5-9 4 6 3-4 5 7" /><circle cx="17" cy="5" r="2" /></>,
  "/modelos-3d": <><path d="m12 7 5 2.8v5l-5 2.7-5-2.7v-5zM7 9.8l5 2.7 5-2.7M12 12.5v5" /><path d="M20 7a9.5 9.5 0 0 0-16 0M4 3v4h4" /></>,
  "/ayuda": <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.2M12 16.5h.01" /></>,
  "/fondo": <><path d="m15 4 5 5M4 20 16 8M17 3v2M21 7h-2M7 3v2M3 7h2" /></>,
  "/elementos": <><path d="M12 3 4 7.500v9L12 21l8-4.500v-9z" /><path d="M4 7.500 12 12l8-4.500M12 12v9" /></>,
  "/varias-fotos": <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><path d="m13.500 17.500 2.500 2.500 5-5.500" /></>,
  "/fotos-de-video": <><rect x="7" y="3" width="14" height="14" rx="1.5" /><path d="M3 7v14h14M11 13l3-3 3 3" /></>,
  "/escenas-3d": <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>,
  // Trabajos: un reloj.
  "/trabajos": <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  // Anuncios: un megáfono.
  // Televisor: una pantalla con su pie.
  "/tv": <><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M9 20h6M12 17v3" /></>,
  "/anuncios": <><path d="M3 10v4h4l6 4V6l-6 4z" /><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a7.5 7.5 0 0 1 0 11" /></>,
  // Invitaciones: un sobre.
  "/invitaciones": <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  // Webs: un globo.
  "/webs": <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.7 2.7 2.7 15.3 0 18M12 3c-2.7 2.7-2.7 15.3 0 18" /></>,
  // Juegos: un control.
  "/juegos": <><path d="M7 7h10a5 5 0 0 1 0 10c-1.6 0-2.4-1-3-2h-4c-.6 1-1.4 2-3 2A5 5 0 0 1 7 7z" /><path d="M7 10v4M5 12h4M15.5 11h.01M17.5 13h.01" /></>,
  // Estilos del canal: una paleta de pintor.
  "/negocios": <><path d="M3 21h18M5 21V9l7-5 7 5v12" /><path d="M10 21v-6h4v6" /></>,
  // Media: una foto.
  "/media": <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></>,
  // Programas: cuatro ventanas.
  "/programas": <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  // Cómo les fue: barras que suben.
  "/shady": <><path d="M4 5h16v11H9l-5 4z" /><path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01" /></>,
  "/resultados": <><path d="M4 20h16" /><rect x="5" y="12" width="3" height="6" rx="1" /><rect x="10.5" y="8" width="3" height="10" rx="1" /><rect x="16" y="4" width="3" height="14" rx="1" /></>,
  // Qué funciona: una barra que sobresale, con un destello.
  "/que-funciona": <><path d="M4 20h16M6 20v-4M11 20v-6M16 20V10" /><path d="M16 3v4M14 5h4" /></>,
  // Diagnóstico: una lupa con pulso.
  "/diagnostico": <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M8 11h1.5l1.5-2.5 1.5 4 1-1.5H15" /></>,
  // Cuentas: compartir en redes.
  "/cuentas": <><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6" /></>,
  // Sistema: controles deslizantes.
  "/configuracion": <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.2 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  "/sistema": <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>,
  carpeta: <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  clip: <path d="m20 11.5-8.2 8.2a5 5 0 0 1-7-7l8.4-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7" />,
  papelera: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  lupa: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  cara: <><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5c1.8 2.2 5.2 2.2 7 0M9 9.5h.01M15 9.5h.01" /></>,
  bien: <path d="M7 10v11H3V10h4Zm0 0 4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.6 21H7" />,
  mal: <path d="M17 14V3h4v11h-4Zm0 0-4 8a3 3 0 0 1-3-3v-4H4a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 5.4 3H17" />,
  pantalla: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 14V8M9.5 10 12 7.5l2.5 2.5" /></>,
  onda: <path d="M2 9c2.5-3 5-3 7 0s4.5 3 6.5 0 4.5-3 6.5 0M2 16c2.5-3 5-3 7 0s4.5 3 6.5 0 4.5-3 6.5 0" />,
};

/** Las rutas que tienen icono (la prueba comprueba que no falte ninguna sección). */
export const RUTAS_CON_ICONO: ReadonlySet<string> = new Set(Object.keys(TRAZOS));

export function Icono({ ruta, className = "h-5 w-5" }: { ruta: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} shrink-0 fill-none stroke-current`} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {TRAZOS[ruta] ?? <circle cx="12" cy="12" r="3" />}
    </svg>
  );
}

/** Abrir o cerrar el panel: un panel con una flecha que apunta hacia donde se moverá. */
export function IconoPanel({ abierto }: { abierto: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />
      <path d={abierto ? "m15 10-2 2 2 2" : "m13 10 2 2-2 2"} />
    </svg>
  );
}

export function IconoMenu({ abierto }: { abierto: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 shrink-0 fill-none stroke-current" strokeWidth={2} strokeLinecap="round">
      <path d={abierto ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} />
    </svg>
  );
}
