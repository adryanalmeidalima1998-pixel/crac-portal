/**
 * Maturação somática: cálculos copiados de guarani-corpo-tecnico/app/fisiologia/maturacao/page.js
 * (Mirwald, Baxter-Jones, Bailey e Beunen, 2002: maturity offset / distância do PVC), com tipos.
 */
export type Sexo = "Masculino" | "Feminino";

export function idadeDecimal(nascimento: string, avaliacao: string): number | null {
  const b = new Date(`${nascimento}T00:00:00Z`), a = new Date(`${avaliacao}T00:00:00Z`);
  if (isNaN(+b) || isNaN(+a)) return null;
  const dias = (+a - +b) / 86400000;
  return dias > 0 ? dias / 365.25 : null;
}

/** Sinais canônicos validados na literatura (os mesmos do Guarani). */
export function maturityOffset(p: { sexo: Sexo; idade: number; estatura: number; peso: number; alturaSentado: number; comprimentoPernas: number }): number | null {
  const { idade: I, estatura: E, peso: P, alturaSentado: AS, comprimentoPernas: CP } = p;
  if (![CP, AS, I, P, E].every(Number.isFinite) || E <= 0) return null;
  const whr = (P / E) * 100;
  if (p.sexo === "Feminino") return -9.376 + 0.0001882 * (CP * AS) + 0.0022 * (I * CP) + 0.005841 * (I * AS) - 0.002658 * (I * P) + 0.07693 * whr;
  return -9.236 + 0.0002708 * (CP * AS) - 0.001663 * (I * CP) + 0.007216 * (I * AS) + 0.02292 * whr;
}
export const estadoMaturacional = (dpvc: number) => (dpvc < -1 ? "PRÉ-PVC" : dpvc > 1 ? "PÓS-PVC" : "PVC");
export function timingMaturacional(sexo: Sexo, idadePVC: number) {
  if (sexo === "Feminino") return idadePVC < 11.3 ? "AVANÇADA" : idadePVC > 12.7 ? "ATRASADA" : "NORMOMATURA";
  return idadePVC < 12.9 ? "AVANÇADO" : idadePVC > 14.7 ? "ATRASADO" : "NORMOMATURO";
}

/** Avisos de coleta (faixas do Guarani). */
export function validacoes(v: { estatura: number; peso: number; alturaSentado: number; comprimentoPernas: number; dpvc: number | null }): string[] {
  const o: string[] = [];
  if (v.estatura < 120 || v.estatura > 210) o.push("Estatura fora da faixa usual (120 a 210 cm). Conferir a medida.");
  if (v.peso < 25 || v.peso > 120) o.push("Massa corporal fora da faixa usual (25 a 120 kg). Conferir a medida.");
  if (v.alturaSentado < 60 || v.alturaSentado > 110) o.push("Altura sentado fora da faixa usual (60 a 110 cm). Conferir a medida do chão até a cabeça e a altura do banco.");
  if (v.comprimentoPernas < 50 || v.comprimentoPernas > 120) o.push("Comprimento das pernas fora da faixa usual (50 a 120 cm). Conferir estatura e altura sentado.");
  if (v.dpvc != null && (v.dpvc < -4 || v.dpvc > 4)) o.push("Distância do PVC fora da faixa plausível (-4 a +4 anos). Possível erro de coleta.");
  return o;
}

export function alertas(sexo: Sexo, idade: number, dpvc: number, idadePVC: number): string[] {
  const o: string[] = [];
  if (dpvc >= -0.5 && dpvc <= 0.5) o.push("Atleta na janela central do PVC: monitorar crescimento, dor, fadiga, coordenação e resposta à carga.");
  if (sexo === "Masculino" && idade > 14 && estadoMaturacional(dpvc) === "PRÉ-PVC") o.push("Possível maturação tardia: evitar comparação física direta com atletas avançados da mesma categoria.");
  if (sexo === "Masculino" && idadePVC < 12.9) o.push("Tendência maturacional avançada: o desempenho físico pode estar influenciado pela maturação precoce.");
  return o;
}

export const LEITURA_TIMING: Record<string, string> = {
  AVAN: "Tende a maturar mais cedo que os pares: vantagem física temporária em estatura, força e potência. Não superestimar o talento por isso; manter o foco em técnica, decisão e qualidade de jogo.",
  NORMO: "Matura dentro da janela esperada para a idade: o desenvolvimento físico acompanha o grupo, o que torna as comparações dentro da categoria mais confiáveis.",
  ATRAS: "Tende a maturar mais tarde que os pares: desvantagem física temporária. Não descartar por isso; priorizar técnica, coordenação e acompanhamento, sem comparações físicas diretas.",
};
export const leituraTiming = (t: string) => LEITURA_TIMING[t.slice(0, t.startsWith("NORMO") ? 5 : 4)] ?? "";

/** Avaliação completa a partir das medidas. Altura sentado = do chão até a cabeça menos o banco. */
export function avaliar(p: { sexo: Sexo; nascimento: string; data: string; estatura: number; peso: number; banco: number; sentadoChao: number }) {
  const idade = idadeDecimal(p.nascimento, p.data);
  if (idade == null) return { erro: "Data de nascimento ou da avaliação inválida." } as const;
  const alturaSentado = Math.round((p.sentadoChao - p.banco) * 10) / 10;
  const comprimentoPernas = Math.round((p.estatura - alturaSentado) * 10) / 10;
  const dpvc = maturityOffset({ sexo: p.sexo, idade, estatura: p.estatura, peso: p.peso, alturaSentado, comprimentoPernas });
  if (dpvc == null) return { erro: "Medidas inválidas." } as const;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const idadePVC = idade - dpvc;
  return {
    idade: r2(idade), alturaSentado, comprimentoPernas, dpvc: r2(dpvc), idadePVC: r2(idadePVC),
    estado: estadoMaturacional(dpvc), timing: timingMaturacional(p.sexo, idadePVC),
    avisos: validacoes({ estatura: p.estatura, peso: p.peso, alturaSentado, comprimentoPernas, dpvc }), alertas: alertas(p.sexo, idade, dpvc, idadePVC),
  } as const;
}
