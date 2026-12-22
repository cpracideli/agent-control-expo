// HTMLs de exemplo e galeria de modelos (copiados de pages/Dashboards.jsx e pages/PageTemplates.jsx).
import type { IconName } from '@/components/ops/kit';

export const MINI_APP_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Checklist Interativo</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 20px; background: #0b0d12; color: #f8fafc; }
  .wrap { max-width: 560px; margin: 0 auto; }
  h1 { margin: 0 0 12px; font-size: 22px; }
  .row { display: flex; gap: 8px; margin-bottom: 14px; }
  input { flex: 1; padding: 10px 12px; border-radius: 10px; border: 1px solid #334155; background: #161a24; color: #f8fafc; font-size: 16px; }
  button { padding: 10px 14px; border-radius: 10px; border: 0; background: #0a84ff; color: #fff; font-weight: 600; cursor: pointer; }
  .item { display: flex; align-items: center; gap: 10px; background: #161a24; padding: 11px 14px; border-radius: 12px; margin-bottom: 8px; }
  .done { text-decoration: line-through; opacity: .55; }
  .del { background: transparent; color: #f87171; padding: 4px 8px; margin-left: auto; }
</style>
</head>
<body>
<div class="wrap">
  <h1>✅ Lista Interativa (Mini-App)</h1>
  <div class="row"><input id="inp" placeholder="Adicionar item..." /><button id="add">Adicionar</button></div>
  <div id="list">Carregando...</div>
</div>
<script>
  let state = { items: [] };
  const listEl = document.getElementById('list');
  const inp = document.getElementById('inp');
  async function save() { if (window.PageData) await window.PageData.set(state); render(); }
  function render() {
    listEl.innerHTML = '';
    if (!state.items.length) { listEl.innerHTML = '<p style="opacity:.6">Nenhum item ainda.</p>'; return; }
    state.items.forEach((it, idx) => {
      const d = document.createElement('div'); d.className = 'item';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!it.done; cb.style.flex = '0';
      cb.onchange = () => { state.items[idx].done = cb.checked; save(); };
      const sp = document.createElement('span'); sp.textContent = it.text; if (it.done) sp.className = 'done';
      const rm = document.createElement('button'); rm.className = 'del'; rm.textContent = '✕';
      rm.onclick = () => { state.items.splice(idx, 1); save(); };
      d.append(cb, sp, rm); listEl.appendChild(d);
    });
  }
  document.getElementById('add').onclick = () => { const v = inp.value.trim(); if (!v) return; state.items.push({ text: v, done: false }); inp.value = ''; save(); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('add').click(); };
  (window.PageData ? window.PageData.get() : Promise.resolve({})).then((d) => { if (d && Array.isArray(d.items)) state = d; render(); }).catch(render);
</script>
</body>
</html>`;

export const SAMPLE_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Dashboard</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; }
  h1 { margin: 0 0 8px; font-size: 24px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin-top: 18px; }
  .card { background: #1e293b; border-radius: 14px; padding: 16px; }
  .val { font-size: 28px; font-weight: 700; color: #38bdf8; margin-top: 4px; }
</style>
</head>
<body>
  <h1>Painel Resumo</h1>
  <div class="grid">
    <div class="card"><div>Total</div><div class="val">128</div></div>
    <div class="card"><div>Status</div><div class="val">Ativo</div></div>
  </div>
</body>
</html>`;

const BASE_CSS = `:root{--bg:#f5f6fa;--card:#fff;--fg:#14161c;--mut:#6b7280;--ac:#0a84ff;--line:#e5e7eb}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0b0d12;--card:#161a24;--fg:#f4f6fb;--mut:#9aa3b2;--line:#2a3140}}
:root[data-theme=dark]{--bg:#0b0d12;--card:#161a24;--fg:#f4f6fb;--mut:#9aa3b2;--line:#2a3140}
*{box-sizing:border-box}body{margin:0;padding:18px;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,sans-serif}
.w{max-width:620px;margin:0 auto}h1{font-size:22px;margin:0 0 4px}.m{color:var(--mut);font-size:13px}
.c{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin:12px 0}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.k{font-size:24px;font-weight:700}.r{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)}.r:last-child{border:0}
.b{height:8px;border-radius:9px;background:var(--line);overflow:hidden}.b i{display:block;height:100%;background:var(--ac)}
input,button{font:inherit;border-radius:10px;border:1px solid var(--line);padding:9px 11px;background:var(--card);color:var(--fg)}button{background:var(--ac);color:#fff;border:0;font-weight:600}`;

const wrap = (title: string, body: string, script = '') => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${BASE_CSS}</style></head><body><div class="w">${body}</div><script>${script}</script></body></html>`;

const PERSIST = `let S={};const P=window.PageData;async function load(){try{S=(P&&await P.get())||{}}catch(e){S={}}draw()}async function save(){if(P)await P.set(S)}`;

export type PageTemplate = { id: string; name: string; icon: IconName; desc: string; title: string; html: string };

export const TEMPLATES: PageTemplate[] = [
  {
    id: 'viagem', name: 'Viagem', icon: 'airplane-outline', desc: 'Roteiro, checklist e voos com estado salvo.',
    title: 'Viagem — roteiro e checklist',
    html: wrap('Viagem', `<h1>✈️ Minha viagem</h1><div class="m">Destino · datas · reservas</div>
<div class="c"><b>Roteiro</b><div class="r"><span>Dia 1 — Chegada e hotel</span><span class="m">—</span></div><div class="r"><span>Dia 2 — Passeio principal</span><span class="m">—</span></div><div class="r"><span>Dia 3 — Livre</span><span class="m">—</span></div></div>
<div class="c"><b>Checklist</b><div id="l"></div><div style="display:flex;gap:8px;margin-top:10px"><input id="i" placeholder="Novo item" style="flex:1"><button onclick="add()">+</button></div></div>`,
      `${PERSIST}
function draw(){const a=S.items||[];document.getElementById('l').innerHTML=a.map((x,i)=>'<div class="r"><label><input type="checkbox" '+(x.d?'checked':'')+' onchange="tg('+i+')"> '+x.t.replace(/</g,'&lt;')+'</label></div>').join('')||'<div class="m">Nada ainda.</div>'}
function add(){const i=document.getElementById('i');if(!i.value.trim())return;(S.items=S.items||[]).push({t:i.value.trim()});i.value='';save();draw()}
function tg(i){S.items[i].d=!S.items[i].d;save();draw()}load();`),
  },
  {
    id: 'financas', name: 'Finanças', icon: 'wallet-outline', desc: 'Resumo do mês, categorias e lançamentos.',
    title: 'Finanças do mês',
    html: wrap('Finanças', `<h1>💰 Finanças do mês</h1><div class="m">Edite pelo chat ou adicione lançamentos abaixo</div>
<div class="g" style="margin-top:12px"><div class="c"><div class="m">Entradas</div><div class="k" id="in">R$ 0</div></div><div class="c"><div class="m">Saídas</div><div class="k" id="out">R$ 0</div></div><div class="c"><div class="m">Saldo</div><div class="k" id="bal">R$ 0</div></div></div>
<div class="c"><b>Lançamentos</b><div id="l"></div><div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap"><input id="d" placeholder="Descrição" style="flex:2;min-width:120px"><input id="v" type="number" placeholder="Valor (− saída)" style="flex:1;min-width:100px"><button onclick="add()">Add</button></div></div>`,
      `${PERSIST}
const f=n=>'R$ '+n.toLocaleString('pt-BR',{minimumFractionDigits:2});
function draw(){const a=S.tx||[];const i=a.filter(x=>x.v>0).reduce((s,x)=>s+x.v,0),o=Math.abs(a.filter(x=>x.v<0).reduce((s,x)=>s+x.v,0));
document.getElementById('in').textContent=f(i);document.getElementById('out').textContent=f(o);document.getElementById('bal').textContent=f(i-o);
document.getElementById('l').innerHTML=a.map(x=>'<div class="r"><span>'+x.d.replace(/</g,'&lt;')+'</span><b style="color:'+(x.v<0?'#ef4444':'#22c55e')+'">'+f(x.v)+'</b></div>').join('')||'<div class="m">Sem lançamentos.</div>'}
function add(){const d=document.getElementById('d'),v=document.getElementById('v');if(!d.value||!v.value)return;(S.tx=S.tx||[]).push({d:d.value,v:Number(v.value)});d.value=v.value='';save();draw()}load();`),
  },
  {
    id: 'briefing', name: 'Briefing', icon: 'sunny-outline', desc: 'Painel diário: agenda, prioridades e destaques.',
    title: 'Briefing do dia',
    html: wrap('Briefing', `<h1>☀️ Briefing do dia</h1><div class="m" id="dt"></div>
<div class="c"><b>Prioridades</b><div class="r"><span>1. Defina a prioridade principal</span></div><div class="r"><span>2. Segunda prioridade</span></div><div class="r"><span>3. Terceira prioridade</span></div></div>
<div class="c"><b>Agenda</b><div class="r"><span>09:00</span><span class="m">Compromisso</span></div><div class="r"><span>14:00</span><span class="m">Compromisso</span></div></div>
<div class="c"><b>Progresso da semana</b><div class="b" style="margin-top:8px"><i style="width:40%"></i></div><div class="m" style="margin-top:6px">Atualizado automaticamente por rotinas (page_data).</div></div>`,
      `document.getElementById('dt').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})`),
  },
];


export const withTheme = (html: string, theme: 'light' | 'dark' | 'auto') => (theme === 'auto' ? html : html.replace('<html lang="pt-BR">', `<html lang="pt-BR" data-theme="${theme}">`));
