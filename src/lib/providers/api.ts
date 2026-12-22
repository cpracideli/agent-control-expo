// Endpoints usados pela tela Providers (espelham `bridge.*` e `coolify.*` de agent-control-panel/src/api.js).
import { del, get, patch, post, put } from '@/lib/api';
import { enc } from '@/lib/ops/util';

export const provApi = {
  providers: () => get<any>('/bridge/providers'),
  getSettings: () => get<any>('/bridge/settings'),
  settings: (b: any) => put<any>('/bridge/settings', b),
  usage: () => get<any>('/bridge/usage'),
  chats: () => get<any[]>('/bridge/chats'),
  patchChat: (id: string, b: any) => patch<any>('/bridge/chats/' + enc(id), b),
  bots: () => get<any[]>('/bridge/bots'),
  shortcutConfig: () => get<any>('/bridge/shortcuts/config'),
  rotateShortcutToken: () => post<any>('/bridge/shortcuts/token'),
  revokeShortcutToken: () => del('/bridge/shortcuts/token'),
  // Coolify (credenciais do agente)
  envs: () => get<any[]>('/coolify/envs'),
  addEnv: (key: string, value: string) => post('/coolify/envs', { key, value }),
  setEnv: (key: string, value: string) => patch('/coolify/envs', { key, value }),
  restart: () => post('/coolify/restart'),
};

export const REVIEW_OPTS: [string, string][] = [['auto', 'Automática'], ['always', 'Sempre'], ['off', 'Desligada']];
export const pressureKind = (v: number, max: number): 'ok' | 'warn' | 'err' => (v >= max ? 'err' : v >= max * 0.7 ? 'warn' : 'ok');

export const CRED_KEYS = [
  { key: 'CLAUDE_CODE_OAUTH_TOKEN', id: 'oauth', title: 'Token da assinatura Claude', hint: 'Gerado com "claude setup-token" (sk-ant-oat01-…)' },
  { key: 'ANTHROPIC_API_KEY', id: 'apikey', title: 'Anthropic API key', hint: 'Alternativa ao token. Deixe vazio para usar a assinatura.' },
  { key: 'CLAUDE_PERMISSION_MODE', id: 'perm', title: 'Modo de permissão', hint: 'bypassPermissions (padrão) libera tudo' },
  { key: 'CLAUDE_TIMEOUT_SECONDS', id: 'timeout', title: 'Tempo limite por tarefa (s)', hint: 'Padrão 1800' },
];
export const isSecret = (k: string) => /TOKEN|KEY/.test(k);

export const AUTH_KIND: Record<string, string> = {
  oauth: 'Assinatura (CLAUDE_CODE_OAUTH_TOKEN)',
  apikey: 'API key (ANTHROPIC_API_KEY)',
  none: 'sem credencial',
};

export const BYOM_PRESETS = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4.1-mini', models: 'gpt-4.1-mini, gpt-4.1, o4-mini' },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'openai/gpt-4.1-mini', models: 'openai/gpt-4.1-mini, google/gemini-2.5-flash, deepseek/deepseek-chat' },
  { label: 'Ollama local', baseUrl: 'http://host.docker.internal:11434/v1', defaultModel: 'llama3.3', models: 'llama3.3, qwen2.5:14b' },
];

export const SHORTCUT_EXAMPLES = `// Capturar tarefa via Siri:
{"action":"ticket","title":"Ligar pro dentista","priority":"high"}

// Salvar link do Share Sheet no Obsidian:
{"action":"note","title":"Artigo","url":"https://..."}

// Resumir link ou perguntar à Siri (retorna campo "spoken"):
{"action":"summarize","url":"https://...","wait":true}

// Arquivar Nota Fiscal (Arquivista -> Google Drive):
{"action":"receipt","text":"NF Mercado","file":{"name":"nf.jpg","type":"image/jpeg","data":"<base64>"}}`;
