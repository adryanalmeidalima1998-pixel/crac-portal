"use client";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Table2,
  Search,
  X,
  SlidersHorizontal,
} from "lucide-react";
const normal = (x: string) =>
  x
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
type Linha = { el: HTMLElement; texto: string };
type Grupo = { itens: Linha[]; fichas: boolean; ampliar: boolean };
// Uma só árvore para os dois modos. Preserva formulários, links, foco, totais e impressão.
function ler(host: HTMLDivElement, lista: boolean, matriz: boolean): Grupo {
  const tabela = host.querySelector<HTMLTableElement>(":scope > table");
  const corpo = tabela?.tBodies[0];
  const titulos = Array.from(
    tabela?.tHead?.rows[0]?.cells ?? [],
    (x) => x.textContent?.trim() || "",
  );
  const col = titulos.map(normal);
  const blocos = lista
    ? (Array.from(host.children) as HTMLElement[])
    : Array.from(corpo?.rows ?? []);
  const normalizado =
    !!tabela &&
    tabela.tBodies.length === 1 &&
    tabela.tHead?.rows.length === 1 &&
    titulos.length >= 3 &&
    blocos.every((el) => {
      const cells = (el as HTMLTableRowElement).cells;
      return (
        cells.length === titulos.length &&
        Array.from(cells).every((c) => c.rowSpan === 1 && c.colSpan === 1)
      );
    });
  const fichas = !matriz && normalizado;
  let ampliar = false;
  if (fichas) {
    const encontrar = (expressao: RegExp) =>
      col.findIndex((x) => expressao.test(x));
    const titulo = Math.max(
      0,
      encontrar(
        /^(nome|atleta|parceiro|fornecedor|jogador|parte|descricao|item|produto|bem|imovel|exercicio|colaborador|pessoa|cliente|jogo|documento fiscal|assunto|objeto|alimento|oportunidade|tratamento|paciente|insumo|unidade locada|material|categoria|empresa|atividade|treino|solicitante)( |$)/,
      ),
    );
    const estado = encontrar(
      /^(situacao|status|estado|aprovacao|disponibilidade|fase|prioridade|regularidade)$/,
    );
    const valor = col.includes("saldo")
      ? col.indexOf("saldo")
      : encontrar(
          /^(saldo|total|valor total|custo total|valor|estimativa|estoque atual|preco|quantidade|qtd\.?|a comprar.*|disponivel)$/,
        );
    const pessoa =
      /^(nome|atleta|parceiro|fornecedor|jogador|colaborador|cliente|pessoa|empresa|paciente|solicitante)/.test(
        col[titulo],
      );
    const fundamentais = new Set([
      titulo,
      estado,
      valor,
      0,
      ...col.flatMap((v, i) =>
        /venc|prazo|acao|acoes|entrega|proxim|validade|alerta|risco|regularidade|recebimento|necessidade|valor|prioridade/.test(
          v,
        )
          ? [i]
          : [],
      ),
    ]);
    for (
      let j = 0;
      j < col.length && [...fundamentais].filter((v) => v >= 0).length < 6;
      j++
    )
      fundamentais.add(j);
    for (const el of blocos) {
      const cells = Array.from((el as HTMLTableRowElement).cells);
      for (const [j, cel] of cells.entries()) {
        cel.dataset.rotulo = titulos[j];
        cel.dataset.campo =
          j === titulo
            ? "titulo"
            : j === estado
              ? "estado"
              : j === valor
                ? "valor"
                : "info";
        if (
          j === titulo &&
          pessoa &&
          !cel.querySelector("img,svg,input,button")
        ) {
          const texto =
            (cel.querySelector("a,strong") ?? cel).textContent ?? "";
          const iniciais = texto
            .trim()
            .split(/\s+/)
            .filter((t) => /^[a-zÀ-ú]/i.test(t))
            .slice(0, 2)
            .map((t) => t.charAt(0))
            .join("")
            .toUpperCase();
          if (iniciais) cel.dataset.sigla = iniciais;
          else delete cel.dataset.sigla;
        }
        const extra =
          col.length > 7 &&
          !fundamentais.has(j) &&
          !cel.querySelector("a,button,input,select,textarea,summary,.badge");
        cel.toggleAttribute("data-adicional", extra);
        if (extra) ampliar = true;
      }
    }
  }
  if (fichas && tabela?.tFoot) {
    for (const row of Array.from(tabela.tFoot.rows)) {
      let i = 0;
      for (const cell of Array.from(row.cells)) {
        cell.dataset.rotulo =
          cell.colSpan === 1 && cell.textContent ? (titulos[i] ?? "") : "";
        i += cell.colSpan;
      }
    }
  }
  const itens = blocos.map((el) => ({
    el,
    texto: normal(
      (lista && el.tagName === "DETAILS"
        ? el.querySelector("summary")?.textContent
        : Array.from(el.children, (c) => c.textContent).join(" ")) ||
        el.textContent ||
        "",
    ),
  }));
  return { itens, fichas, ampliar };
}
type Props = {
  children: ReactNode;
  lista?: boolean;
  matriz?: boolean;
  nome?: string;
  buscaExterna?: boolean;
  limite?: number;
  grade?: boolean;
};
export function Acervo({
  children,
  lista = false,
  matriz = false,
  nome = "registros",
  buscaExterna = false,
  limite = 6,
  grade = false,
}: Props) {
  const conteudo = useRef<HTMLDivElement>(null),
    inicio = useRef<HTMLDivElement>(null);
  const [grupo, set] = useState<Grupo>({
    itens: [],
    fichas: false,
    ampliar: false,
  });
  const [q, busca] = useState(""),
    [modo, troca] = useState(false),
    [pag, ir] = useState(0),
    [mais, abrir] = useState(false);
  useLayoutEffect(() => {
    const host = conteudo.current!;
    const carregar = () => set(ler(host, lista, matriz));
    carregar();
    const obs = new MutationObserver(carregar);
    obs.observe(host, { childList: true, subtree: true, characterData: true });
    return () => obs.disconnect();
  }, [children, lista, matriz]);
  const fichas = grupo.fichas && !modo;
  const n = lista || fichas ? limite : 12;
  const filtrados = useMemo(
    () =>
      grupo.itens.filter((r) =>
        normal(q)
          .split(/\s+/)
          .every((t) => r.texto.includes(t)),
      ),
    [grupo, q],
  );
  const total = filtrados.length,
    paginas = Math.max(1, Math.ceil(total / n)),
    atual = Math.min(paginas - 1, pag);
  useLayoutEffect(() => {
    const visiveis = new Set(filtrados.slice(atual * n, atual * n + n));
    for (const r of grupo.itens)
      r.el.toggleAttribute("data-fora", !visiveis.has(r));
  }, [grupo, filtrados, atual, n]);
  const mudar = (p: number) => {
    ir(p);
    if ((inicio.current?.getBoundingClientRect().top ?? 0) < 72)
      inicio.current?.scrollIntoView({ block: "start" });
  };
  // A validação nativa de um formulário pode apontar para um campo em outra página.
  // Mostre o primeiro campo inválido antes que o navegador tente dar foco.
  useLayoutEffect(() => {
    const host = conteudo.current!;
    let emCurso = false;
    function revelar(e: Event) {
      if (emCurso || !(e.target instanceof Element)) return;
      const campo = e.target;
      const linha = grupo.itens.find((r) => r.el.contains(campo));
      if (!linha) return;
      emCurso = true;
      queueMicrotask(() => {
        emCurso = false;
      });
      if (!linha.el.hasAttribute("data-fora")) return;
      e.preventDefault();
      const pos = filtrados.indexOf(linha);
      if (pos < 0) busca("");
      ir(Math.floor((pos < 0 ? grupo.itens.indexOf(linha) : pos) / n));
      if (campo instanceof HTMLElement)
        requestAnimationFrame(() => {
          campo.focus();
          if (
            "reportValidity" in campo &&
            typeof campo.reportValidity === "function"
          )
            campo.reportValidity();
        });
    }
    host.addEventListener("invalid", revelar, true);
    return () => host.removeEventListener("invalid", revelar, true);
  }, [grupo, filtrados, n]);
  const longo = grupo.itens.length > limite || !!q;
  const controle = (
    <div className="paginas">
      <button
        type="button"
        onClick={() => mudar(atual - 1)}
        disabled={!atual}
        aria-label="Página anterior"
      >
        <ChevronLeft />
      </button>
      <span>
        {atual + 1} de {paginas}
      </span>
      <button
        type="button"
        disabled={atual >= paginas - 1}
        onClick={() => mudar(atual + 1)}
        aria-label="Próxima página"
      >
        <ChevronRight />
      </button>
    </div>
  );
  return (
    <div
      className="acervo"
      ref={inicio}
      data-modo={
        lista ? (grade ? "grade" : "lista") : fichas ? "fichas" : "comparar"
      }
      data-expandido={mais}
    >
      {(longo || grupo.fichas) && (
        <div className="comandos no-print">
          <span className="quantos" aria-live="polite">
            {q ? total + " de " + grupo.itens.length : total}{" "}
            {total === 1 && !q ? "registro" : nome}
          </span>
          {longo && !buscaExterna && (
            <div className="filtrar">
              <Search />
              <input
                type="search"
                value={q}
                aria-label={"Pesquisar nos " + nome}
                placeholder="Buscar aqui"
                onChange={(e) => {
                  busca(e.target.value);
                  ir(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
              />
              {q && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    busca("");
                    ir(0);
                  }}
                >
                  <X />
                </button>
              )}
            </div>
          )}
          {grupo.ampliar && fichas && (
            <button
              className="expandir"
              type="button"
              aria-pressed={mais}
              onClick={() => abrir(!mais)}
            >
              <SlidersHorizontal />
              {mais ? "Resumo" : "Todos os campos"}
            </button>
          )}
          {grupo.fichas && (
            <div className="modos" role="group" aria-label="Visualização">
              <button
                aria-pressed={fichas}
                title="Fichas"
                aria-label="Fichas"
                type="button"
                onClick={() => {
                  ir(Math.floor((atual * n) / limite));
                  troca(false);
                }}
              >
                <LayoutGrid />
              </button>
              <button
                aria-pressed={!fichas}
                title="Comparar em colunas"
                aria-label="Comparar em colunas"
                type="button"
                onClick={() => {
                  ir(Math.floor((atual * n) / 12));
                  troca(true);
                }}
              >
                <Table2 />
              </button>
            </div>
          )}
          {paginas > 1 && controle}
        </div>
      )}
      {q && !total && (
        <p className="vazio-acervo no-print">
          Nenhum resultado.{" "}
          <button type="button" onClick={() => busca("")}>
            Ver todos
          </button>
        </p>
      )}
      <div className="itens-acervo" ref={conteudo}>
        {children}
      </div>
      {paginas > 1 && (
        <div className="rodape-acervo no-print">
          <span>
            {atual * n + 1}–{Math.min(total, atual * n + n)} de {total}
          </span>
          {controle}
        </div>
      )}
    </div>
  );
}
