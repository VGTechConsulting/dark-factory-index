/* Brand icons for models, companies, providers, frameworks and clouds.
   Values are "<set>:<name>": `lobe` = @lobehub/icons-static-svg, `si` = simple-icons, `brand` = a mark taken from the
   project's own repository and committed by hand (source noted in tools/fetch_icons.py), `glyph` = a generic drawing
   built into app.js. Files live in assets/icons/<set>-<name>.svg; run tools/fetch_icons.py after adding a name.
   Lobe names ending in "-color" are full-colour logos; every other icon is a single-colour mark drawn in the
   text colour. Avoid colour logos whose main shape is near-black (it vanishes in dark mode): use the plain mark. Anything without an entry falls back to a monogram tile. Logos are trademarks of their owners and
   are used only to identify them. */
window.ADB_ICONS = {
  // colour logos that also use the text colour: fetched as a light and a dark copy (<name>.svg, <name>.dark.svg)
  themed: ['lobe:aws-color', 'lobe:kimi-color'],
  // marks used by the site's own links, not by the data
  site: { github: 'si:github' },
  // company (catalog owner or model vendor) -> icon
  vendors: {
    openai: 'lobe:openai', anthropic: 'lobe:anthropic', google: 'lobe:google-color', meta: 'lobe:meta-color',
    alibaba: 'lobe:alibaba-color', amazon: 'lobe:aws-color', microsoft: 'lobe:microsoft-color', mistral: 'lobe:mistral-color',
    xai: 'lobe:xai', deepseek: 'lobe:deepseek-color', cohere: 'lobe:cohere-color', zhipu: 'lobe:zhipu-color',
    moonshot: 'lobe:moonshot', minimax: 'lobe:minimax-color', cloudflare: 'lobe:cloudflare-color',
    digitalocean: 'lobe:digitalocean', together: 'lobe:together-color', fireworks: 'lobe:fireworks-color', groq: 'lobe:groq',
    huggingface: 'lobe:huggingface-color', ollama: 'lobe:ollama', openrouter: 'lobe:openrouter-color',
    deepinfra: 'lobe:deepinfra', 'aleph-alpha': 'lobe:alephalpha', ibm: 'lobe:ibm', tencent: 'lobe:tencent-color',
    huawei: 'lobe:huawei-color', vercel: 'lobe:vercel', railway: 'lobe:railway', hetzner: 'si:hetzner', netlify: 'si:netlify',
    render: 'si:render', supabase: 'si:supabase', fly: 'si:flydotio', akamai: 'si:akamai', ionos: 'si:ionos', sap: 'si:sap',
    ovhcloud: 'si:ovh', scaleway: 'si:scaleway', broadcom: 'si:broadcom', 'deutsche-telekom': 'si:deutschetelekom',
    jetbrains: 'si:jetbrains', zapier: 'lobe:zapier-color', liquid: 'lobe:liquid', sensetime: 'lobe:sensenova-color',
  },
  // catalog item id -> icon, where the item has its own mark (otherwise its owner's is used)
  items: {
    'provider-amazon': 'lobe:bedrock-color', 'provider-microsoft': 'lobe:azure-color', 'provider-alibaba': 'lobe:alibabacloud-color',
    'provider-t-systems': 'si:deutschetelekom',

    'framework-langgraph': 'brand:langgraph', 'framework-langchain': 'lobe:langchain-color', 'framework-crewai': 'lobe:crewai-color',
    'framework-dify': 'lobe:dify-color', 'framework-n8n': 'lobe:n8n-color', 'framework-llamaindex': 'lobe:llamaindex-color',
    'framework-mastra': 'lobe:mastra', 'framework-pydantic-ai': 'lobe:pydanticai-color', 'framework-metagpt': 'lobe:metagpt',
    'framework-langflow': 'si:langflow', 'framework-haystack': 'si:haystack', 'framework-claude-agent-sdk': 'lobe:claude-color',
    'framework-google-adk': 'lobe:google-color', 'framework-vertex-ai-agent-engine': 'lobe:vertexai-color',
    'framework-amazon-bedrock-agentcore': 'lobe:bedrock-color', 'framework-amazon-bedrock-agents': 'lobe:bedrock-color',
    'framework-copilot-studio': 'lobe:copilot-color', 'framework-spring-ai': 'si:spring', 'framework-smolagents': 'lobe:huggingface-color',
    'framework-cloudflare-agents-sdk': 'lobe:cloudflare-color', 'framework-vercel-ai-sdk': 'lobe:vercel', 'framework-vercel-eve': 'lobe:vercel',
    'framework-make': 'lobe:make-color',
    'framework-no-framework': 'glyph:code',

    'infra-gcp': 'lobe:googlecloud-color', 'infra-cloud-run': 'lobe:googlecloud-color', 'infra-firebase': 'si:firebase',
    'infra-azure': 'lobe:azure-color', 'infra-azure-functions': 'lobe:azure-color', 'infra-alibaba-cloud': 'lobe:alibabacloud-color',
    'infra-huawei-cloud': 'lobe:huaweicloud-color', 'infra-tencent-cloud': 'lobe:tencentcloud-color', 'infra-kubernetes': 'si:kubernetes',
    'infra-docker-compose': 'si:docker', 'infra-cloudflare-workers': 'si:cloudflareworkers', 'infra-local': 'glyph:laptop',
    'infra-on-prem': 'glyph:server',
  },
  // model name pattern -> product mark (checked in order, before falling back to the owner's icon)
  models: [
    [/^claude\b/i, 'lobe:claude-color'], [/^(gemini|medgemma)\b/i, 'lobe:gemini-color'], [/^gemma\b/i, 'lobe:gemma-color'],
    [/^(gpt|o\d|openai)\b/i, 'lobe:openai'], [/^grok\b/i, 'lobe:grok'], [/^qwen/i, 'lobe:qwen-color'], [/^kimi\b/i, 'lobe:kimi-color'],
    [/^(glm|chatglm)\b/i, 'lobe:zhipu-color'], [/^deepseek\b/i, 'lobe:deepseek-color'], [/^(mistral|ministral)\b/i, 'lobe:mistral-color'],
    [/^(llama|muse)\b/i, 'lobe:meta-color'], [/^(amazon nova|nova|amazon titan)\b/i, 'lobe:nova-color'],
    [/^(command|north)\b/i, 'lobe:cohere-color'], [/^minimax\b/i, 'lobe:minimax-color'], [/^(phi|mai)\b/i, 'lobe:microsoft-color'],
    [/^(pharia|aleph alpha)\b/i, 'lobe:alephalpha'],
  ],
};
