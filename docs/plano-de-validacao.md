# Plano de verificação e validação

- **Verificação:** o produto foi construído certo? (testes automáticos, cálculo × simulação × medição)
- **Validação:** foi construído o produto certo? (atende às crianças, aos monitores e à coordenação do ELLP?)

## 1. Verificação do software – situação em 30/11/2026

| Nível | O que cobre | Ferramenta | Resultado |
| --- | --- | --- | --- |
| Unitário | Algoritmos: escada de botões, ohmímetro, busca E12, código de cores, associações | node:test | 6 testes aprovados |
| Unitário | Kit simulado: ohmímetro, calibração, Genius, parar, comandos inválidos | node:test + relógio simulado | 9 testes aprovados |
| Unitário | Firmware do Arduino (mesmo arquivo `.ino`) sobre um mock da placa | g++ com AddressSanitizer | 21 verificações aprovadas |
| Integração | API completa: login, oficinas, participantes, tentativas, ranking, CSV | node:test + servidor real | 5 testes aprovados |
| Segurança | Força bruta, tokens forjados, acesso a dados alheios, injeção, XSS, entradas inválidas | node:test | 20 testes aprovados |
| Ponta a ponta | Fluxo do monitor e das crianças no navegador, sem erros no console | Playwright | Aprovado |
| Cobertura | Parte do código da API exercitada pelos testes | node --experimental-test-coverage | 98,5% das linhas, 90,3% dos desvios |

Todos rodam automaticamente no GitHub Actions a cada push (`.github/workflows/ci.yml`).

## 2. Verificação do hardware – cálculo × simulação × medição

Critério de aceitação: diferença de no máximo **5%** entre o valor calculado e o medido (tolerância dos
resistores comuns), e o firmware classificando **100%** dos apertos de botão corretamente.

**Como preencher a coluna "Simulado":** montar o circuito no [Tinkercad Circuits](https://www.tinkercad.com/circuits)
seguindo `docs/manual-de-montagem.md`, colar o firmware e medir com o multímetro virtual.
**Coluna "Medido":** mesmo procedimento no kit físico, com multímetro.

| Grandeza | Calculado | Simulado (Tinkercad) | Medido (kit físico) | Desvio | Aceito? |
| --- | --- | --- | --- | --- | --- |
| Corrente no LED vermelho | 13,6 mA | | | | |
| Corrente no LED azul | 9,1 mA | | | | |
| Tensão no A0, botão vermelho | 0,00 V | | | | |
| Tensão no A0, botão amarelo (2,2 kΩ) | 0,90 V | | | | |
| Tensão no A0, botão verde (4,7 kΩ) | 1,60 V | | | | |
| Tensão no A0, botão azul (10 kΩ) | 2,50 V | | | | |
| Tensão no A0, nenhum botão | 5,00 V | | | | |
| Ohmímetro com 1 kΩ | 1.000 Ω | | | | |
| Ohmímetro com 4,7 kΩ | 4.700 Ω | | | | |
| Ohmímetro com 47 kΩ | 47.000 Ω | | | | |
| Paralelo 10 kΩ ∥ 10 kΩ | 5.000 Ω | | | | |
| Série 1 kΩ + 4,7 kΩ | 5.700 Ω | | | | |

Situação: os valores calculados foram conferidos pelo firmware rodando sobre o mock da placa (todos dentro de
0,32%). As colunas de simulação e medição ficam para a próxima etapa, porque o kit físico ainda não foi montado.

## 3. Validação com os usuários (próxima etapa)

Roteiro para aplicar com um monitor do ELLP e um grupo pequeno de crianças:

| Pergunta de validação | Como observar | Meta |
| --- | --- | --- |
| A criança entende o desafio sem ajuda? | Contar quantas vezes ela pede explicação | No máximo 1 pedido por desafio |
| Os desafios prendem a atenção? | Tempo jogando e pedidos de "de novo" | Pelo menos 2 rodadas por criança |
| O monitor ganha tempo? | Comparar com a correção manual | Menos tempo por criança |
| O relatório serve à coordenação? | Mostrar o CSV para a coordenação | Coordenação considera útil |
| Os textos são claros para 10 a 16 anos? | Pedir que a criança explique com as próprias palavras | Explica corretamente |

Resultados e ajustes devem ser registrados em `docs/processo-de-desenvolvimento.md`.
