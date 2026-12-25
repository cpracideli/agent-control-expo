import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildPageDataBridgeJs, decideNavigation, guardBridgeMessage, isTrustedSender, newBridgeKey, pageDataPath, pageOrigin, replyJs } from '../src/lib/dashboards/pageDataBridge.ts';

const pageId = 'briefing-diario';
const origin = pageOrigin(pageId);
const key = newBridgeKey();
const guard = (msg, over = {}) =>
  guardBridgeMessage(typeof msg === 'string' ? msg : JSON.stringify({ __acp: 'pagedata', key, rid: 'r1', ...msg }), { pageId, key, origin, senderUrl: origin + '/', ...over });

test('aceita get/set/patch dos dados da própria Página', () => {
  assert.deepEqual(guard({ method: 'GET' }), { kind: 'ok', req: { rid: 'r1', method: 'GET' } });
  assert.deepEqual(guard({ method: 'PUT', body: { a: 1 } }), { kind: 'ok', req: { rid: 'r1', method: 'PUT', body: { a: 1 } } });
  assert.equal(guard({ method: 'PATCH', body: { a: 1 }, id: pageId }).kind, 'ok');
  assert.equal(pageDataPath(pageId), '/bridge/pages/briefing-diario/data');
});

test('recusa outras rotas, ids e métodos', () => {
  for (const extra of [{ path: '/bridge/secrets' }, { url: '/api/bridge/chats' }, { headers: {} }]) assert.equal(guard({ method: 'GET', ...extra }).status, 403);
  for (const id of ['outra-pagina', '../secrets', 'briefing-diario/../x', '']) assert.equal(guard({ method: 'GET', id }).status, 403);
  for (const method of ['DELETE', 'POST', 'get', 'GET /bridge/secrets', '', null, ['GET']]) assert.equal(guard({ method }).status, 405);
  for (const body of [[1], 'x', 7]) assert.equal(guard({ method: 'PUT', body }).status, 400);
});

test('id que escaparia do caminho nunca vira rota', () => {
  for (const id of ['..', '.', '../secrets', 'a/b', 'a%2Fb', 'a?x=1', 'a#b', '', ' a', 'a\n']) assert.throws(() => pageDataPath(id), undefined, id);
  assert.equal(guard({ method: 'GET' }, { pageId: '..' }).status, 403);
});

test('ignora remetente ou chave errados e lixo', () => {
  assert.equal(guard({ method: 'GET', key: 'errada' }).kind, 'ignore');
  assert.equal(guard({ method: 'GET', key: undefined }).kind, 'ignore');
  for (const senderUrl of ['https://evil.com/', 'https://api.exemplo.com', origin + '.evil.com/', undefined, 'null']) assert.equal(guard({ method: 'GET' }, { senderUrl }).kind, 'ignore');
  for (const raw of ['x', 'null', '[]', '{}', '{"__acp":"outro"}']) assert.equal(guard(raw).kind, 'ignore');
  assert.equal(guard({ method: 'GET', rid: {} }).kind, 'ignore');
  assert.ok(isTrustedSender(origin, origin) && isTrustedSender('about:blank', origin));
});

test('navegação: frame principal só na própria prévia', () => {
  for (const u of [origin + '/', origin, origin + '/#s', 'about:blank']) assert.equal(decideNavigation(u, true, origin), 'allow', u);
  for (const u of ['https://api.exemplo.com/api/bridge/secrets', 'http://evil.com', origin + '.evil.com/', 'mailto:a@b.c', 'tel:+55']) assert.equal(decideNavigation(u, true, origin), 'external', u);
  for (const u of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'blob:x', 'intent://x', origin + '/api/bridge/chats']) assert.equal(decideNavigation(u, undefined, origin), 'block', u);
  assert.equal(decideNavigation('https://www.youtube.com/embed/x', false, origin), 'allow');
  assert.equal(decideNavigation('file:///etc/passwd', false, origin), 'block');
  assert.notEqual(pageOrigin('a'), pageOrigin('b'));
});

test('JS injetado: roda no WebView, responde o PageData e não mexe em fetch', async () => {
  const js = buildPageDataBridgeJs(key);
  assert.doesNotMatch(js, /authorization|bearer|token|fetch/i);
  const listeners = [];
  const sent = [];
  const win = { ReactNativeWebView: { postMessage: (s) => sent.push(s) }, addEventListener: (_t, f) => listeners.push(f) };
  const fetchStub = () => {};
  win.window = win; win.fetch = fetchStub;
  vm.createContext(win);
  vm.runInContext(js, win);
  vm.runInContext(js, win); // reinjeção é inofensiva
  assert.equal(win.fetch, fetchStub);
  assert.equal(listeners.length, 1);

  const p = win.PageData.set({ n: 1 });
  const g = guard(sent[0]);
  assert.equal(g.kind, 'ok');
  vm.runInContext(replyJs(g.req.rid, { ok: true, data: { n: 1 } }), win);
  assert.equal((await p).n, 1);

  const denied = win.PageData.get();
  vm.runInContext(replyJs(guard(sent[1]).req.rid, { ok: false, error: 'não', status: 403 }), win);
  await assert.rejects(denied, (e) => e.status === 403);

  const n = sent.length;
  listeners[0]({ source: {}, data: { type: 'pagedata-req', rid: 1, method: 'PUT', body: {} } }); // iframe de terceiro
  assert.equal(sent.length, n);
  listeners[0]({ source: vm.runInContext('window', win), data: { type: 'pagedata-req', rid: 1, method: 'GET' } }); // shim do servidor
  assert.equal(guard(sent[n]).kind, 'ok');
});
