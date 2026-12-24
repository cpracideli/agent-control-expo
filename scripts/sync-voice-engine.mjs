// Gera src/lib/voice/engine.generated.ts a partir do motor de voz do painel web (Gemini Live full-duplex).
// O mesmo código do painel roda no app dentro de uma WebView oculta; rode de novo quando o painel mudar:
//   node scripts/sync-voice-engine.mjs [caminho/do/agent-control-panel]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const panel = path.resolve(process.argv[2] || path.join(root, '..', 'agent-control-panel'));
const worklet = fs.readFileSync(path.join(panel, 'public/voice-worklet.js'), 'utf8');
let engine = fs.readFileSync(path.join(panel, 'src/pages/voiceLive.js'), 'utf8');

engine = engine
  .replace(/^import .*$/gm, '')
  .replace(/^const WORKLET_URL = .*$/m, '')
  .replace(/^export (?=(async )?(class|function|const) )/gm, '');
if (/^\s*(import|export) /m.test(engine)) throw new Error('voiceLive.js ganhou import/export que este script não trata');
for (const [name, src] of [['worklet', worklet], ['engine', engine]]) {
  if (/<\/script/i.test(src)) throw new Error(name + ' contém </script');
}

const out = `// GERADO por scripts/sync-voice-engine.mjs a partir do agent-control-panel. Não edite à mão.
export const VOICE_WORKLET_JS = ${JSON.stringify(worklet)};
export const VOICE_ENGINE_JS = ${JSON.stringify(engine)};
`;
fs.writeFileSync(path.join(root, 'src/lib/voice/engine.generated.ts'), out);
console.log('ok', out.length, 'bytes');
