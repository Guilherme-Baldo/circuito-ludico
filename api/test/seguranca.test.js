/**
 * Testes de segurança: cada teste tenta "atacar" a API de um jeito e confere
 * que a resposta é a esperada. Os casos vêm da análise de ameaças em docs/seguranca.md.
 */
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarApp } from '../src/app.js';
import { MONITOR_DEMO } from '../src/db/seed.js';
import { MonitorRepository } from '../src/repositories/repositories.js';
import { AuthService } from '../src/services/AuthService.js';

let relogio = Date.parse('2026-11-30T12:00:00Z');
const agora = () => relogio;
const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';

let app;
let base;
let tokenA;
let tokenB;
let oficinaA;
let participanteA;

async function req(metodo, caminho, { corpo, token, tipo = 'application/json', bruto } = {}) {
  const resp = await fetch(base + caminho, {
    method: metodo,
    headers: { ...(tipo ? { 'Content-Type': tipo } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: bruto ?? (corpo !== undefined ? JSON.stringify(corpo) : undefined),
  });
  const texto = await resp.text();
  let dados = texto;
  try { dados = JSON.parse(texto); } catch { /* não é JSON */ }
  return { status: resp.status, dados, headers: resp.headers, texto };
}

const login = (email, senha) => req('POST', '/api/auth/login', { corpo: { email, senha } });

before(async () => {
  const pastaWeb = mkdtempSync(join(tmpdir(), 'cl-web-'));
  writeFileSync(join(pastaWeb, 'index.html'), '<!doctype html><title>app</title>');
  app = criarApp({ segredo: SEGREDO, pastaWeb, agora });
  await new Promise((ok) => app.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${app.servidor.address().port}`;

  // Segundo monitor, para testar acesso a dados de outra pessoa
  new MonitorRepository(app.db).criar({ nome: 'Outro', email: 'outro@ellp.utfpr', senhaHash: AuthService.gerarHash('outra-senha-123') });

  tokenA = (await login(MONITOR_DEMO.email, MONITOR_DEMO.senha)).dados.token;
  tokenB = (await login('outro@ellp.utfpr', 'outra-senha-123')).dados.token;
  oficinaA = (await req('POST', '/api/oficinas', { token: tokenA, corpo: { data: '2026-11-28', local: 'Lab', turma: 'A' } })).dados;
  participanteA = (await req('POST', `/api/oficinas/${oficinaA.id}/participantes`, { token: tokenA, corpo: { apelido: 'Raio', faixaEtaria: '10-12' } })).dados;
});

after(() => {
  app.servidor.close();
  app.db.fechar();
});

describe('cabeçalhos de segurança', () => {
  test('CSP, anti-iframe e sem cache na API', async () => {
    const r = await req('GET', '/api/desafios', { token: tokenA });
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });

  test('cabeçalhos também nas páginas e nos erros', async () => {
    assert.equal((await req('GET', '/')).headers.get('x-frame-options'), 'DENY');
    assert.equal((await req('GET', '/api/nao-existe', { token: tokenA })).headers.get('x-frame-options'), 'DENY');
  });
});

describe('autenticação', () => {
  test('e-mail inexistente e senha errada dão a mesma mensagem (não revela quem tem conta)', async () => {
    const a = await login('ninguem@ellp.utfpr', 'qualquer-coisa');
    const b = await login(MONITOR_DEMO.email, 'senha-errada');
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.dados.erro, b.dados.erro);
  });

  test('token adulterado, de outro segredo, malformado ou expirado é recusado', async () => {
    const [corpo, assinatura] = tokenA.split('.');
    const corpoFalso = Buffer.from(JSON.stringify({ sub: 2, iat: relogio, exp: relogio + 1e9 })).toString('base64url');
    const outroServidor = new AuthService({ buscarPorId: () => ({ id: 1 }) }, 'x'.repeat(40), { agora }).emitirToken(1);

    for (const token of [`${corpoFalso}.${assinatura}`, outroServidor, 'abc', `${corpo}.${assinatura}.extra`, '']) {
      assert.equal((await req('GET', '/api/oficinas', { token })).status, 401, `token ${token.slice(0, 20)}…`);
    }

    relogio += 13 * 60 * 60 * 1000; // 13 h depois: validade é de 12 h
    const expirado = await req('GET', '/api/oficinas', { token: tokenA });
    relogio -= 13 * 60 * 60 * 1000;
    assert.equal(expirado.status, 401);
    assert.match(expirado.dados.erro, /expirada/);
  });

  test('força bruta: 5 senhas erradas bloqueiam a conta por 15 min, mesmo com a senha certa', async () => {
    const email = 'outro@ellp.utfpr';
    for (let i = 0; i < 5; i++) assert.equal((await login(email, `errada-${i}`)).status, 401);
    const bloqueado = await login(email, 'outra-senha-123');
    assert.equal(bloqueado.status, 429);

    relogio += 15 * 60_000 + 1000;
    assert.equal((await login(email, 'outra-senha-123')).status, 200, 'libera depois da janela');
  });

  test('força bruta por IP: 20 erros em contas diferentes bloqueiam o IP', async () => {
    relogio += 16 * 60_000; // janela nova
    for (let i = 0; i < 20; i++) await login(`tentativa${i}@x.com`, 'abc');
    assert.equal((await login(MONITOR_DEMO.email, MONITOR_DEMO.senha)).status, 429);
    relogio += 16 * 60_000;
    assert.equal((await login(MONITOR_DEMO.email, MONITOR_DEMO.senha)).status, 200);
  });

  test('senha curta não é aceita ao criar monitor', () => {
    assert.throws(() => AuthService.gerarHash('1234567'), /8 caracteres/);
  });
});

describe('controle de acesso (um monitor não mexe nos dados de outro)', () => {
  test('não lê nem altera oficina alheia', async () => {
    assert.equal((await req('GET', `/api/oficinas/${oficinaA.id}`, { token: tokenB })).status, 404);
    assert.equal((await req('GET', `/api/oficinas/${oficinaA.id}/ranking`, { token: tokenB })).status, 404);
    assert.equal((await req('GET', `/api/oficinas/${oficinaA.id}/relatorio?formato=csv`, { token: tokenB })).status, 404);
    assert.equal((await req('POST', `/api/oficinas/${oficinaA.id}/participantes`, { token: tokenB, corpo: { apelido: 'Intruso', faixaEtaria: '10-12' } })).status, 404);
    assert.equal((await req('DELETE', `/api/participantes/${participanteA.id}`, { token: tokenB })).status, 404);
    assert.equal((await req('POST', '/api/tentativas', { token: tokenB, corpo: { participanteId: participanteA.id, desafioId: 1, pontos: 999, acertou: true, duracaoMs: 1 } })).status, 404);
  });

  test('a lista de oficinas de um monitor não mostra as do outro', async () => {
    const lista = (await req('GET', '/api/oficinas', { token: tokenB })).dados;
    assert.ok(!lista.some((o) => o.id === oficinaA.id));
  });
});

describe('injeção e entradas maliciosas', () => {
  test('injeção de SQL no apelido é recusada e o banco continua intacto', async () => {
    const r = await req('POST', `/api/oficinas/${oficinaA.id}/participantes`, {
      token: tokenA, corpo: { apelido: "x'); DROP TABLE monitor;--", faixaEtaria: '10-12' },
    });
    assert.equal(r.status, 400);
    assert.equal((await login(MONITOR_DEMO.email, MONITOR_DEMO.senha)).status, 200, 'tabela monitor continua existindo');
  });

  test('texto com SQL é guardado literalmente (consultas parametrizadas)', async () => {
    const local = "Lab'; DROP TABLE oficina; --";
    const r = await req('POST', '/api/oficinas', { token: tokenA, corpo: { data: '2026-11-29', local, turma: 'B' } });
    assert.equal(r.status, 201);
    assert.equal(r.dados.local, local);
    assert.ok((await req('GET', '/api/oficinas', { token: tokenA })).dados.length >= 2);
  });

  test('HTML/JavaScript no apelido é recusado (XSS)', async () => {
    for (const apelido of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', 'a"b']) {
      const r = await req('POST', `/api/oficinas/${oficinaA.id}/participantes`, { token: tokenA, corpo: { apelido, faixaEtaria: '10-12' } });
      assert.equal(r.status, 400, apelido);
    }
  });

  test('corpo que não é objeto JSON dá 400, não 500 (achado corrigido)', async () => {
    for (const bruto of ['null', '[]', '42', '"texto"', '{quebrado']) {
      const r = await req('POST', '/api/auth/login', { bruto });
      assert.equal(r.status, 400, bruto);
    }
  });

  test('só aceita application/json (bloqueia formulários de outros sites)', async () => {
    const r = await req('POST', '/api/oficinas', { token: tokenA, tipo: 'text/plain', bruto: JSON.stringify({ data: '2026-11-29', local: 'Lab', turma: 'C' }) });
    assert.equal(r.status, 415);
    const form = await req('POST', '/api/auth/login', { tipo: 'application/x-www-form-urlencoded', bruto: 'email=a&senha=b' });
    assert.equal(form.status, 415);
  });

  test('corpo gigante é recusado com 413', async () => {
    const r = await req('POST', '/api/oficinas', { token: tokenA, bruto: JSON.stringify({ local: 'x'.repeat(70_000) }) });
    assert.equal(r.status, 413);
  });

  test('ids que não são números inteiros positivos dão 400', async () => {
    for (const id of ['abc', '1.5', '-1', '1%20OR%201=1']) {
      assert.equal((await req('GET', `/api/oficinas/${id}`, { token: tokenA })).status, 400, id);
    }
  });

  test('valores fora da faixa ou do tipo certo são recusados', async () => {
    const base = { participanteId: participanteA.id, desafioId: 1, pontos: 5, acertou: true, duracaoMs: 1000 };
    const casos = [
      { pontos: 1.5 }, { pontos: 99_999 }, { pontos: -1 }, { acertou: 'true' }, { duracaoMs: -5 },
      { valorMedido: -10 }, { valorMedido: 'muito' }, { nivel: 4 }, { desafioId: 999 },
    ];
    for (const caso of casos) {
      const r = await req('POST', '/api/tentativas', { token: tokenA, corpo: { ...base, ...caso } });
      assert.ok([400, 404].includes(r.status), JSON.stringify(caso));
    }
    assert.equal((await req('POST', '/api/tentativas', { token: tokenA, corpo: base })).status, 201, 'o caso válido passa');
  });

  test('data que não existe no calendário é recusada', async () => {
    const r = await req('POST', '/api/oficinas', { token: tokenA, corpo: { data: '2026-02-30', local: 'Lab', turma: 'D' } });
    assert.equal(r.status, 400);
  });
});

describe('arquivos estáticos', () => {
  test('URL malformada dá 404, não 500 (achado corrigido)', async () => {
    assert.equal((await req('GET', '/%E0%A4%A')).status, 404);
  });

  test('não sai da pasta do site (path traversal)', async () => {
    for (const caminho of ['/%2e%2e/%2e%2e/package.json', '/..%2f..%2fpackage.json', '/%2e%2e%5c%2e%2e%5cpackage.json']) {
      const r = await req('GET', caminho);
      assert.ok(!r.texto.includes('circuito-ludico-api'), `vazou package.json por ${caminho}`);
    }
  });
});
