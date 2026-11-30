/**
 * Testes do kit simulado: a mesma máquina de estados e o mesmo ohmímetro do firmware,
 * com o relógio controlado (mock.timers) para não depender de tempo real.
 */
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { KitSimulado } from '../src/kit/KitSimulado.js';

let kit;
let eventos;

beforeEach(async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  kit = new KitSimulado();
  eventos = [];
  kit.aoReceber((e) => eventos.push(e));
  await kit.conectar();
  mock.timers.tick(100);
  eventos.length = 0;
});

afterEach(() => mock.timers.reset());

const ultimo = (tipo) => eventos.filter((e) => e.evt === tipo).at(-1);
const avancar = (ms) => mock.timers.tick(ms);

test('ohmímetro: mede resistores dentro de 1,5% e acha o valor E12 certo', async () => {
  for (const r of [1000, 2200, 4700, 10_000, 47_000, 82_000]) {
    kit.encaixar(r);
    await kit.enviar({ cmd: 'medir' });
    avancar(200);
    const m = ultimo('ohm');
    assert.equal(m.e12, r, `${r} Ω medido como ${m.rx}`);
    assert.ok(Math.abs(m.rx - r) / r < 0.015);
  }
});

test('ohmímetro: soquete vazio é "aberto" e curto é "curto"', async () => {
  kit.retirar();
  await kit.enviar({ cmd: 'medir' });
  avancar(200);
  assert.equal(ultimo('ohm').aberto, true);
  kit.encaixar(0);
  await kit.enviar({ cmd: 'medir' });
  avancar(200);
  assert.equal(ultimo('ohm').curto, true);
});

test('calibração corrige o erro do resistor de referência', async () => {
  kit.encaixar(10_000);
  await kit.enviar({ cmd: 'calibrar', r: 10_000 });
  avancar(200);
  const { rref } = ultimo('calibrado');
  assert.ok(Math.abs(rref - kit.rRefReal) / kit.rRefReal < 0.005, `rref=${rref}, real=${kit.rRefReal}`);
});

test('calibração sem resistor devolve erro', async () => {
  kit.retirar();
  await kit.enviar({ cmd: 'calibrar', r: 10_000 });
  avancar(200);
  assert.equal(ultimo('erro').evt, 'erro');
});

/** Espera o kit mostrar a sequência e devolve as cores acesas, em ordem. */
function lerSequencia() {
  const inicio = eventos.length;
  for (let i = 0; i < 200 && !eventos.slice(inicio).some((e) => e.evt === 'sua_vez'); i++) avancar(50);
  return eventos.slice(inicio).filter((e) => e.evt === 'led' && e.aceso).map((e) => e.id);
}

test('Genius: sequência cresce uma cor por rodada e acertos avançam', async () => {
  await kit.enviar({ cmd: 'genius' });
  for (let rodada = 1; rodada <= 4; rodada++) {
    const seq = lerSequencia();
    assert.equal(seq.length, rodada);
    seq.forEach((cor) => kit.pressionar(cor));
    assert.equal(ultimo('acerto').n, rodada);
    avancar(700);
  }
});

test('Genius: erro termina o jogo e pontua só as rodadas completas', async () => {
  await kit.enviar({ cmd: 'genius' });
  for (let rodada = 1; rodada <= 3; rodada++) {
    lerSequencia().forEach((cor) => kit.pressionar(cor));
    avancar(700);
  }
  const seq = lerSequencia(); // rodada 4
  kit.pressionar((seq[0] + 1) % 4);
  assert.deepEqual(ultimo('fim'), { evt: 'fim', pontos: 3, motivo: 'erro' });
  assert.equal(kit.estado, 'FIM');
});

test('Genius: botões apertados fora da vez são ignorados', async () => {
  await kit.enviar({ cmd: 'genius' });
  kit.pressionar(0); // ainda mostrando a sequência
  assert.equal(eventos.filter((e) => e.evt === 'botao').length, 0);
});

test('comando "parar" interrompe e não deixa timers pendentes', async () => {
  await kit.enviar({ cmd: 'genius' });
  avancar(300);
  await kit.enviar({ cmd: 'parar' });
  assert.equal(ultimo('fim').motivo, 'parado');
  const antes = eventos.length;
  avancar(10_000);
  assert.equal(eventos.length, antes, 'nenhum evento depois de parar');
});

test('comando desconhecido gera evento de erro', async () => {
  await kit.enviar({ cmd: 'formatar' });
  assert.equal(ultimo('erro').evt, 'erro');
});
