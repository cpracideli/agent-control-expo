// Utilidades de cron (descrição humana e próxima execução) — porte de pages/Schedules.jsx.
export function humanCron(expr?: string): string {
  if (!expr) return '';
  const parts = String(expr).trim().split(/\s+/);
  if (parts.length !== 5) return expr;
  const [m, h, dom, mon, dow] = parts;
  const pad = (n: any) => String(n).padStart(2, '0');
  if (/^\*\/(\d+)$/.test(m) && h === '*' && dom === '*' && mon === '*' && dow === '*') return `A cada ${m.slice(2)} min`;
  if (/^\d+$/.test(m) && h === '*' && dom === '*' && mon === '*' && dow === '*') return m === '0' ? 'De hora em hora' : `A cada hora (:${pad(m)})`;
  if (/^\d+$/.test(m) && /^(\d+)-(\d+)$/.test(h) && dom === '*' && mon === '*' && dow === '*') {
    const mm = h.match(/^(\d+)-(\d+)$/)!;
    return `De hora em hora (${mm[1]}h–${mm[2]}h)`;
  }
  if (/^\d+$/.test(m) && /^\d+$/.test(h) && dom === '*' && mon === '*') {
    const hm = `${pad(h)}:${pad(m)}`;
    if (dow === '*') return `Todo dia às ${hm}`;
    if (dow === '1-5') return `Seg–Sex às ${hm}`;
    if (dow === '0,6' || dow === '6,0') return `Fim de semana às ${hm}`;
    const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    if (/^[0-6]$/.test(dow)) return `${days[Number(dow)]} às ${hm}`;
  }
  return expr;
}

function matchField(expr: string, val: number, min: number, max: number): boolean {
  for (const part of expr.split(',')) {
    const [range, stepStr] = part.split('/');
    const step = stepStr ? Number(stepStr) : 1;
    if (!step || step < 1) return false;
    if (range === '*') { if ((val - min) % step === 0) return true; continue; }
    const [aStr, bStr] = range.split('-');
    const a = Number(aStr), b = bStr !== undefined ? Number(bStr) : a;
    if (Number.isNaN(a) || Number.isNaN(b) || a < min || b > max) return false;
    if (val >= a && val <= b && (val - a) % step === 0) return true;
  }
  return false;
}

export function nextCronRun(expr?: string): string | null {
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [m, h, dom, mon, dow] = parts;
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  for (let i = 0; i < 44640; i++) {
    const dowVal = d.getDay();
    if (
      matchField(m, d.getMinutes(), 0, 59) &&
      matchField(h, d.getHours(), 0, 23) &&
      matchField(dom, d.getDate(), 1, 31) &&
      matchField(mon, d.getMonth() + 1, 1, 12) &&
      (matchField(dow, dowVal, 0, 7) || (dowVal === 0 && matchField(dow, 7, 0, 7)))
    ) return d.toISOString();
    d.setMinutes(d.getMinutes() + 1);
  }
  return null;
}

export const STATUS_KIND: Record<string, 'ok' | 'warn' | 'err' | 'muted'> = { ok: 'ok', quiet: 'muted', skipped: 'muted', deferred: 'warn', budget_paused: 'err', error: 'err', running: 'warn', queued: 'warn', stopped: 'warn' };
export const STATUS_LABEL: Record<string, string> = { ok: 'ok', quiet: 'sem novidade', skipped: 'filtrada', deferred: 'adiada', error: 'erro', running: 'rodando', queued: 'na fila', stopped: 'interrompida', budget_paused: 'pausada (teto)' };
export const TRIGGER_LABEL: Record<string, string> = { schedule: 'horário', manual: 'manual', webhook: 'webhook', watch: 'mudança observada', deferred: 'pós-silêncio' };
