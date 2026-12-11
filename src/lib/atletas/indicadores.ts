export type Participacao = {
  situacao: string | null;
  minutos: number | null;
  gols: number | null;
  assistencias: number | null;
};
export function indicadores(jogos: Participacao[], remuneracao: number | null) {
  const registrados = jogos.filter((j) => j.situacao !== null);
  const disputados = registrados.filter(
    (j) => j.situacao === "Titular" || j.situacao === "Entrou",
  );
  const minutos = disputados.reduce((s, j) => s + (j.minutos ?? 0), 0);
  const gols = disputados.reduce((s, j) => s + (j.gols ?? 0), 0);
  const assistencias = disputados.reduce(
    (s, j) => s + (j.assistencias ?? 0),
    0,
  );
  const completo = jogos.length > 0 && registrados.length === jogos.length;
  const custo = (base: number) =>
    completo && remuneracao !== null && base > 0 ? remuneracao / base : null;
  return {
    registrados: registrados.length,
    disputados: disputados.length,
    titularidades: disputados.filter((j) => j.situacao === "Titular").length,
    minutos,
    gols,
    assistencias,
    media: disputados.length ? minutos / disputados.length : null,
    participacoes90: minutos ? ((gols + assistencias) * 90) / minutos : null,
    utilizacao: completo ? (100 * disputados.length) / jogos.length : null,
    custoMinuto: custo(minutos),
    custoJogo: custo(disputados.length),
    custo90: custo(minutos / 90),
  };
}
