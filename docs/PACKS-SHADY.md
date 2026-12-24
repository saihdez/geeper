# Packs de skills de ShadyAI

Abre **Packs de skills** en la barra lateral o escribe `/packs`. Busca por comando, descripción
u origen. Puedes elegir un pack o mezclar skills de varios en **Selección**.

- **Instaladas** incluye las skills de Claude Code y Codex que encuentra Plugins y las guías
  instaladas en ShadyAI. Si varios orígenes tienen la misma skill, aparece una sola vez.
- **Destacar** coloca las skills al principio del menú `/`. Para usarlas escribe, por ejemplo,
  `/founder-marketing Ayúdame a elegir canales para mi lanzamiento`.
- **Instalar y destacar** activa las instrucciones incluidas en Geeper. Cada invocación usa
  hasta 16 000 caracteres. Los scripts y archivos auxiliares del autor se instalan por separado.
- **Quitar** desactiva la guía en ShadyAI. **Dejar de destacar** conserva la instalación local.
  La selección se guarda en el perfil de Geeper en `shady/packs-pc.json`.
- **Conectores** muestra los nombres de referencia y los configurados en el perfil de Claude
  Code o Codex. Consulta el estado en Plugins. Configura cada servidor en el equipo que lo usará.
  Los packs no copian direcciones, comandos ni credenciales.
- **Actualizar** vuelve a leer las instalaciones del equipo del servicio.

El catálogo de referencia se tomó del inventario de Plugins del 18 de diciembre de 2026.
De 177 skills, 124 incluyen instrucciones de SKILL.md con licencia MIT y 53 requieren
instalación externa. Las fuentes y licencias se conservan en `src/servicios/shady/packs-guias.json`.
Las nuevas skills locales aparecen en ese equipo. Para incorporar otra guía al catálogo
distribuido, verifica primero el origen, la licencia y que el contenido sea público.
Las de Emil Kowalski se actualizan, y las nuevas entran, con `pnpm guias:emil`.

Las guías automáticas de marketing de las demás secciones son independientes de esta selección.
