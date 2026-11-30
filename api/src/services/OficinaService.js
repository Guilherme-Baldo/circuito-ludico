import { HttpError } from '../http/HttpError.js';
import * as validar from '../lib/validacao.js';

export const FAIXAS_ETARIAS = ['10-12', '13-14', '15-16'];

/** Regras de negócio de oficinas e participantes. */
export class OficinaService {
  constructor(oficinas, participantes) {
    this.oficinas = oficinas;
    this.participantes = participantes;
  }

  listar(monitorId) {
    return this.oficinas.listarPorMonitor(monitorId);
  }

  criar(monitorId, { data, local, turma } = {}) {
    return this.oficinas.criar({
      data: validar.data(data),
      local: validar.texto(local, { nome: 'o local', min: 2, max: 120 }),
      turma: validar.texto(turma, { nome: 'a turma', min: 1, max: 60 }),
      monitorId,
    });
  }

  /**
   * Busca a oficina garantindo que pertence ao monitor logado.
   * Oficina de outro monitor responde 404 (e não 403) para não revelar que o id existe.
   */
  buscar(oficinaId, monitorId) {
    const oficina = this.oficinas.buscarPorId(validar.id(oficinaId, 'Oficina'));
    if (!oficina || oficina.monitorId !== monitorId) throw HttpError.naoEncontrado('Oficina não encontrada.');
    return oficina;
  }

  listarParticipantes(oficinaId, monitorId) {
    const oficina = this.buscar(oficinaId, monitorId);
    return this.participantes.listarPorOficina(oficina.id);
  }

  adicionarParticipante(oficinaId, monitorId, { apelido, faixaEtaria } = {}) {
    const oficina = this.buscar(oficinaId, monitorId);
    const nome = validar.texto(apelido, { nome: 'o apelido', min: 2, max: 20 });
    // Só letras, números, espaço, _ ou -: bloqueia e-mails, HTML e símbolos (LGPD e XSS).
    if (!/^[\p{L}\p{N} _-]+$/u.test(nome)) {
      throw HttpError.requisicaoInvalida('Apelido deve ter de 2 a 20 letras ou números.');
    }
    if (/\d{5,}/.test(nome)) throw HttpError.requisicaoInvalida('Não use números de documentos ou telefone no apelido.');
    validar.umDe(faixaEtaria, FAIXAS_ETARIAS, 'Faixa etária');
    if (this.participantes.buscarPorApelido(oficina.id, nome)) {
      throw HttpError.conflito('Já existe alguém com esse apelido nesta oficina.');
    }
    return this.participantes.criar({ apelido: nome, faixaEtaria, oficinaId: oficina.id });
  }

  removerParticipante(participanteId, monitorId) {
    const participante = this.participantes.buscarPorId(validar.id(participanteId, 'Participante'));
    if (!participante) throw HttpError.naoEncontrado('Participante não encontrado.');
    this.buscar(participante.oficinaId, monitorId);
    this.participantes.remover(participante.id);
  }
}
