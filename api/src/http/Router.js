import { HttpError } from './HttpError.js';

const LIMITE_CORPO = 64 * 1024; // 64 KB é muito mais do que qualquer requisição da API precisa

/**
 * Roteador mínimo: associa método + caminho (com parâmetros ":id") a um handler.
 * O handler recebe { params, query, body, headers, monitor? } e devolve
 * um objeto (vira JSON) ou { status, headers, corpo } para respostas especiais.
 */
export class Router {
  constructor() {
    this.rotas = [];
  }

  adicionar(metodo, caminho, handler, { autenticada = true } = {}) {
    const nomes = [];
    const padrao = caminho.replace(/:([a-zA-Z]+)/g, (_, nome) => {
      nomes.push(nome);
      return '([^/]+)';
    });
    this.rotas.push({ metodo, regex: new RegExp(`^${padrao}$`), nomes, handler, autenticada });
  }

  get(c, h, o) { this.adicionar('GET', c, h, o); }
  post(c, h, o) { this.adicionar('POST', c, h, o); }
  delete(c, h, o) { this.adicionar('DELETE', c, h, o); }

  encontrar(metodo, caminho) {
    let caminhoExiste = false;
    for (const rota of this.rotas) {
      const m = rota.regex.exec(caminho);
      if (!m) continue;
      caminhoExiste = true;
      if (rota.metodo !== metodo) continue;
      const params = {};
      rota.nomes.forEach((nome, i) => {
        // Parâmetros ":id" só aceitam dígitos: barra "abc", "1.5", "-3" e tentativas de injeção na rota
        if (nome === 'id' && !/^\d{1,15}$/.test(m[i + 1])) throw HttpError.requisicaoInvalida('Identificador inválido.');
        params[nome] = m[i + 1];
      });
      return { rota, params };
    }
    if (caminhoExiste) throw new HttpError(405, 'Método não permitido.');
    return null;
  }

  static async lerCorpo(req) {
    if (req.method === 'GET' || req.method === 'DELETE') return {};
    // A API só aceita JSON: evita que formulários de outros sites (CSRF "simples") cheguem aqui
    const tipo = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (tipo !== 'application/json') throw new HttpError(415, 'Envie os dados como application/json.');
    const partes = [];
    let tamanho = 0;
    for await (const parte of req) {
      tamanho += parte.length;
      if (tamanho > LIMITE_CORPO) throw new HttpError(413, 'Requisição muito grande.');
      partes.push(parte);
    }
    if (!tamanho) return {};
    let corpo;
    try {
      corpo = JSON.parse(Buffer.concat(partes).toString('utf8'));
    } catch {
      throw HttpError.requisicaoInvalida('JSON inválido.');
    }
    // Só objetos: "null", números e listas faziam o servidor responder 500 (achado da revisão de segurança)
    if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) {
      throw HttpError.requisicaoInvalida('O corpo da requisição deve ser um objeto JSON.');
    }
    return corpo;
  }
}
