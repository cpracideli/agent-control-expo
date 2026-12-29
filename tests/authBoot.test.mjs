import test from 'node:test';
import assert from 'node:assert/strict';
import { isServerUnreachable, withTimeout } from '../src/lib/authBoot.ts';

const err = (status) => Object.assign(new Error('x'), { status });

test('sem rede ou servidor fora mantém a sessão', () => {
  for (const e of [new TypeError('Network request failed'), err(500), err(502), err(503), err(429)]) assert.equal(isServerUnreachable(e), true);
});

test('sessão recusada volta ao login', () => {
  for (const s of [401, 403, 404]) assert.equal(isServerUnreachable(err(s)), false);
});

test('withTimeout devolve o valor, repassa o erro e estoura o tempo', async () => {
  assert.equal(await withTimeout(Promise.resolve(7), 50), 7);
  await assert.rejects(withTimeout(Promise.reject(err(401)), 50), { status: 401 });
  await assert.rejects(withTimeout(new Promise(() => {}), 10), /Tempo esgotado/);
});
