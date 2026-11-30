# Processo de desenvolvimento

## 1. Método

O projeto segue um **modelo incremental**: o produto cresce em partes que funcionam sozinhas. Cada incremento
passa pelo mesmo ciclo:

1. **Planejar:** abrir uma *issue* no GitHub com o objetivo e o critério de pronto.
2. **Implementar:** num *branch* próprio, sem mexer no `main`.
3. **Testar:** escrever ou ampliar os testes automáticos e rodar todos.
4. **Revisar:** abrir um *pull request*, conferir as mudanças e o resultado do CI (GitHub Actions).
5. **Integrar:** só depois de tudo verde, juntar ao `main`.

**Definição de pronto** de qualquer etapa:

- todos os testes passando, localmente e no CI;
- nenhum erro no console do navegador;
- validação de entradas e controle de acesso nas rotas novas;
- README e documentos atualizados.

## 2. Linha do tempo

| Data | Etapa | O que foi feito | Evidência |
| --- | --- | --- | --- |
| 26/11/2026 | Proposta e planejamento | Escolha do ELLP, requisitos RF01–RF11, cálculos dos circuitos, cronograma | PDFs entregues |
| 26/11/2026 | Incremento 1: base | API, banco, firmware, plataforma web e kit simulado | Commit "Add files via upload" |
| 26/11/2026 | Verificação inicial | Testes unitários, de integração, firmware no PC e fluxo no navegador; problemas P1 a P4 corrigidos | Seção 5 |
| 30/11/2026 | Avaliação do professor | Crítica: faltavam método, etapas, testes, segurança e validação | – |
| 30/11/2026 | Incremento 2: segurança | Revisão OWASP com ataques reais; falhas S1 a S10 corrigidas | PR "Segurança", `docs/seguranca.md` |
| 30/11/2026 | Incremento 3: testes e CI | Testes de segurança, kit simulado, firmware ampliado, cobertura, GitHub Actions | PR "Testes e CI" |
| 30/11/2026 | Incremento 4: processo e validação | Este documento, plano de validação, rastreabilidade | PR "Documentação" |

As entregas foram feitas fora das datas originais do cronograma, com autorização do professor.

## 3. Uso de inteligência artificial

**Ferramenta:** Claude (Anthropic), assistente de IA.

**Como foi usada:**

- A IA gerou os rascunhos dos documentos e a maior parte do código, a partir dos requisitos do planejamento.
- O aluno aprovou as decisões de projeto (projeto de extensão, produto, tecnologias), executou e testou o
  sistema no próprio computador, publicou o repositório, gravou os vídeos e apresentou o projeto.
- Depois da crítica do professor, a revisão de qualidade foi feita em etapas. Cada falha foi primeiro
  **reproduzida** (com `curl` ou com um teste que falhava) e só depois corrigida, com um teste que impede a
  volta do problema.

**O que isso mostrou:** o código gerado por IA funcionava no caminho feliz, mas tinha falhas reais que só
apareceram com testes e revisão crítica: erro 500 com entradas inesperadas, login sem limite de tentativas,
datas impossíveis aceitas, `"false"` gravado como acerto, um bug na leitura serial do firmware (S1 a S10) e uma
tela que mostrava o resistor errado por um instante (P1). Por isso, nenhum trecho gerado foi considerado pronto
sem teste.

## 4. Rastreabilidade: requisito → código → teste

| Requisito | Onde está implementado | Teste que comprova |
| --- | --- | --- |
| RF01 Login do monitor | `api/src/services/AuthService.js` | `api.test.js` (login); `seguranca.test.js` (5 testes de autenticação) |
| RF02 Cadastro de oficinas | `OficinaService.criar`, `Painel.jsx` | `api.test.js` (fluxo completo); `seguranca.test.js` (data inexistente) |
| RF03 Participantes por apelido | `OficinaService.adicionarParticipante`, `Oficina.jsx` | `api.test.js` (repetido, e-mail); `seguranca.test.js` (SQL, XSS) |
| RF04 Conexão com o kit | `KitSerial.js`, `KitSimulado.js`, `ConectarKit.jsx` | `kitSimulado.test.js`; fluxo no navegador. **KitSerial ainda sem teste com hardware real** |
| RF05 Genius de cores | `circuito_ludico.ino` (`passoGenius`), `KitSimulado.js` | firmware (6 verificações); `kitSimulado.test.js` (4 testes); navegador |
| RF06 Qual é o resistor? | `circuito_ludico.ino` (`medir`, `e12MaisProximo`), `algoritmos.js` | firmware (8 verificações); `algoritmos.test.js`; navegador |
| RF07 Monte o circuito | `algoritmos.js` (`enumerarMontagens`), `Montagem.jsx` | `algoritmos.test.js` (associações); navegador |
| RF08 Registro de tentativas | `TentativaService.registrar` | `api.test.js`; `seguranca.test.js` (valores inválidos, acesso alheio) |
| RF09 Ranking | `TentativaService.ranking`, `lib/ordenacao.js` | `api.test.js` (ordem e empate, merge sort estável) |
| RF10 Relatório e CSV | `TentativaService.relatorio` e `relatorioCsv` | `api.test.js` (CSV); `seguranca.test.js` (CSV de outro monitor) |
| RF11 Calibração | `circuito_ludico.ino` (`calibrar`), `KitSimulado.calibrar` | firmware (2 verificações); `kitSimulado.test.js` (2 testes) |

## 5. Registro de problemas encontrados

| # | Data | Problema | Como foi encontrado | Correção |
| --- | --- | --- | --- | --- |
| P1 | 26/11 | Tela "Qual é o resistor?" mostrava um resistor de 1 kΩ por um instante antes do sorteio | Teste no navegador respondeu certo e foi marcado como erro | O resistor só é desenhado depois do sorteio |
| P2 | 26/11 | Horários do relatório gravados em UTC (3 h adiantados) | Conferência do CSV | Banco grava no horário local |
| P3 | 26/11 | `terminar()` usada antes de ser declarada no firmware | Compilação do teste com g++ | Declaração antecipada |
| P4 | 26/11 | `node --test test/` não roda no Node 22 | Execução dos testes | Script passou a usar `test/*.test.js` |
| S1–S10 | 30/11 | Falhas de segurança e de validação | Revisão OWASP e ataques com `curl` | Ver `docs/seguranca.md` |

## 6. Métricas antes e depois da revisão

| Indicador | 26/11 (antes) | 30/11 (depois) |
| --- | --- | --- |
| Testes da API | 5 | 25 (5 de integração + 20 de segurança) |
| Testes da plataforma | 6 | 15 (6 de algoritmos + 9 do kit simulado) |
| Verificações do firmware | 1 cenário, sem falhar o build | 21 verificações, com AddressSanitizer |
| Cobertura da API | não medida | 98,5% das linhas, 90,3% dos desvios |
| Integração contínua | não havia | 5 jobs no GitHub Actions |
| Falhas de segurança conhecidas e abertas | 10 (S1–S10, ainda não identificadas) | 0; 4 riscos aceitos e documentados |

## 7. Próximas etapas

1. Simular o circuito completo no Tinkercad e preencher a coluna "Simulado" do plano de validação.
2. Montar o kit físico, medir com multímetro e testar o `KitSerial` com o Arduino real.
3. Validar com um monitor e um grupo de crianças do ELLP (roteiro em `docs/plano-de-validacao.md`).
