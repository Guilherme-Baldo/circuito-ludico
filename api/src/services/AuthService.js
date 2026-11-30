import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { HttpError } from '../http/HttpError.js';
import { RateLimiter } from '../http/RateLimiter.js';

const VALIDADE_TOKEN_MS = 12 * 60 * 60 * 1000; // 12 h: cobre uma oficina inteira
const SENHA_MINIMA = 8;

// Hash de uma senha qualquer: usado quando o e-mail não existe, para o tempo de
// resposta ser o mesmo e não revelar quais e-mails estão cadastrados.
const HASH_FICTICIO = `${'0'.repeat(32)}:${scryptSync('senha-ficticia', '0'.repeat(32), 32).toString('hex')}`;

/**
 * Login dos monitores. Senhas guardadas com scrypt + sal; sessão em token
 * assinado com HMAC-SHA256 (mesma ideia de um JWT, sem biblioteca externa).
 *
 * Proteções contra força bruta:
 *   - 5 senhas erradas para o mesmo e-mail e IP em 15 min bloqueiam esse par;
 *   - 20 erros vindos do mesmo IP em 15 min bloqueiam o IP.
 */
export class AuthService {
  /**
   * @param {import('../repositories/repositories.js').MonitorRepository} monitores
   * @param {string} segredo chave do HMAC (mínimo de 32 caracteres)
   * @param {{ agora?: () => number }} [opcoes] relógio controlável nos testes
   */
  constructor(monitores, segredo, { agora = () => Date.now() } = {}) {
    if (typeof segredo !== 'string' || segredo.length < 32) {
      throw new Error('O segredo do token precisa ter pelo menos 32 caracteres.');
    }
    this.monitores = monitores;
    this.segredo = segredo;
    this.agora = agora;
    this.limitePorConta = new RateLimiter({ maxFalhas: 5, janelaMs: 15 * 60_000, agora });
    this.limitePorIp = new RateLimiter({ maxFalhas: 20, janelaMs: 15 * 60_000, agora });
  }

  static gerarHash(senha) {
    if (typeof senha !== 'string' || senha.length < SENHA_MINIMA) {
      throw new Error(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`);
    }
    const sal = randomBytes(16).toString('hex');
    const hash = scryptSync(senha, sal, 32).toString('hex');
    return `${sal}:${hash}`;
  }

  static conferirSenha(senha, armazenado) {
    const [sal, hash] = armazenado.split(':');
    const calculado = scryptSync(senha, sal, 32);
    return timingSafeEqual(calculado, Buffer.from(hash, 'hex'));
  }

  login(email, senha, ip = 'desconhecido') {
    if (typeof email !== 'string' || typeof senha !== 'string' || !email || !senha) {
      throw HttpError.requisicaoInvalida('Informe e-mail e senha.');
    }
    if (email.length > 254 || senha.length > 200) throw HttpError.requisicaoInvalida('E-mail ou senha longos demais.');

    const emailNormal = email.trim().toLowerCase();
    const chaveConta = `${ip}|${emailNormal}`;
    const espera = Math.max(this.limitePorConta.segundosBloqueado(chaveConta), this.limitePorIp.segundosBloqueado(ip));
    if (espera > 0) {
      throw new HttpError(429, `Muitas tentativas erradas. Tente de novo em ${Math.ceil(espera / 60)} min.`);
    }

    const monitor = this.monitores.buscarPorEmail(emailNormal);
    const senhaOk = AuthService.conferirSenha(senha, monitor?.senhaHash ?? HASH_FICTICIO) && Boolean(monitor);
    if (!senhaOk) {
      this.limitePorConta.registrarFalha(chaveConta);
      this.limitePorIp.registrarFalha(ip);
      throw HttpError.naoAutorizado('E-mail ou senha incorretos.');
    }

    this.limitePorConta.limpar(chaveConta);
    return { token: this.emitirToken(monitor.id), monitor: { id: monitor.id, nome: monitor.nome, email: monitor.email } };
  }

  emitirToken(monitorId) {
    const agora = this.agora();
    const corpo = Buffer.from(JSON.stringify({ sub: monitorId, iat: agora, exp: agora + VALIDADE_TOKEN_MS })).toString('base64url');
    return `${corpo}.${this.assinar(corpo)}`;
  }

  /** Devolve o monitor dono do token ou lança 401. */
  validarToken(token) {
    if (typeof token !== 'string' || token.length > 1000) throw HttpError.naoAutorizado();
    const [corpo, assinatura, sobra] = token.split('.');
    if (!corpo || !assinatura || sobra !== undefined) throw HttpError.naoAutorizado();

    // 1º confere a assinatura (comparação em tempo constante); só depois lê o conteúdo
    const esperada = Buffer.from(this.assinar(corpo));
    const recebida = Buffer.from(assinatura);
    if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) throw HttpError.naoAutorizado();

    let dados;
    try {
      dados = JSON.parse(Buffer.from(corpo, 'base64url').toString());
    } catch {
      throw HttpError.naoAutorizado();
    }
    if (!Number.isInteger(dados?.sub) || typeof dados.exp !== 'number') throw HttpError.naoAutorizado();
    if (this.agora() > dados.exp) throw HttpError.naoAutorizado('Sessão expirada. Faça login novamente.');

    const monitor = this.monitores.buscarPorId(dados.sub);
    if (!monitor) throw HttpError.naoAutorizado();
    return monitor;
  }

  assinar(corpo) {
    return createHmac('sha256', this.segredo).update(corpo).digest('base64url');
  }
}
