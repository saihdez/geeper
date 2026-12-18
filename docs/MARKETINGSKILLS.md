# Marketing Skills en Geeper

Geeper adapta 20 guías de [Corey Haines](https://github.com/coreyhaines31/marketingskills) en español.
Las reglas son locales y se incluyen en los pedidos que ya hacía la aplicación. No hay que instalar
plugins ni escribir comandos. No se descargan instrucciones al abrir Geeper ni se añaden llamadas al modelo.
Se mantiene el motor elegido para cada tarea y la voz de marca sigue procesándose en la PC.

## Dónde se aplican

| Sección | Qué cambia |
| --- | --- |
| Mis negocios | Al extraer la voz, distingue giros recurrentes de palabras propias de un producto. |
| Campaña del mes | En planes de catálogo o pilares, cada red rota los temas de forma independiente. Se mantienen las plantillas revisadas de Dimerso. |
| Anuncios | El objetivo selecciona el cierre. Por ejemplo, interacción pide una pregunta y ventas aborda una objeción antes de invitar a comprar. |
| Antes de lanzar | La junta identifica supuestos y el panel explora alternativas y objeciones. El veredicto sigue basado en cifras. |
| Competencia y temas | Separa observaciones de hipótesis y diversifica temas según las preguntas del público. |
| Videos | Guion automático y por modelo, ganchos, títulos y segunda mirada. Se conserva el guion manual. Si la guía no cabe en los 2000 caracteres de MPT, se conserva la plantilla sola. |
| Publicar | YouTube prioriza búsqueda, Instagram detalles útiles y TikTok una apertura conversacional. |
| Avisa a tus clientes | Cada mensaje aporta un motivo distinto y pide una sola acción. La persona conserva el control del envío. |
| Webs | Redacción, conversión y SEO según el pedido de edición. Los cambios siguen sujetos a la lista permitida del diseñador. |
| Asistente y ShadyAI | Hasta dos guías por pedido, incluidas planificación, precios, medición y pruebas A/B. También se aplican a tareas de repositorio de ShadyAI. |

En texto libre se buscan expresiones en español y términos habituales de marketing en el pedido actual.
Por ejemplo, «Diseña una prueba A/B para mi landing» combina experimentación y conversión.
Un comando que empieza por barra o un pedido con «sin marketing» omite la selección automática.
Las reglas pueden pasar por alto frases ambiguas. El historial no activa guías por su cuenta.

La selección no inicia campañas, envíos, compras ni publicaciones. Se mantienen las aprobaciones de
Geeper. No se incorporaron herramientas externas, credenciales ni rutinas de prospección.

## Mantenimiento

Las adaptaciones están en `src/lib/marketing/guias.ts` y en los generadores de cada sección.
Al actualizar, compara las versiones de origen, revisa el efecto en cada formato de salida y ejecuta
`pnpm exec vitest run tests/marketing-guias.test.ts tests/marketing-negocios.test.ts`.
La licencia MIT está en [NOTICE](../NOTICE). Los enlaces apuntan a las guías actuales.

- [ad-creative 2.13.7](https://github.com/coreyhaines31/marketingskills/blob/main/skills/ad-creative/SKILL.md)
- [ads 2.8.3](https://github.com/coreyhaines31/marketingskills/blob/main/skills/ads/SKILL.md)
- [content-strategy 2.1.9](https://github.com/coreyhaines31/marketingskills/blob/main/skills/content-strategy/SKILL.md)
- [copywriting 2.4.1](https://github.com/coreyhaines31/marketingskills/blob/main/skills/copywriting/SKILL.md)
- [copy-editing 2.2.5](https://github.com/coreyhaines31/marketingskills/blob/main/skills/copy-editing/SKILL.md)
- [cro 2.2.1](https://github.com/coreyhaines31/marketingskills/blob/main/skills/cro/SKILL.md)
- [social 2.7.1](https://github.com/coreyhaines31/marketingskills/blob/main/skills/social/SKILL.md)
- [video 2.4.9](https://github.com/coreyhaines31/marketingskills/blob/main/skills/video/SKILL.md)
- [emails 2.2.4](https://github.com/coreyhaines31/marketingskills/blob/main/skills/emails/SKILL.md)
- [launch 2.3.0](https://github.com/coreyhaines31/marketingskills/blob/main/skills/launch/SKILL.md)
- [marketing-council 1.0.3](https://github.com/coreyhaines31/marketingskills/blob/main/skills/marketing-council/SKILL.md)
- [reverse-engineer-marketing 1.2.2](https://github.com/coreyhaines31/marketingskills/blob/main/skills/reverse-engineer-marketing/SKILL.md)
- [product-marketing 2.4.0](https://github.com/coreyhaines31/marketingskills/blob/main/skills/product-marketing/SKILL.md)
- [seo-audit 2.3.1](https://github.com/coreyhaines31/marketingskills/blob/main/skills/seo-audit/SKILL.md)
- [ab-testing 2.0.9](https://github.com/coreyhaines31/marketingskills/blob/main/skills/ab-testing/SKILL.md)
- [offers 1.0.6](https://github.com/coreyhaines31/marketingskills/blob/main/skills/offers/SKILL.md)
- [pricing 2.1.8](https://github.com/coreyhaines31/marketingskills/blob/main/skills/pricing/SKILL.md)
- [analytics 2.3.2](https://github.com/coreyhaines31/marketingskills/blob/main/skills/analytics/SKILL.md)
- [customer-research 2.0.9](https://github.com/coreyhaines31/marketingskills/blob/main/skills/customer-research/SKILL.md)
- [marketing-plan 1.2.8](https://github.com/coreyhaines31/marketingskills/blob/main/skills/marketing-plan/SKILL.md)
