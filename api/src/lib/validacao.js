import { HttpError } from '../http/HttpError.js';

/**
 * Validação centralizada das entradas da API.
 * Toda informação que chega do cliente passa por uma destas funções antes de
 * chegar ao banco: tipo, tamanho e formato são conferidos em um só lugar.
 */

/** Inteiro dentro de [min, max]; recusa texto, decimais, NaN e valores fora da faixa. */
export function inteiro(valor, { min, max, nome }) {
  const n = typeof valor === 'string' && valor.trim() !== '' ? Number(valor) : valor;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) {
    throw HttpError.requisicaoInvalida(`${nome} deve ser um número inteiro entre ${min} e ${max}.`);
  }
  return n;
}

/** Identificador numérico positivo (ids de rotas e de corpo). */
export function id(valor, nome = 'Identificador') {
  return inteiro(valor, { min: 1, max: Number.MAX_SAFE_INTEGER, nome });
}

/** Texto obrigatório, sem espaços nas pontas, com tamanho limitado e sem caracteres de controle. */
export function texto(valor, { nome, min = 1, max = 120 }) {
  if (typeof valor !== 'string') throw HttpError.requisicaoInvalida(`Informe ${nome}.`);
  const limpo = valor.trim();
  if (limpo.length < min || limpo.length > max) {
    throw HttpError.requisicaoInvalida(`${nome[0].toUpperCase()}${nome.slice(1)} deve ter entre ${min} e ${max} caracteres.`);
  }
  if (/[\u0000-\u001f\u007f]/.test(limpo)) throw HttpError.requisicaoInvalida(`${nome} contém caracteres inválidos.`);
  return limpo;
}

/** Data no formato AAAA-MM-DD que existe no calendário (recusa 2026-02-30). */
export function data(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    throw HttpError.requisicaoInvalida('Data inválida (use AAAA-MM-DD).');
  }
  const d = new Date(`${valor}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor) {
    throw HttpError.requisicaoInvalida('Data inválida (use AAAA-MM-DD).');
  }
  return valor;
}

/** Valor dentro de uma lista fechada de opções. */
export function umDe(valor, opcoes, nome) {
  if (!opcoes.includes(valor)) throw HttpError.requisicaoInvalida(`${nome} deve ser uma de: ${opcoes.join(', ')}.`);
  return valor;
}

/** Booleano estrito (true/false), sem conversões implícitas como "false" -> true. */
export function booleano(valor, nome) {
  if (typeof valor !== 'boolean') throw HttpError.requisicaoInvalida(`${nome} deve ser true ou false.`);
  return valor;
}

/** Número real opcional, não negativo (ex.: resistência medida). */
export function realOpcional(valor, { nome, max }) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > max) {
    throw HttpError.requisicaoInvalida(`${nome} inválido.`);
  }
  return valor;
}
