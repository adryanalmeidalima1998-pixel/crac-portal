// Cria o primeiro administrador. Uso: DATABASE_URL=... npm run create-admin -- email "Nome"
// A senha provisória aparece só no terminal; no primeiro acesso o sistema pede a troca.
import pg from "pg";
import { generateTempPassword, hashPassword } from "../src/lib/password";

const [email, nome] = process.argv.slice(2);
if (!email || !nome) throw new Error('Uso: npm run create-admin -- email@exemplo.com "Nome"');
const senha = generateTempPassword();
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query(
  "INSERT INTO usuarios (email, nome, senha_hash, perfil) VALUES ($1, $2, $3, 'admin') ON CONFLICT (email) DO UPDATE SET senha_hash = EXCLUDED.senha_hash, trocar_senha = true",
  [email.toLowerCase(), nome, await hashPassword(senha)],
);
await client.end();
console.log(`Administrador ${email} pronto. Senha provisória: ${senha}`);
