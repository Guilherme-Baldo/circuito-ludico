/**
 * Limitador de tentativas (proteção contra força bruta no login).
 *
 * Conta as falhas de cada chave (ex.: "ip|email") numa janela de tempo.
 * Ao atingir o máximo, a chave fica bloqueada até a janela da primeira falha expirar.
 * Guardado em memória: suficiente para um servidor único rodando no laboratório.
 */
export class RateLimiter {
  /**
   * @param {{ maxFalhas: number, janelaMs: number, agora?: () => number }} opcoes
   *   `agora` permite controlar o relógio nos testes.
   */
  constructor({ maxFalhas, janelaMs, agora = () => Date.now() }) {
    this.maxFalhas = maxFalhas;
    this.janelaMs = janelaMs;
    this.agora = agora;
    this.falhas = new Map(); // chave -> [instantes das falhas]
  }

  /** Falhas ainda dentro da janela (descarta as antigas). */
  recentes(chave) {
    const limite = this.agora() - this.janelaMs;
    const lista = (this.falhas.get(chave) ?? []).filter((t) => t > limite);
    if (lista.length) this.falhas.set(chave, lista);
    else this.falhas.delete(chave);
    return lista;
  }

  /** Segundos até liberar, ou 0 se a chave não está bloqueada. */
  segundosBloqueado(chave) {
    const lista = this.recentes(chave);
    if (lista.length < this.maxFalhas) return 0;
    return Math.ceil((lista[0] + this.janelaMs - this.agora()) / 1000);
  }

  registrarFalha(chave) {
    const lista = this.recentes(chave);
    lista.push(this.agora());
    this.falhas.set(chave, lista);
  }

  limpar(chave) {
    this.falhas.delete(chave);
  }
}
