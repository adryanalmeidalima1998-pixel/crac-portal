export const POSICOES_ELENCO = [
  "Goleiro", "Zagueiro", "Lateral Direito", "Lateral Esquerdo", "Volante", "Médio", "Meia Ofensivo",
  "Extremo Direito", "Extremo Esquerdo", "Centroavante", "Atacante",
] as const;

export function posicaoElenco(valor: string | null | undefined) {
  const nome = typeof valor === "string" ? valor.trim() : "";
  if (!nome) return null;
  const chave = nome.toLowerCase();
  if (chave === "meia" || chave === "meia ofensivo") return "Meia Ofensivo";
  if (chave === "medio" || chave === "médio") return "Médio";
  return nome;
}
