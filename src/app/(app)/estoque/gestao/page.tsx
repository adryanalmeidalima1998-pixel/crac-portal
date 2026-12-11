import { AtletaLink } from "@/components/atleta-link";
import { exigirArea } from "@/server/auth";
import * as a from "@/server/almoxarifado";
import { operarEstoque } from "@/server/actions/almoxarifado";
import { permite } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import Link from "next/link";
import { Campo, Escolha, Tabela } from "@/components/rotina-campos";
import { RotinaForm } from "@/components/rotina-form";
import { randomUUID } from "node:crypto";
import { PageHead } from "@/components/ui";
import { CONDICOES, POLITICAS } from "@/lib/estoque/gestao";
const chave = () => (
  <input type="hidden" name="chave_envio" value={randomUUID()} />
);
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ inventario?: string; atleta?: string }>;
}) {
  const u = await exigirArea("estoque");
  const p = await a.painelEstoque(u);
  const { inventario: id, atleta: filtroAtleta } = await searchParams;
  const atleta = Number(filtroAtleta);
  const atletaId = Number.isInteger(atleta) && atleta > 0 && atleta <= 2147483647 ? atleta : null;
  const [op, lista, hist, log] = await Promise.all([
    a.opcoesKits(),
    a.listarInventarios(u),
    a.historicoKits(u, { atleta: atletaId }),
    a.trilhaEstoque(u),
  ]);
  const inv = id ? await a.obterInventario(u, id) : null;
  const hoje = hojeBR().iso;
  const autoriza = permite(u.perfil, "est.estoque", "autorizar"),
    conta = permite(u.perfil, "est.estoque", "inventariar"),
    entrega = permite(u.perfil, "est.estoque", "entregar");
  return (
    <main>
      <PageHead titulo="Almoxarifado">
        {permite(u.perfil, "est.estoque", "movimentar") && <>
          <Link className="btn btn-ghost" href="/estoque/entrada">Entrada</Link>
          <Link className="btn btn-ghost" href="/estoque/transferencia">Transferência entre locais</Link>
        </>}
        <Link className="btn btn-ghost" href="/estoque/movimentos">Movimentações</Link>
      </PageHead>
      <p>
        Valor do estoque{" "}
        {p.valorTotal.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })}{" "}
        · {POLITICAS[p.politica]} · {p.abaixo.length} itens abaixo do
        mínimo
      </p>
      {autoriza && (
        <RotinaForm
          action={operarEstoque.bind(null, "politica")}
          botao="Atualizar política"
        >
          <Escolha
            nome="politica"
            label="Política de custo"
            opcoes={[
              { id: "medio", nome: "Custo médio" },
              { id: "referencia", nome: "Referência" },
            ]}
          />
        </RotinaForm>
      )}
      <h2>Reposição sugerida</h2>
      <Tabela
        colunas={["Item", "Disponível", "Mínimo", "Em pedido", "Comprar"]}
        linhas={p.abaixo.map((i) => [
          i.descricao,
          i.disponivel,
          i.estoque_minimo,
          i.em_pedido,
          i.sugestao,
        ])}
      />
      <Link href="/compras/requisicoes/nova">Abrir requisição</Link>
      {p.abaixo.some((i) => i.sugestao > 0) &&
        permite(u.perfil, "cmp.requisicoes", "solicitar") && (
          <RotinaForm
            action={operarEstoque.bind(null, "repor")}
            botao="Gerar requisição de reposição"
          >
            {chave()}
            <Escolha
              nome="area_id"
              label="Centro de custo"
              opcoes={op.centros}
            />
            <Campo
              nome="data_necessidade"
              label="Necessidade"
              tipo="date"
              valor={hoje}
            />
            {p.abaixo
              .filter((i) => i.sugestao > 0)
              .map((i) => (
                <label key={i.id}>
                  <input name="item_id" type="checkbox" value={i.id} />
                  {i.descricao}
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    name={"q_" + i.id}
                    defaultValue={i.sugestao}
                  />
                </label>
              ))}
          </RotinaForm>
        )}
      <h2>Valor por local</h2>
      <Tabela
        colunas={["Local", "Itens com saldo", "Valor (R$)"]}
        linhas={p.locais.map((l) => [l.local, l.itens, l.valor.toFixed(2)])}
      />
      <h2>Perdas do mês</h2>
      <Tabela
        colunas={["Motivo", "Movimentos", "Valor (R$)"]}
        linhas={p.perdas.map((l) => [l.motivo, l.qtd, l.valor.toFixed(2)])}
      />
      {permite(u.perfil, "est.estoque", "baixar") && <Link href="/estoque/baixa">Registrar perda</Link>}
      <h2>Inventários</h2>
      {conta && (
        <RotinaForm
          action={operarEstoque.bind(null, "abrir")}
          botao="Abrir contagem"
        >
          {chave()}
          <Escolha nome="local_id" label="Local" opcoes={op.locais} />
          <label><input type="checkbox" name="incluir_zerados" /> Incluir itens zerados</label>
        </RotinaForm>
      )}
      <Tabela
        colunas={["Inventário", "Local", "Situação", "Diferenças", "Contagem aberta por", "Decisão por"]}
        linhas={lista.map((v) => [
          <Link key={v.id} href={`?inventario=${v.id}`}>
            {v.numero}
          </Link>,
          v.local,
          v.status,
          v.divergentes,
          v.aberto_por,
          v.decidido_por,
        ])}
      />
      {inv && (
        <section>
          <h3>{inv.numero}</h3>
          <Tabela
            colunas={["Item", "Sistema", "Contagem", "Justificativa"]}
            linhas={inv.linhas.map((i) => [
              i.descricao,
              i.saldo_sistema,
              i.quantidade_contada,
              i.justificativa,
            ])}
          />
          {inv.status === "contagem" && conta && (
            <>
              <RotinaForm
                action={operarEstoque.bind(null, "contar")}
                botao="Salvar contagem"
              >
                <input type="hidden" name="inventario_id" value={id} />
                <Escolha
                  nome="item_id"
                  label="Item"
                  opcoes={inv.linhas.map((i) => ({
                    id: i.item_id,
                    nome: i.descricao,
                  }))}
                />
                <Campo
                  nome="quantidade"
                  label="Contado"
                  tipo="number"
                  min={0}
                  step="0.001"
                />
                <Campo
                  nome="justificativa"
                  label="Justificativa da diferença"
                  opcional
                />
              </RotinaForm>
              <RotinaForm
                action={operarEstoque.bind(null, "enviar")}
                botao="Encerrar contagem"
              >
                <input type="hidden" name="inventario_id" value={id} />
              </RotinaForm>
            </>
          )}
          {autoriza && inv.status === "aguardando" && (
            <RotinaForm
              action={operarEstoque.bind(null, "decidir")}
              botao="Registrar decisão"
            >
              <input type="hidden" name="inventario_id" value={id} />
              <Escolha
                nome="decisao"
                label="Decisão"
                opcoes={["autorizar", "recontar", "cancelar"].map((id) => ({
                  id,
                  nome: id,
                }))}
              />
              <Campo nome="motivo" label="Motivo da recontagem ou do cancelamento" opcional />
            </RotinaForm>
          )}
        </section>
      )}
      <h2>Kits por atleta</h2>
      {entrega && (
        <RotinaForm
          action={operarEstoque.bind(null, "entregar")}
          botao="Entregar kit"
        >
          {chave()}
          <Escolha nome="atleta_id" label="Atleta" opcoes={op.atletas} />
          <Escolha nome="local_id" label="Origem" opcoes={op.locais} />
          <Campo nome="data_entrega" label="Data" tipo="date" valor={hoje} />
          <details>
            <summary>Selecionar itens e quantidades</summary>
            {op.itens
              .filter((i) => !i.controla_lote)
              .map((i) => (
                <label key={i.id}>
                  <input type="hidden" name="item_id" value={i.id} />
                  {i.descricao} ({i.uso}){" "}
                  <input
                    type="number"
                    min="0"
                    step="0.001"
                    name={"q_" + i.id}
                  />
                </label>
              ))}
          </details>
        </RotinaForm>
      )}
      <form method="get" className="toolbar">
        <label>Histórico por atleta
          <select name="atleta" defaultValue={atletaId ?? ""}>
            <option value="">Todos</option>
            {op.atletas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </label>
        <button className="btn btn-sm">Filtrar</button>
      </form>
      <Tabela
        colunas={[
          "Data",
          "Atleta",
          "Item",
          "Uso",
          "Entregue",
          "Responsável",
          "Pendente",
          "Devoluções",
        ]}
        linhas={hist.map((h) => [
          h.data_entrega,
          <AtletaLink id={h.atleta_id}>{h.atleta}</AtletaLink>,
          h.descricao,
          h.uso,
          h.quantidade,
          h.entregue_por,
          h.pendente,
          h.devolucoes
            .map((d) => [d.data, d.quantidade, CONDICOES[d.condicao], d.recebido_por, d.observacao].filter(Boolean).join(" · "))
            .join(", "),
        ])}
      />
      {entrega && (
        <RotinaForm
          action={operarEstoque.bind(null, "devolver")}
          botao="Registrar devolução"
        >
          {chave()}
          <Escolha
            nome="entrega_item_id"
            label="Empréstimo"
            opcoes={hist
              .filter((h) => h.pendente > 0)
              .map((h) => ({
                id: h.entrega_item_id,
                nome: [h.numero, h.atleta, h.descricao].join(" · "),
              }))}
          />
          <Campo
            nome="quantidade"
            label="Quantidade"
            tipo="number"
            min={0.001}
            step="0.001"
          />
          <Escolha
            nome="condicao"
            label="Condição"
            opcoes={Object.entries(CONDICOES).map(([id, nome]) => ({ id, nome }))}
          />
          <Escolha nome="local_id" label="Destino (padrão: local da entrega)" opcoes={op.locais} opcional />
          <Campo nome="data_devolucao" label="Data" tipo="date" valor={hoje} />
          <Campo nome="observacao" label="Observação (obrigatória para perda ou avaria)" opcional />
        </RotinaForm>
      )}
      <h2>Últimas movimentações auditadas</h2>
      <Tabela
        colunas={["Data", "Responsável", "Ação", "Referência"]}
        linhas={log.map((l) => [l.quando, l.usuario, l.acao, l.alvo])}
      />
    </main>
  );
}
