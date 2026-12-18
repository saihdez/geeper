# Packs de ShadyAI

En la barra lateral de ShadyAI, abre **Packs de skills** o escribe `/packs`. La instalación es local a
Geeper y se guarda en el perfil del servicio de ShadyAI. No modifica la configuración global de los agentes.
Se necesita el servicio encendido para consultar y cambiar la selección.

1. Elige un pack y pulsa **Elegir pack completo**, o marca solo los elementos que te interesan.
2. Puedes cambiar de pack y seguir eligiendo. **Selección** reúne lo que vas a instalar.
3. Pulsa **Instalar selección** o **Instalar pack**. En **Instalados** puedes quitar cada elemento.
4. En una conversación o tarea nueva, escribe `/` para ver los comandos disponibles. Por ejemplo,
   `/g-video Prepara un guion de 20 segundos para presentar la panadería`.

Las 53 guías adaptadas de [Marketing Skills](MARKETINGSKILLS.md) también se aplican automáticamente
en sus secciones. Los packs permiten invocarlas bajo demanda. Desarrollo añade revisión de código,
diagnóstico, planes de pruebas y accesibilidad.

## Conectores de documentación

En **Cambiar un repo**, con Claude o ChatGPT, inicia el pedido con el comando instalado.
El servicio configura el conector para ese turno. Instalarlo no realiza una consulta ni verifica
la disponibilidad del proveedor. El proveedor recibe las búsquedas. Usa términos públicos y omite
datos privados. Estos conectores no gestionan cuentas ni despliegues.

| Comando | Documentación del proveedor |
| --- | --- |
| `/g-docs-openai` | [OpenAI](https://developers.openai.com/learn/docs-mcp) |
| `/g-docs-cloudflare` | [Cloudflare](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/) |
| `/g-docs-microsoft` | [Microsoft Learn](https://learn.microsoft.com/en-us/training/support/mcp-developer-reference) |
