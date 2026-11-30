import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { criarApp } from './app.js';
import { MONITOR_DEMO } from './db/seed.js';

const aqui = dirname(fileURLToPath(import.meta.url));
const pastaDados = process.env.CL_DADOS ?? join(aqui, '..', 'data');
const porta = Number(process.env.PORT ?? 3000);

// Segredo do HMAC: gerado uma vez e guardado, para os logins sobreviverem a reinícios.
mkdirSync(pastaDados, { recursive: true });
const arquivoSegredo = join(pastaDados, '.segredo');
if (!existsSync(arquivoSegredo)) writeFileSync(arquivoSegredo, randomBytes(32).toString('hex'), { mode: 0o600 });
const segredo = process.env.CL_SEGREDO ?? readFileSync(arquivoSegredo, 'utf8').trim();

const comDemo = process.env.CL_SEM_DEMO !== '1';
const { servidor } = criarApp({
  arquivoDb: join(pastaDados, 'circuito-ludico.db'),
  segredo,
  pastaWeb: join(aqui, '..', '..', 'web', 'dist'),
  comDemo,
});

// Por padrão só aceita conexões do próprio computador; para usar em rede: HOST=0.0.0.0
const host = process.env.HOST ?? '127.0.0.1';
servidor.listen(porta, host, () => {
  console.log(`Circuito Lúdico rodando em http://localhost:${porta}`);
  if (comDemo) {
    console.log(`Login de demonstração: ${MONITOR_DEMO.email} / ${MONITOR_DEMO.senha}`);
    console.log('Em uso real, crie um monitor com "npm run criar-monitor" e inicie com CL_SEM_DEMO=1.');
  }
});
