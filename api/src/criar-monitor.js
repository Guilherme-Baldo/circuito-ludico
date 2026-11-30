// Cria um monitor com senha própria (para uso real, sem o login de demonstração).
// Uso: npm run criar-monitor -- "Nome do Monitor" email@exemplo.com "senha com 8+ caracteres"
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Database } from './db/Database.js';
import { MonitorRepository } from './repositories/repositories.js';
import { AuthService } from './services/AuthService.js';

const [nome, email, senha] = process.argv.slice(2);
if (!nome || !email || !senha) {
  console.error('Uso: npm run criar-monitor -- "Nome" email@exemplo.com "senha"');
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
  console.error('E-mail inválido.');
  process.exit(1);
}

const aqui = dirname(fileURLToPath(import.meta.url));
const db = new Database(join(process.env.CL_DADOS ?? join(aqui, '..', 'data'), 'circuito-ludico.db'));
const monitores = new MonitorRepository(db);
try {
  if (monitores.buscarPorEmail(email.toLowerCase())) throw new Error('Já existe um monitor com esse e-mail.');
  const m = monitores.criar({ nome, email: email.toLowerCase(), senhaHash: AuthService.gerarHash(senha) });
  console.log(`Monitor criado: ${m.nome} <${m.email}>`);
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
} finally {
  db.fechar();
}
