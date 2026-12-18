export type DDL = {
  dias: 15 | 20;
  uteis: boolean;
  feriados: string[];
  base: "aceite" | "apresentacao";
};
export function textoDDL(d: DDL) {
  return (
    d.dias +
    " dias " +
    (d.uteis ? "úteis" : "corridos") +
    " após " +
    (d.base === "aceite" ? "aceite da nota" : "apresentação da nota") +
    ", respeitada a entrega conferida"
  );
}
export function vencimentoDDL(
  d: DDL,
  entrega: string,
  apresentacao: string,
  aceite: string,
) {
  if (![15, 20].includes(d.dias) || aceite < entrega || aceite < apresentacao)
    throw Error("Datas incompatíveis com a conferência");
  const inicio =
    d.base === "aceite" ? aceite : [entrega, apresentacao].sort()[1];
  const data = new Date(inicio + "T12:00:00Z");
  let n = Number(d.dias);
  while (n) {
    data.setUTCDate(data.getUTCDate() + 1);
    if (
      d.uteis &&
      ([0, 6].includes(data.getUTCDay()) ||
        d.feriados.includes(data.toISOString().slice(0, 10)))
    )
      continue;
    n--;
  }
  return data.toISOString().slice(0, 10);
}
