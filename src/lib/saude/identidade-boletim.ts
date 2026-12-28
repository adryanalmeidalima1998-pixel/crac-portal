import { roleOf } from "@/lib/futebol/campograma";
import { normName } from "@/lib/fisiologia/nomes";
import type { AtletaBoletim, Registro } from "./boletim";

const partes = (nome: string) => normName(nome).replace(/\bJR\b/g,"JUNIOR").split(" ")
  .filter(p => !["DA","DE","DO","DAS","DOS","E"].includes(p));

function setor(posicao: string | null) {
  const { role } = roleOf(posicao);
  if (role === "MED") return "VOL";
  if (role === "EXT") return "CA";
  return role;
}

// Somente para orientar a revisão. Não desempatar por eliminação, nem por posição sozinha.
export function sugestoesBoletim(registros: Registro[], elenco: AtletaBoletim[]) {
  const jogadores = elenco.map(a => ({ a, palavras: partes(a.nome), grupo: setor(a.posicao) }));
  const sugestoes = new Map<string,AtletaBoletim>();
  const repetidos = new Set<number>();
  for (const r of registros) {
    const nome = partes(r.nome), grupo = setor(r.clinica.posicao);
    if (!grupo) continue;
    const candidatos = jogadores.filter(({ palavras, grupo: g }) => {
      if (grupo !== g || palavras.length < 2 || palavras[0] !== nome[0]) return false;
      let i = 0;
      for (const parte of nome) if (parte === palavras[i]) i++;
      return i === palavras.length;
    });
    for (const {a} of candidatos) {
      if (repetidos.has(a.id) || candidatos.length > 1) {
        for (const [k,s] of sugestoes) if (s.id === a.id) sugestoes.delete(k);
      } else sugestoes.set(normName(r.nome), a);
      repetidos.add(a.id);
    }
  }
  return sugestoes;
}
