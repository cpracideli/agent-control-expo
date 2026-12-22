// Endpoints e rótulos da tela Logs (container Coolify + auditoria da ponte).
import { get } from '@/lib/api';
import type { IconName } from '@/components/ops/kit';

export const logsApi = {
  container: (lines: number) => get<any>('/coolify/logs?lines=' + lines),
  audit: (n = 300) => get<any[]>('/bridge/audit?n=' + n),
};

export const AUDIT_LABEL: Record<string, string> = {
  send: 'Mensagem enviada', 'send-file': 'Arquivo enviado', 'schedule-add': 'Agendamento criado', 'schedule-delete': 'Agendamento removido',
  'mcp-add': 'MCP adicionado', 'mcp-remove': 'MCP removido', 'bot-ask': 'Delegação entre bots', 'page-create': 'Página criada',
  'page-update': 'Página atualizada', 'page-delete': 'Página apagada', 'prompt-ask': 'Pergunta / aprovação', 'prompt-answer': 'Resposta de aprovação',
};
export const AUDIT_ICON: Record<string, IconName> = {
  send: 'paper-plane-outline', 'send-file': 'document-text-outline', 'schedule-add': 'calendar-outline', 'schedule-delete': 'calendar-clear-outline',
  'mcp-add': 'extension-puzzle-outline', 'mcp-remove': 'close-circle-outline', 'bot-ask': 'sparkles-outline', 'page-create': 'code-slash-outline',
  'page-update': 'code-slash-outline', 'page-delete': 'code-slash-outline', 'prompt-ask': 'help-circle-outline', 'prompt-answer': 'help-circle-outline',
};
export const auditLabel = (a?: string) => (a && AUDIT_LABEL[a]) || a || 'evento';

export function logLevel(line: string): 'err' | 'warn' | null {
  if (/\b(ERROR|ERR|FATAL|Unhandled)\b/i.test(line)) return 'err';
  if (/\bWARN\b/i.test(line)) return 'warn';
  return null;
}
