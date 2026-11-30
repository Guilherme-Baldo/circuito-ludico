# Segurança – análise de ameaças e controles

Revisão feita em 30/11/2026, depois da avaliação do professor. Método:

1. Listar o que precisa ser protegido.
2. Percorrer as 10 categorias do **OWASP Top 10 (2021)** e perguntar "isto pode acontecer aqui?".
3. **Atacar a API de verdade** com requisições maliciosas (curl) para encontrar falhas.
4. Corrigir cada falha e escrever um teste automático que repete o ataque (`api/test/seguranca.test.js`),
   para que a falha não volte.

## O que protegemos

| Ativo | Por que importa |
| --- | --- |
| Dados das crianças | Mesmo sendo só apelidos, são dados de menores (LGPD, art. 14) |
| Conta do monitor | Quem entra pode apagar participantes e alterar resultados |
| Resultados e relatórios | São usados pela coordenação do ELLP para avaliar o projeto |
| Computador do laboratório | O servidor roda nele; uma falha não pode expor o resto da máquina |

## Falhas encontradas na revisão (todas corrigidas)

| # | Falha encontrada | Como foi achada | Correção | Teste que garante |
| --- | --- | --- | --- | --- |
| S1 | Corpo JSON `null`, lista ou número derrubava a rota com erro 500 | `curl -d 'null'` no login | Router só aceita objeto JSON | "corpo que não é objeto JSON dá 400" |
| S2 | URL malformada (`/%E0%A4%A`) gerava erro 500 | `curl` com URL inválida | `decodeURIComponent` protegido, responde 404 | "URL malformada dá 404" |
| S3 | Login sem limite: 20 senhas erradas seguidas, todas aceitas para tentar | laço de 20 `curl` | Bloqueio por conta (5 erros/15 min) e por IP (20 erros/15 min) | "força bruta…" (2 testes) |
| S4 | Nenhum cabeçalho de segurança (CSP, anti-iframe) | `curl -I` | CSP restritiva, `X-Frame-Options`, `Referrer-Policy`, `nosniff`, `no-store` | "cabeçalhos de segurança" (2 testes) |
| S5 | API aceitava `text/plain` e formulários: abre caminho para CSRF simples | `curl` com outro Content-Type | Só aceita `application/json` (415 nos outros) | "só aceita application/json" |
| S6 | `"acertou": "false"` (texto) era gravado como acerto | leitura do código: `Boolean("false") === true` | Validação estrita de booleano | "valores fora da faixa ou do tipo certo…" |
| S7 | Data `2026-02-30` era aceita | teste com datas inexistentes | Validação confere se a data existe no calendário | "data que não existe…" |
| S8 | Servidor escutava em todas as interfaces de rede | leitura do `server.js` | Escuta só em 127.0.0.1 por padrão (`HOST=0.0.0.0` para liberar) | – (configuração) |
| S9 | Login de demonstração sempre ativo | leitura do `seed.js` | `CL_SEM_DEMO=1` desliga; `npm run criar-monitor` cria contas reais | – (configuração) |
| S10 | Firmware: o resto de uma linha serial longa demais virava um comando | teste do firmware | Descarta a linha inteira e avisa com evento de erro | `firmware/teste`: "linha longa demais…" |

## OWASP Top 10 aplicado ao projeto

| Categoria OWASP | Risco no Circuito Lúdico | Controle implementado |
| --- | --- | --- |
| A01 Quebra de controle de acesso | Monitor ver ou alterar oficina de outro | Toda rota confere o dono da oficina; responde 404 para não revelar que o id existe. 6 testes cobrem leitura, cadastro, exclusão, ranking, CSV e tentativas |
| A02 Falhas de criptografia | Senhas vazadas ou tokens forjados | Senhas com **scrypt** + sal aleatório; token assinado com **HMAC-SHA256**; segredo de 32+ caracteres em arquivo com permissão 600; comparação em tempo constante |
| A03 Injeção | SQL injection, XSS | 100% das consultas são **parametrizadas** (`prepare(...).run(?)`); apelido só aceita letras, números, espaço, `_` e `-`; React escapa o texto; CSP bloqueia scripts de fora |
| A04 Design inseguro | Coletar dados pessoais de crianças | Só **apelido e faixa etária**; bloqueio de e-mail e números longos no apelido |
| A05 Configuração insegura | Mensagens de erro internas, servidor exposto | Erros 500 genéricos (detalhe só no log); escuta em 127.0.0.1; cabeçalhos de segurança; demo desligável |
| A06 Componentes vulneráveis | Bibliotecas com falhas conhecidas | API com **zero dependências** externas; frontend só com React e esbuild |
| A07 Falhas de autenticação | Força bruta, enumeração de contas | Limite de tentativas; mesma mensagem e mesmo tempo de resposta para e-mail inexistente e senha errada; senha mínima de 8 caracteres; token expira em 12 h |
| A08 Integridade de software | Código quebrado chegar ao repositório | Integração contínua (GitHub Actions) roda todos os testes a cada push |
| A09 Registro e monitoramento | Ataque passar despercebido | Log `[seguranca]` de cada login recusado ou bloqueado, com IP e horário (nunca a senha) |
| A10 SSRF | Servidor ser usado para acessar outros endereços | Não se aplica: o servidor não faz requisições para fora |

## Validação de entradas

Tudo o que chega do cliente passa por `api/src/lib/validacao.js`:

| Campo | Regra |
| --- | --- |
| ids de rota e de corpo | inteiro positivo; a rota recusa qualquer coisa que não seja só dígitos |
| data | `AAAA-MM-DD` e precisa existir no calendário |
| local, turma | texto de 1 a 120 / 60 caracteres, sem caracteres de controle |
| apelido | 2 a 20 caracteres, só letras, números, espaço, `_`, `-`; sem 5+ dígitos seguidos |
| faixa etária | uma de `10-12`, `13-14`, `15-16` |
| pontos | inteiro de 0 a 1000 |
| acertou | `true` ou `false` (booleano de verdade) |
| duração | inteiro de 0 a 3.600.000 ms |
| valor medido | número real de 0 a 10 MΩ, opcional |
| corpo | objeto JSON, no máximo 64 KB, `Content-Type: application/json` |

No hardware, o firmware limita cada linha serial a 63 caracteres e a plataforma ignora linhas acima de 512
caracteres ou que não sigam o formato `{"evt": ...}`.

## Limitações conhecidas (riscos aceitos)

- **Sem HTTPS.** O sistema roda em `localhost`, no próprio notebook da oficina; para uso em rede seria preciso
  um proxy com HTTPS.
- **Bloqueio de login em memória.** Reiniciar o servidor zera os contadores. Aceitável para um servidor único.
- **Token no `localStorage`.** Um XSS poderia lê-lo; o risco é reduzido pela validação do apelido, pelo escape
  automático do React e pela CSP sem scripts externos.
- **Sem logout no servidor.** O token vale até expirar (12 h); "Sair" apaga o token do navegador.

## Como rodar os testes de segurança

```bash
cd api
npm test                 # inclui test/seguranca.test.js
npm run test:cobertura   # mostra quanto do código os testes exercitam
```
