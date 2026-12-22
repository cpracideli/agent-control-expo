// Endpoints e helpers da tela MCP (espelham bridge.mcp* / connectors* de api.js).
import { del, get, post } from '@/lib/api';

const enc = encodeURIComponent;

export const mcpApi = {
  mcp: () => get<any>('/bridge/mcp'),
  status: (provider?: string) => get<any>('/bridge/mcp/status' + (provider ? '?provider=' + provider : '')),
  add: (b: any) => post<any>('/bridge/mcp', b),
  remove: (provider: string, name: string, scope?: string) => del(`/bridge/mcp/${provider}/${enc(name)}${scope ? '?scope=' + scope : ''}`),
  connectors: () => get<any>('/bridge/connectors'),
  composioSetup: (b: any) => post<any>('/bridge/connectors/composio/setup', b),
  composioApps: (q = '') => get<any>('/bridge/connectors/composio/apps' + (q ? '?q=' + enc(q) : '')),
  composioConnect: (b: any) => post<any>('/bridge/connectors/composio/connect', b),
};

export const PRESETS: { name: string; label: string; transport: string; command?: string; args?: string; url?: string; headers?: string }[] = [
  { name: 'playwright', label: 'Playwright (navegador)', transport: 'stdio', command: 'npx', args: '@playwright/mcp@latest --browser chromium --headless --no-sandbox' },
  { name: 'context7', label: 'Context7 (docs de libs)', transport: 'http', url: 'https://mcp.context7.com/mcp' },
  { name: 'fetch', label: 'Fetch (páginas web)', transport: 'stdio', command: 'uvx', args: 'mcp-server-fetch' },
  { name: 'filesystem', label: 'Filesystem (workspace)', transport: 'stdio', command: 'npx', args: '-y @modelcontextprotocol/server-filesystem /home/node/workspace' },
  { name: 'github', label: 'GitHub (remoto)', transport: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: 'Authorization=Bearer YOUR_TOKEN' },
];

// "a b 'c d'" -> ["a", "b", "c d"]
export const splitArgs = (s: string): string[] => (String(s).match(/"[^"]*"|'[^']*'|\S+/g) || []).map((x) => x.replace(/^["']|["']$/g, ''));
export const parseKV = (s: string): Record<string, string> => Object.fromEntries(String(s).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const i = l.indexOf('=');
  return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
}));

export const describeCfg = (cfg: any): string => {
  if (!cfg) return '';
  if (Array.isArray(cfg.command)) return cfg.command.join(' ');
  if (cfg.command) return [cfg.command, ...(cfg.args || [])].join(' ');
  return cfg.serverUrl || cfg.url || '';
};
export const transportOf = (cfg: any): string => {
  if (!cfg) return 'stdio';
  if (cfg.type === 'local') return 'stdio';
  if (cfg.type === 'remote') return 'http';
  if (cfg.type) return cfg.type;
  return (cfg.serverUrl || cfg.url) ? 'http' : 'stdio';
};
export const isDisabled = (cfg: any) => Boolean(cfg && (cfg.disabled === true || cfg.enabled === false));
export const SUPPORTS_SSE = new Set(['claude', 'copilot']);

// Linhas "nome: … - ✓ Connected" de `claude mcp list`.
export function parseHealth(output?: string): Record<string, string> {
  const health: Record<string, string> = {};
  for (const line of String(output || '').split('\n')) {
    const m = line.match(/^([^:]+):.*-\s*(.+)$/);
    if (m) health[m[1].trim()] = m[2].replace(/[✓✗]\s*/g, '').trim();
  }
  return health;
}

// Valores sensíveis (env/headers/tokens) não devem aparecer ao ver a configuração.
const SENSITIVE_MAP = /^(env|headers|environment)$/i;
export function redactCfg(v: any): any {
  if (Array.isArray(v)) return v.map(redactCfg);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => {
    if (SENSITIVE_MAP.test(k) && x && typeof x === 'object') return [k, Object.fromEntries(Object.keys(x as any).map((kk) => [kk, '••••']))];
    return [k, redactCfg(x)];
  }));
}
