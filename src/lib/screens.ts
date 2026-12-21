// Registro de telas do Agent Control. Cada tela tem src/screens/<Name>.tsx e a rota src/app/(app)/<id>.tsx.
// Equivalência com o painel web: agent-control-panel/src/pages/<Name>.jsx
export type ScreenDef = { id: string; title: string; icon: string; group: 'Principal' | 'Operação' | 'Conhecimento' | 'Sistema' };
export const SCREENS: ScreenDef[] = [
  { id: 'overview', title: 'Visão geral', icon: 'speedometer-outline', group: 'Principal' },
  { id: 'command', title: 'Command / Fluxo', icon: 'terminal-outline', group: 'Principal' },
  { id: 'inbox', title: 'Action Inbox', icon: 'mail-unread-outline', group: 'Principal' },
  { id: 'bots', title: 'Bots', icon: 'sparkles-outline', group: 'Operação' },
  { id: 'schedules', title: 'Agendamentos', icon: 'alarm-outline', group: 'Operação' },
  { id: 'calls', title: 'Ligações', icon: 'call-outline', group: 'Operação' },
  { id: 'projects', title: 'Projetos', icon: 'folder-open-outline', group: 'Operação' },
  { id: 'workflows', title: 'Workflows', icon: 'git-network-outline', group: 'Operação' },
  { id: 'computer', title: 'Computador ao vivo', icon: 'desktop-outline', group: 'Operação' },
  { id: 'dashboards', title: 'Páginas / Mini-Apps', icon: 'albums-outline', group: 'Conhecimento' },
  { id: 'artifacts', title: 'Artefatos', icon: 'cube-outline', group: 'Conhecimento' },
  { id: 'memory', title: 'Memória', icon: 'library-outline', group: 'Conhecimento' },
  { id: 'skills', title: 'Skills', icon: 'flash-outline', group: 'Conhecimento' },
  { id: 'providers', title: 'Providers', icon: 'server-outline', group: 'Sistema' },
  { id: 'usage', title: 'Consumo', icon: 'stats-chart-outline', group: 'Sistema' },
  { id: 'mcp', title: 'MCP', icon: 'extension-puzzle-outline', group: 'Sistema' },
  { id: 'envs', title: 'Variáveis / Deploy', icon: 'key-outline', group: 'Sistema' },
  { id: 'logs', title: 'Logs', icon: 'document-text-outline', group: 'Sistema' },
  { id: 'status', title: 'Status', icon: 'pulse-outline', group: 'Sistema' },
];
