// Importa a planilha do clube (todas as abas) direto no banco, pelo terminal.
// Uso: DATABASE_URL=... npm run importar-planilha -- caminho/da/planilha.xlsx 2026 email-do-admin
// Faz o mesmo que a tela "Importar": substitui os meses que já existirem.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import readXlsxFile from "read-excel-file/node";
import { abasParaGravar, detectarFolha } from "../src/lib/folha/arquivo";
import { resumoMes } from "../src/lib/folha/planilha";
import { gravarFolha } from "../src/server/folha/importar";
import { encerrarPool, one } from "../src/server/db";
import type { Usuario } from "../src/server/auth";

const [arquivo, anoTxt, email] = process.argv.slice(2);
const ano = Number(anoTxt);
if (!arquivo || !Number.isInteger(ano) || !email) throw new Error("Uso: npm run importar-planilha -- planilha.xlsx 2026 email-do-admin");

const buf = readFileSync(arquivo);
const abas = (await readXlsxFile(buf)).map((a) => ({ nome: a.sheet, linhas: a.data as unknown[][] }));
const folha = detectarFolha(abas);
if (!folha) throw new Error("Não parece a planilha de folha do clube.");

const u = await one<Usuario>("SELECT id, email, nome, perfil, trocar_senha FROM usuarios WHERE email = $1 AND ativo AND perfil IN ('admin','financeiro')", [email.toLowerCase()]);
if (!u) throw new Error(`Usuário ${email} não encontrado, inativo ou sem permissão de edição.`);

const r = await gravarFolha(u, {
  arquivo: basename(arquivo), sha256: createHash("sha256").update(buf).digest("hex"), ano,
  meses: folha.meses, plano: folha.plano?.itens ?? null, bicho: folha.bicho.length ? folha.bicho : null, abas: abasParaGravar(abas),
});
for (const m of folha.meses) {
  const s = resumoMes(m);
  console.log(`${m.aba.padEnd(10)} custo ${s.liquido.toFixed(2).padStart(12)} | entradas ${s.entradas.toFixed(2).padStart(11)} | ${m.avisos.length} aviso(s)`);
}
console.log(`Importado: ${r.meses} mês(es), ${r.plano} linha(s) do planejamento, ${r.abas} aba(s) guardada(s).`);
await encerrarPool();
