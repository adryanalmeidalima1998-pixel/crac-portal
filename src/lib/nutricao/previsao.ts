import type { Prato } from "./semana";
import { abastecimento } from "./regras";

type Unidade = "g" | "ml" | "un";
type Base = {
  nome: string;
  teste: RegExp;
  unidade: Unidade;
  media?: number;
  preparado?: boolean;
};
// Referências práticas do cardápio coletivo. Para os intervalos usamos o ponto médio.
// Prato pronto e insumo de estoque só são ligados após informar o rendimento.
const bases: Base[] = [
  { nome: "Pão francês", teste: /\bpao frances\b/, unidade: "un", media: 1 },
  {
    nome: "Pão de forma (fatias)",
    teste: /\bpao de forma\b/,
    unidade: "un",
    media: 2,
    preparado: true,
  },
  { nome: "Ovos", teste: /\bovos?\b/, unidade: "un", media: 2 },
  { nome: "Banana", teste: /\bbananas?\b/, unidade: "un", media: 1 },
  { nome: "Maçã", teste: /\bmacas?\b/, unidade: "un", media: 1 },
  { nome: "Laranja", teste: /\blaranjas?\b/, unidade: "un", media: 1 },
  { nome: "Leite integral", teste: /\bleite integral\b/, unidade: "ml" },
  { nome: "Aveia", teste: /\baveia\b/, unidade: "g" },
  { nome: "Óleo vegetal", teste: /\boleo vegetal\b/, unidade: "g" },
  ...(
    [
      ["Arroz", /\barroz\b/, 100],
      ["Feijão", /\bfeijao\b/, 90],
      ["Macarrão", /\bmacarrao\b/, 100],
      ["Tapioca", /\btapioca\b/, 55],
      ["Batata inglesa", /\bbatata\b(?! doce)/, 150],
      ["Mandioca", /\bmandioca\b/, 110],
      ["Frango", /\bfrango\b/, 100],
      ["Carne moída", /\bcarne moida\b/, 100],
      ["Bife bovino", /\bbife bovino\b/, 100],
      ["Almôndegas", /\balmondegas\b/, 110],
      ["Mamão", /\bmamao\b/, 160],
      ["Melancia", /\bmelancia\b/, 225],
      ["Queijo", /\bqueijo\b/],
      ["Omelete", /\bomelete\b/],
      ["Pão do sanduíche", /\bsanduiche\b/],
      ["Cenoura", /\bcenoura\b/],
      ["Molho de tomate", /\bmolho de tomate\b/],
      ["Molho caseiro", /\bmolho caseiro\b/],
      ["Tomate", /\btomate\b/],
      ["Alface", /\balface\b/],
      ["Repolho", /\brepolho\b/],
      ["Beterraba", /\bbeterraba\b/],
      ["Abobrinha", /\babobrinha\b/],
      ["Cebola", /\b(?:cebola|acebolad[oa]s?)\b/],
      ["Legumes", /\blegumes\b/],
      ["Folhas", /\bfolhas\b/],
      ["Salada", /\bsalada\b(?! de )/],
    ] as [string, RegExp, number?][]
  ).map(([nome, teste, media]) => ({
    nome,
    teste,
    media,
    unidade: "g" as const,
    preparado: true,
  })),
];
const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/-/g, " ")
    .trim();
export type Dia = {
  data: string;
  menu: string[];
  planos: { id: number; nome: string; pratos: Prato[] }[];
};
export type Opcoes = {
  pessoas: number[];
  ausentes: number[];
  ajustes: Record<string, { porcao?: number; item?: string; fator?: number }>;
};
export type Item = {
  id: string;
  descricao: string;
  unidade: string;
  codigo: string;
  cozinha: number;
  almox: number;
  pedido: number;
};
type Linha = {
  nome: string;
  unidade: Unidade;
  padrao?: number;
  preparado: boolean;
  individuais: number;
  coletivas: number;
  porcao?: number;
  total: number;
  porDia: number[];
};
const mil = (n: number) => Math.round(n * 1000) / 1000;
function ler(q: string, un: Unidade) {
  const s = normal(q).replace(/(\d),(\d)/g, "$1.$2");
  const m = s.match(
    un === "un"
      ? /^(\d+(?:\.\d+)?)\s*(?:unidades?|fatias?)\b/
      : /(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b/,
  );
  if (
    !m ||
    (un === "g" && !["kg", "g"].includes(m[2])) ||
    (un === "ml" && !["l", "ml"].includes(m[2]))
  )
    return null;
  return Number(m[1]) * (m[2] === "kg" || m[2] === "l" ? 1000 : 1);
}
export function prever(dias: Dia[], o: Opcoes) {
  const map = new Map<string, Linha>(),
    avisos = new Set<string>();
  let refeicoes = 0,
    especiais = 0;
  function somar(b: Base, indice: number, pessoas: number, individual: number) {
    const porcao = o.ajustes[b.nome]?.porcao ?? b.media;
    const x: Linha = map.get(b.nome) ?? {
      nome: b.nome,
      unidade: b.unidade,
      padrao: b.media,
      preparado: !!b.preparado,
      porcao,
      individuais: 0,
      coletivas: 0,
      total: 0,
      porDia: dias.map(() => 0),
    };
    const quantidade = individual + pessoas * (porcao ?? 0);
    x.porDia[indice] = mil(x.porDia[indice] + quantidade);
    x.individuais = mil(x.individuais + individual);
    x.coletivas += pessoas;
    x.total = mil(x.total + quantidade);
    map.set(b.nome, x);
  }
  dias.forEach((d, idx) =>
    d.menu.forEach((texto, i) => {
      const n = o.pessoas[i];
      if (!n) return;
      const planos = d.planos.filter(
        (a) => !o.ausentes.includes(a.id) && a.pratos[i]?.itens.length,
      );
      if (n < planos.length)
        throw Error(
          "Há mais planos individuais que pessoas. Ajuste as presenças antes de calcular.",
        );
      refeicoes += n;
      especiais += planos.length;
      if (n > planos.length) {
        const s = normal(texto);
        const itens = bases.filter((b) =>
          b.teste.test(
            b.nome === "Tomate" ? s.replace(/molho de tomate/g, "") : s,
          ),
        );
        if (!itens.length || /\bou\b/.test(s)) avisos.add(texto);
        else for (const b of itens) somar(b, idx, n - planos.length, 0);
      }
      for (const a of planos)
        for (const [nome, q] of a.pratos[i].itens) {
          const encontrados = bases.filter((b) => b.teste.test(normal(nome)));
          const b = encontrados.length === 1 ? encontrados[0] : undefined;
          const v = b ? ler(q, b.unidade) : null;
          if (b && v !== null && v > 0) somar(b, idx, 0, v);
          else avisos.add(nome + " · " + q);
        }
    }),
  );
  return {
    refeicoes,
    especiais,
    avisos: [...avisos],
    linhas: [...map.values()].sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR"),
    ),
  };
}
export const unidade = (un: string) =>
  (
    ({
      kg: "g",
      g: "g",
      ml: "ml",
      l: "ml",
      lt: "ml",
      un: "un",
      und: "un",
      unid: "un",
      unidade: "un",
    }) as Record<string, string>
  )[normal(un).replace(/\.$/, "")];
export function sugestoes(linhas: Linha[], catalogo: Item[], o: Opcoes) {
  const unidos = new Map<
    string,
    { item: Item; quantidade: number; origem: string[] }
  >();
  const itens = linhas.map((l) => {
    const a = o.ajustes[l.nome];
    const iguais = catalogo.filter(
      (i) =>
        normal(i.descricao) === normal(l.nome) &&
        unidade(i.unidade) === l.unidade,
    );
    const item =
      a?.item !== undefined
        ? catalogo.find(
            (i) => i.id === a.item && unidade(i.unidade) === l.unidade,
          )
        : iguais.length === 1
          ? iguais[0]
          : undefined;
    const fator = a?.fator ?? (l.preparado ? undefined : 1);
    const incompleto = l.coletivas > 0 && !l.porcao;
    const motivo = incompleto
      ? "Definir porção"
      : !item
        ? "Vincular estoque"
        : !fator
          ? "Conferir rendimento"
          : null;
    if (item && fator && !incompleto && l.total > 0) {
      const chave = item.id;
      const x = unidos.get(chave) ?? { item, quantidade: 0, origem: [] };
      x.quantidade +=
        (l.total * fator) /
        (["l", "lt", "kg"].includes(normal(item.unidade).replace(/\.$/, ""))
          ? 1000
          : 1);
      x.origem.push(l.nome);
      unidos.set(chave, x);
    }
    return { ...l, item, fator, motivo };
  });
  const compras = [...unidos.values()].map(({ item, quantidade, origem }) => {
    const n =
      unidade(item.unidade) === "un"
        ? Math.ceil(quantidade - 1e-9)
        : Math.ceil(quantidade * 1000 - 1e-8) / 1000;
    const a = abastecimento({
      necessidade: n,
      cozinha: item.cozinha,
      almoxarifado: item.almox,
      emCompra: item.pedido,
    });
    return {
      item,
      origem,
      ...a,
      comprar:
        unidade(item.unidade) === "un" ? Math.ceil(a.comprar) : a.comprar,
    };
  });
  return { itens, compras };
}
export function quantidade(n: number, un: string) {
  const f = un === "g" || un === "ml" ? 1000 : 1;
  return (
    (n / f).toLocaleString("pt-BR", {
      maximumFractionDigits: f === 1000 ? 5 : 3,
    }) +
    " " +
    (un === "g" ? "kg" : un === "ml" ? "L" : un)
  );
}
