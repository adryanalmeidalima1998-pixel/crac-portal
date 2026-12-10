import { randomUUID } from "node:crypto";
import { exigirLogin } from "@/server/auth";
import { autorizar } from "@/server/rotinas";
import { entidadesDoUsuario } from "@/server/entidades";
import { query } from "@/server/db";
import { Campo, Escolha, Tabela, type Opcao } from "./rotina-campos";
import { RotinaForm } from "./rotina-form";
import { gravar } from "@/server/actions/operacoes-portal";
import type { RotinaVenda } from "@/server/vendas";
import { hojeBR } from "@/lib/periodo";
const nomes = {
  socio: "Sócio-torcedor",
  bilheteria: "Bilheteria e eventos",
  loja: "Loja",
};
const cadastro = (op: string) => gravar.bind(null, "vendas", op);
export default async function Vendas({ tipo }: { tipo: RotinaVenda }) {
  const u = await exigirLogin();
  autorizar(u, "com.vendas");
  const ents = await entidadesDoUsuario(u),
    ids = ents.map((e) => e.id),
    hoje = hojeBR().iso;
  const entidade = <Escolha nome="entidade" label="Entidade" opcoes={ents} />,
    preco = (
      <Campo
        nome="preco"
        label="Preço (R$)"
        tipo="number"
        min={0.01}
        step="0.01"
      />
    );
  const eventos =
    tipo === "bilheteria"
      ? await query<Opcao>(
          "SELECT id,dia::text||' · '||nome nome FROM com_eventos WHERE entidade=ANY($1) ORDER BY dia DESC",
          [ids],
        )
      : [];
  const ofertas = await query<Opcao>(
    tipo === "socio"
      ? "SELECT id,nome||' · '||meses||' meses · R$ '||preco nome FROM com_planos WHERE entidade=ANY($1) ORDER BY nome"
      : tipo === "bilheteria"
        ? "SELECT s.id,e.nome||' / '||s.nome||' · R$ '||s.preco||' · '||(s.capacidade-coalesce((SELECT sum(quantidade) FROM com_vendas WHERE setor=s.id AND cancelada_em IS NULL),0))||' disponíveis' nome FROM com_setores s JOIN com_eventos e ON e.id=s.evento WHERE e.entidade=ANY($1) ORDER BY e.dia,s.nome"
        : "SELECT p.id,i.descricao||' / '||l.nome||' · R$ '||p.preco||CASE WHEN p.licenciado THEN ' · licenciado' ELSE '' END nome FROM com_produtos p JOIN est_itens i ON i.id=p.item JOIN est_locais l ON l.id=p.local WHERE p.entidade=ANY($1) ORDER BY nome",
    [ids],
  );
  const [pessoas, nat, centros] = await Promise.all([
    query<Opcao>("SELECT id,nome FROM parceiros WHERE ativo ORDER BY nome"),
    query<Opcao>(
      "SELECT id,nome FROM categorias WHERE ativo AND tipo='receita' ORDER BY nome",
    ),
    query<Opcao>("SELECT id,nome FROM centros_custo WHERE ativo ORDER BY nome"),
  ]);
  const vendas = await query(
    `SELECT v.id,v.entidade,p.nome,v.quantidade,v.total,v.inicio::text,v.fim::text,v.cancelada_em IS NOT NULL cancelada,v.fonte,v.referencia,t.numero,
 CASE WHEN v.cancelada_em IS NOT NULL THEN 'Cancelada' WHEN v.cortesia THEN 'Cortesia' WHEN pg.recebido>=v.total THEN 'Recebida' WHEN pg.recebido>0 THEN 'Parcial' ELSE 'A receber' END situacao,
 CASE WHEN v.cancelada_em IS NOT NULL THEN 'Cancelado' WHEN current_date<v.inicio THEN 'Agendado' WHEN current_date>=v.fim THEN 'Encerrado' ELSE 'Vigente' END vigencia
 FROM com_vendas v JOIN parceiros p ON p.id=v.parceiro LEFT JOIN fin_titulos t ON t.id=v.titulo
 LEFT JOIN LATERAL(SELECT sum(b.valor) recebido FROM fin_parcelas pc JOIN fin_baixas b ON b.parcela_id=pc.id AND b.estornada_em IS NULL WHERE pc.titulo_id=t.id) pg ON true
 WHERE v.entidade=ANY($1) AND CASE $2 WHEN 'socio' THEN plano IS NOT NULL WHEN 'loja' THEN produto IS NOT NULL ELSE setor IS NOT NULL END ORDER BY v.criado_em DESC`,
    [ids, tipo],
  );
  return (
    <main>
      <h1>{nomes[tipo]}</h1>
      {tipo === "socio" && (
        <RotinaForm action={cadastro("plano")} botao="Cadastrar plano">
          {entidade}
          <Campo nome="nome" label="Plano" />
          <Campo nome="meses" label="Duração em meses" tipo="number" min={1} />
          {preco}
        </RotinaForm>
      )}
      {tipo === "bilheteria" && (
        <>
          <RotinaForm action={cadastro("evento")} botao="Criar evento">
            {entidade}
            <Campo nome="nome" label="Evento" />
            <Campo tipo="date" nome="dia" label="Data" />
          </RotinaForm>
          <RotinaForm action={cadastro("setor")} botao="Cadastrar setor">
            {entidade}
            <Escolha nome="evento" label="Evento" opcoes={eventos} />
            <Campo nome="nome" label="Setor" />
            <Campo nome="capacidade" label="Capacidade" tipo="number" min={1} />
            {preco}
          </RotinaForm>
        </>
      )}
      {tipo === "loja" && (
        <RotinaForm action={cadastro("produto")} botao="Incluir no catálogo">
          {entidade}
          <Escolha
            nome="item"
            label="Produto do estoque"
            opcoes={await query<Opcao>(
              "SELECT id,descricao nome FROM est_itens WHERE ativo AND NOT controla_lote AND NOT controla_validade ORDER BY descricao",
            )}
          />
          <Escolha
            nome="local"
            label="Estoque da loja"
            opcoes={await query<Opcao>(
              "SELECT id,nome FROM est_locais WHERE ativo ORDER BY nome",
            )}
          />
          {preco}
          <label>
            <input type="checkbox" name="licenciado" /> Licenciado
          </label>
        </RotinaForm>
      )}
      <h2>{tipo === "socio" ? "Adesão ou renovação" : "Nova venda"}</h2>
      <RotinaForm action={cadastro("vender")} botao="Confirmar">
        {entidade}
        <input type="hidden" name="chave" value={randomUUID()} />
        <input type="hidden" name="tipo" value={tipo} />
        <Escolha nome="parceiro" label="Pessoa ou parceiro" opcoes={pessoas} />
        <Escolha
          nome="oferta"
          label={
            tipo === "socio"
              ? "Plano"
              : tipo === "loja"
                ? "Produto e local"
                : "Evento e setor"
          }
          opcoes={ofertas}
        />
        {tipo === "socio" ? (
          <Campo
            nome="inicio"
            label="Início solicitado"
            tipo="date"
            valor={hoje}
          />
        ) : (
          <Campo
            nome="quantidade"
            label="Quantidade"
            tipo="number"
            min={1}
            valor={1}
          />
        )}
        {tipo === "bilheteria" && (
          <label>
            <input type="checkbox" name="cortesia" /> Cortesia
          </label>
        )}
        <Campo nome="fonte" label="Sistema de origem" valor="Portal CRAC" />
        <Campo nome="referencia" label="Referência externa" opcional />
        <Escolha
          nome="natureza"
          label="Natureza da receita"
          opcoes={nat}
          opcional={tipo === "bilheteria"}
        />
        <Escolha
          nome="centro"
          label="Centro de custo"
          opcoes={centros}
          opcional={tipo === "bilheteria"}
        />
        <Campo nome="vencimento" label="Vencimento" tipo="date" valor={hoje} />
      </RotinaForm>
      <h2>Histórico</h2>
      <Tabela
        colunas={[
          "Pessoa",
          "Quantidade",
          "Total (R$)",
          "Origem",
          "Título",
          "Financeiro",
          ...(tipo === "socio" ? ["Vigência"] : []),
          "Operação",
        ]}
        linhas={vendas.map((v) => [
          v.nome,
          v.quantidade,
          v.total,
          [v.fonte, v.referencia].filter(Boolean).join(" · "),
          v.numero,
          v.situacao,
          ...(tipo === "socio"
            ? [[v.inicio, v.fim, v.vigencia].join(" · ")]
            : []),
          v.cancelada ? (
            "Cancelada"
          ) : (
            <RotinaForm
              key={v.id}
              action={cadastro("cancelar")}
              botao="Cancelar"
            >
              <input type="hidden" name="entidade" value={v.entidade} />
              <input type="hidden" name="venda" value={v.id} />
              <Campo nome="motivo" label="Motivo" />
            </RotinaForm>
          ),
        ])}
      />
    </main>
  );
}
