/** Métodos especializados de Marketing Skills. Las expresiones se aplican al pedido normalizado. */
export const especialidades = {
  "ai-seo": {
    patron: /\b(?:ai seo|seo para (?:ia|inteligencia artificial|chatgpt)|(?:aparecer|salir|posicionar\w*) en (?:chatgpt|perplexity|gemini)|buscadores de ia)\b/,
    guia: "Abre cada sección con una respuesta autónoma a la pregunta real del cliente. Identifica la fuente y fecha de cada dato cuando existan. No prometas menciones en asistentes.",
    web: true,
  },
  "aso": {
    patron: /\b(?:(?:ficha|posicionamiento|descargas|visibilidad) (?:en |de )?(?:la )?(?:app store|google play|play store)|optimizacion aso|aso para)\b/,
    guia: "Ajusta la ficha a la tienda y al idioma. Relaciona la búsqueda con el beneficio del primer pantallazo y las capturas reales. Mide visitas a ficha e instalaciones por separado.",
  },
  "attribution": {
    patron: /\b(?:atribucion (?:de (?:ventas|conversiones|clientes|campanas)|multicanal|publicitaria)|de donde (?:vienen|llegan) (?:las |mis )?(?:ventas|reservas|clientes)|que (?:canal|campana|anuncio) (?:vende|genera|convierte))\b/,
    guia: "Separa origen, último contacto y venta confirmada. Aclara la ventana de medición, evita contar dos veces una compra y deja sin atribuir los casos ambiguos.",
  },
  "churn-prevention": {
    patron: /\b(?:churn|retencion de (?:clientes|usuarios|suscriptores)|(?:evitar|reducir) (?:las )?(?:bajas|cancelaciones)|recuperar clientes)\b/,
    guia: "Distingue impagos de bajas voluntarias. Ofrece ayuda, pausa o cambio de plan según el motivo. Mantén la cancelación accesible y mide permanencia posterior.",
  },
  "co-marketing": {
    patron: /\b(?:co[ -]?marketing|campana conjunta|alianza (?:comercial|de marketing)|colaborar con (?:otra |otras )?marcas?)\b/,
    guia: "Busca públicos complementarios. Detalla qué aporta y distribuye cada socio, cómo se identifica el origen y qué resultado beneficia a ambos. No presupongas acceso a listas.",
  },
  "cold-email": {
    patron: /\b(?:cold email|(?:correo|email|mensaje)s? en frio|correo de prospeccion)\b/,
    guia: "Prepara únicamente un borrador. Parte de una señal verificable, conecta un problema con una propuesta concreta y termina con una pregunta breve. No inventes familiaridad ni busques contactos.",
  },
  "community-marketing": {
    patron: /\b(?:community marketing|comunidad de (?:marca|clientes|usuarios)|(?:crear|hacer crecer|activar|gestionar) (?:una |mi |la )?comunidad)\b/,
    guia: "Define a quién reúne la comunidad y qué pueden resolver entre miembros. Propón un ritual útil y mide participación recurrente antes de promocionar.",
  },
  "competitor-profiling": {
    patron: /\b(?:perfil(?:es)? de (?:un |mis |la )?(?:competidor\w*|competencia)|analisis competitivo|analiza\w* (?:a )?(?:mis |un )?competidor(?:es)?)\b/,
    guia: "Organiza por competidor el segmento, la promesa, la oferta y el canal observados. Vincula cada conclusión con su fuente y separa lo desconocido de las inferencias.",
  },
  "competitors": {
    patron: /\b(?:comparativa de (?:productos|servicios|marcas)|comparar? (?:mi |nuestro )?(?:producto|marca|servicio) con|pagina de alternativas|diferenciar\w* de (?:la |mi )?competencia)\b/,
    guia: "Compara alternativas con los mismos criterios de uso, coste y limitaciones. Indica a quién conviene cada opción y evita superioridad sin evidencia.",
    web: true,
  },
  "conversion-tracking": {
    patron: /\b(?:medir conversiones|(?:seguimiento|medicion|rastreo|tracking) de conversiones|pixel de (?:meta|facebook)|evento de compra)\b/,
    guia: "Define el evento confirmado y su identificador único. Diferencia clic, intento y éxito, deduplica reintentos y prueba también el abandono. No incluyas datos personales en las etiquetas.",
  },
  "directory-submissions": {
    patron: /\b(?:directorios de (?:empresas|negocios|productos)|(?:alta|registro|publicar) en directorios)\b/,
    guia: "Prioriza directorios que usa el público. Verifica categoría, coste y requisitos. Prepara una ficha coherente con la web y mide visitas referidas. No envíes formularios.",
  },
  "events": {
    patron: /\b(?:(?:promocionar|organizar|difundir|promocion de|invitacion a) (?:un |el |mi )?(?:evento|webinar|feria|conferencia)|marketing de eventos|pagina de evento)\b/,
    guia: "Aclara audiencia, motivo para asistir, fecha, lugar y reserva con datos disponibles. Distingue registro de asistencia y prevé seguimiento solo si se pide.",
    web: true,
  },
  "free-tools": {
    patron: /\b(?:(?:herramienta|plantilla) gratuita (?:para captar|como gancho)|calculadora gratuita|herramienta gratis para (?:atraer|captar))\b/,
    guia: "Resuelve una tarea útil con pocos datos y entrega un resultado inmediato. Relaciona el paso siguiente con el producto y mide uso completo y consultas.",
    web: true,
  },
  "image": {
    patron: /\b(?:(?:imagen|creatividad|foto|pieza|grafica|banner) (?:publicitari[oa]|promocional|de producto|para (?:un |mi |el )?anuncio)|banner de ventas)\b/,
    guia: "Define el sujeto, su uso, encuadre, luz y proporción del canal. Respeta referencias de marca y deja espacio para añadir el texto en edición si hace falta.",
  },
  "influencer-marketing": {
    patron: /\b(?:(?:con|de|buscar|contratar|encontrar|seleccionar) influencers?|marketing de influencia|colaboracion con creadores|embajadores de marca)\b/,
    guia: "Valora coincidencia de público y calidad de participación. Define entregables, derechos de uso, identificación del patrocinio y medición por creador. No presupongas acuerdos.",
  },
  "lead-magnets": {
    patron: /\b(?:lead magnets?|(?:guia|recurso|descargable|ebook) (?:gratis |gratuito |descargable )?para captar|captar leads)\b/,
    guia: "Ofrece una solución pequeña para una necesidad concreta. Explica qué recibe la persona, pide solo los datos imprescindibles y separa la entrega del permiso comercial.",
    web: true,
  },
  "link-building": {
    patron: /\b(?:link building|backlinks?|enlaces entrantes|conseguir enlaces externos)\b/,
    guia: "Comprueba si faltan referencias externas antes de proponer acciones. Identifica un recurso original que merezca citarse y sitios pertinentes. Evita compras y envíos masivos.",
  },
  "marketing-ideas": {
    patron: /\b(?:ideas (?:de marketing|para (?:vender|promocionar|atraer clientes))|como promocionar|tacticas de marketing)\b/,
    guia: "Ordena las ideas por encaje con el público, coste y rapidez de aprendizaje. Para cada una concreta canal, primera prueba y criterio para repetirla.",
  },
  "marketing-loops": {
    patron: /\b(?:marketing loops?|growth loops?|(?:ciclo|bucle)s? de crecimiento|crecimiento viral)\b/,
    guia: "Traza qué acción del cliente produce algo que atrae al siguiente. Identifica el paso que frena el ciclo, el tiempo de vuelta y cómo medirlo antes de automatizar.",
  },
  "marketing-psychology": {
    patron: /\b(?:psicologia (?:del consumidor|de ventas|del comprador|de marketing)|persuasion|neuromarketing)\b/,
    guia: "Reduce la incertidumbre con una demostración o prueba disponible y un paso claro. Evita presionar con miedo, escasez ficticia o culpa.",
  },
  "onboarding": {
    patron: /\b(?:onboarding(?! (?:de|para) (?:empleados|desarrolladores|personal))|activacion de usuarios|bienvenida (?:a |de )?(?:nuevos )?usuarios|primer uso de (?:la |mi )?app)\b/,
    guia: "Lleva al usuario a su primer resultado útil con un paso guiado. Aplaza la configuración opcional y mide tiempo hasta ese resultado y abandonos.",
    web: true,
  },
  "paywalls": {
    patron: /\b(?:paywalls?|muro de pago|pasar (?:del plan )?gratis a pago|conversion a planes? de pago)\b/,
    guia: "Presenta la mejora al llegar a un límite real. Explica qué se desbloquea, el precio y la frecuencia si constan, y deja clara la opción de continuar o salir.",
    web: true,
  },
  "popups": {
    patron: /\b(?:pop[ -]?ups? (?:de|para)|(?:ventana emergente|modal) (?:de|para) (?:captacion|suscripcion|ventas|oferta|registro))\b/,
    guia: "Una oferta por aviso. Muéstralo tras una señal de interés, limita la repetición y facilita cerrarlo también en móvil. Evita interrumpir una compra.",
    web: true,
  },
  "programmatic-seo": {
    patron: /\b(?:seo programatico|programmatic seo|paginas (?:por|para cada) (?:ciudad|localidad|categoria))\b/,
    guia: "Solo propone páginas para búsquedas diferentes con datos propios útiles en cada caso. Evita duplicar textos cambiando el nombre de la ciudad. Valida una muestra antes de escalar.",
    web: true,
  },
  "prospecting": {
    patron: /\b(?:prospeccion (?:comercial|de clientes|de ventas)|perfil de cliente ideal|calificar prospectos)\b/,
    guia: "Define el perfil objetivo, señales de necesidad, criterios de exclusión y prioridades. Usa solo datos aportados y autorizados. No recopiles contactos ni inicies comunicaciones.",
  },
  "public-relations": {
    patron: /\b(?:relaciones publicas|(?:nota|comunicado) de prensa|cobertura de medios)\b/,
    guia: "Abre con la novedad verificable y por qué importa al público del medio. Separa hechos de declaraciones, omite citas sin fuente y entrega un borrador para revisión.",
  },
  "referrals": {
    patron: /\b(?:programa de (?:referidos|recomendaciones|afiliados)|marketing de referidos|invita a un amigo)\b/,
    guia: "Elige un momento de satisfacción para invitar. Explica el beneficio de ambas partes solo si está confirmado y mide invitaciones, altas y activaciones únicas.",
    web: true,
  },
  "revops": {
    patron: /\b(?:revops|operaciones de ventas|proceso de ventas|embudo de ventas|gestion de leads)\b/,
    guia: "Define las etapas desde la consulta hasta el cierre, con un criterio observable de paso, una persona responsable y un plazo. Localiza pérdidas con tasas por etapa.",
  },
  "sales-enablement": {
    patron: /\b(?:(?:presentacion|argumentario|material|guion) (?:comercial|de ventas)|pitch de ventas|ficha comercial)\b/,
    guia: "Abre con el problema del comprador. Vincula el resultado con una prueba, responde a la objeción principal y termina con un paso que el comprador pueda aceptar.",
  },
  "schema": {
    patron: /\b(?:datos estructurados|json[ -]?ld|schema\.org|marcado schema)\b/,
    guia: "Elige el tipo según el contenido visible. Usa solo datos comprobables, evita entidades duplicadas y revisa el JSON-LD generado sin inventar reseñas ni calificaciones.",
  },
  "signup": {
    patron: /\b(?:(?:formulario|pagina|flujo|tasa) de (?:registro|alta|suscripcion)|aumentar registros|signup)\b/,
    guia: "Explica el beneficio del registro y qué ocurre después. Elimina campos prescindibles, muestra los requisitos antes de enviar y conserva lo escrito si hay errores.",
    web: true,
  },
  "site-architecture": {
    patron: /\b(?:arquitectura (?:web|del sitio|de la web)|mapa del sitio|estructura de (?:mi |la |una )?(?:web|pagina)|navegacion (?:web|del sitio)|enlazado interno)\b/,
    guia: "Agrupa por tareas del visitante. Usa encabezados descriptivos y rutas cortas a las acciones principales. Enlaza solo destinos existentes y evita secciones aisladas.",
    web: true,
  },
  "sms": {
    patron: /\b(?:(?:mensaje|campana|marketing|texto)s? (?:por |de |para |en )?(?:sms|whatsapp)|sms promocional)\b/,
    guia: "Prepara un mensaje breve. Identifica al remitente con datos disponibles, anticipa el beneficio y pide una sola acción. No asumas consentimiento ni inicies envíos.",
  },
  // Las tres que siguen salen de Jakeschincariol/linkedin-agent-skill (MIT).
  "linkedin": {
    patron: /\b(?:linked ?in)\b/,
    guia: "En LinkedIn la primera línea va sola y se entiende antes de «ver más». Una idea, párrafos de 1 a 3 líneas, hasta 3 hashtags y el enlace en el primer comentario. En un perfil, el titular dice qué haces, para quién y una prueba; el «Acerca de» abre con el problema del cliente. Un mensaje privado da un motivo concreto y pide una sola cosa pequeña. Entrega el texto listo para copiar: no ofrezcas publicarlo ni automatizar la cuenta.",
  },
  "comentarios": {
    patron: /\b(?:(?:responde\w*|contesta\w*|respuestas?) (?:a )?(?:los |las |mis |estos |este |un |el )?comentarios?)\b/,
    guia: "Ordena los comentarios: primero quien podría comprar, luego quien aporta o discrepa, después los saludos. Contesta la duda ahí mismo y con un largo parecido al suyo. Ante una crítica, reconoce primero lo que es cierto. No respondas a la publicidad ajena. Entrega cada respuesta lista para copiar.",
  },
  "reutilizar": {
    patron: /\b(?:(?:reutiliza\w*|recicla\w*|aprovecha\w*) (?:el |la |este |esta |un |una |mi )?(?:video|articulo|contenido|entrevista|podcast|newsletter|transcripcion)|(?:saca\w*|convierte\w*) .{0,40}\ben (?:varios |varias )?(?:posts?|publicaciones))\b/,
    guia: "No resumas: saca las afirmaciones discutibles, cifras, historias, explicaciones y errores que se sostienen solos. Cada uno es una publicación que se entiende sin ver el original, con un comienzo distinto. Si el material da para menos de cuatro, dilo. Propón la lista primero y redacta una a la vez.",
  },
} satisfies Record<string, { patron: RegExp; guia: string; web?: boolean }>;


/** Para el generador de imágenes, descripciones visuales en lugar de instrucciones de redacción. */
export function composicionPublicitaria(prompt: string, limite: number): string {
  const t = prompt.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (!especialidades.image.patron.test(t) || /\b(sin (?:marketing|publicidad|cambios)|exactamente|literal|no (?:cambies|modifiques|agregues)|encuadre|composicion|iluminacion)\b/.test(t)) return prompt;
  const detalle = " Sujeto principal claramente distinguible del fondo, composición legible en pantalla pequeña, iluminación coherente.";
  return prompt.length + detalle.length <= limite ? prompt + detalle : prompt;
}
