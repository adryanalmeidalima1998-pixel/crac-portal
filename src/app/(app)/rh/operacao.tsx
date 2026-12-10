import { exigirArea } from "@/server/auth";
import { permite } from "@/lib/permissoes";
import { query } from "@/server/db";
import { idsEntidades } from "@/server/entidades";
import { Campo, Escolha, Tabela, type Opcao } from "@/components/rotina-campos";
import { RotinaForm } from "@/components/rotina-form";
import { gravar } from "@/server/actions/operacoes-portal";
import Link from "next/link";
const acao = (op: string) => gravar.bind(null, "rh", op);
export default async function Operacao() {
  const u = await exigirArea("rh"),
    rh = permite(u.perfil, "rh.operacao", "cadastrar"),
    aloj = permite(u.perfil, "rh.operacao", "movimentar");
  const entidades = await idsEntidades(u);
  const pessoas = rh
    ? await query<Opcao>(
        "SELECT id,nome FROM parceiros WHERE ativo AND tipo_pessoa='PF' ORDER BY nome",
      )
    : [];
  const vin = rh
    ? await query(
        "SELECT v.id,p.nome,v.setor,v.funcao,v.inicio::text,v.fim::text FROM rh_vinculos v JOIN parceiros p ON p.id=v.pessoa ORDER BY p.nome",
      )
    : [];
  const docs = rh
    ? await query(
        "SELECT d.id,p.nome pessoa,d.nome,d.validade::text,d.validade<=current_date+rp.alerta_dias alerta FROM rh_documentos d JOIN parceiros p ON p.id=d.pessoa CROSS JOIN rh_parametros rp ORDER BY d.validade",
      )
    : [];
  const escalas = rh
    ? await query(
        "SELECT p.nome,e.equipe,e.local,e.inicio::text,e.fim::text FROM rh_escalas e JOIN rh_vinculos v ON v.id=e.vinculo JOIN parceiros p ON p.id=v.pessoa ORDER BY e.inicio DESC",
      )
    : [];
  const im = aloj
    ? await query<Opcao>(
        "SELECT id,nome FROM pat_imoveis WHERE entidade_id=ANY($1) AND situacao<>'desativado' ORDER BY nome",
        [entidades],
      )
    : [];
  const quartos = aloj
    ? await query<Opcao>(
        "SELECT q.id,i.nome||' / '||q.nome||' ('||q.capacidade||' vagas)' nome FROM rh_quartos q JOIN pat_imoveis i ON i.id=q.imovel WHERE i.entidade_id=ANY($1) ORDER BY nome",
        [entidades],
      )
    : [];
  const ocupantes = aloj
    ? await query<Opcao>(
        "SELECT p.id,p.nome FROM parceiros p WHERE EXISTS(SELECT 1 FROM squad WHERE parceiro_id=p.id AND ativo) OR EXISTS(SELECT 1 FROM rh_vinculos WHERE pessoa=p.id) ORDER BY nome",
      )
    : [];
  const hist = aloj
    ? await query(
        "SELECT p.nome,i.nome unidade,q.nome quarto,o.inicio::text,o.saida::text FROM rh_ocupacoes o JOIN parceiros p ON p.id=o.pessoa JOIN rh_quartos q ON q.id=o.quarto JOIN pat_imoveis i ON i.id=q.imovel WHERE i.entidade_id=ANY($1) ORDER BY o.inicio DESC",
        [entidades],
      )
    : [];
  return (
    <main>
      <h1>Administrativo e RH</h1>
      {rh && (
        <>
          <h2>Colaboradores e lotações</h2>
          <RotinaForm action={acao("vinculo")} botao="Registrar vínculo">
            <Escolha nome="pessoa" label="Pessoa cadastrada" opcoes={pessoas} />
            <Campo nome="setor" label="Lotação" />
            <Campo nome="funcao" label="Função" />
            <Campo nome="inicio" tipo="date" label="Admissão" />
            <Campo nome="fim" tipo="date" label="Término" opcional />
          </RotinaForm>
          <Tabela
            colunas={["Pessoa", "Área", "Função", "Início", "Fim"]}
            linhas={vin.map((v) => [
              v.nome,
              v.setor,
              v.funcao,
              v.inicio,
              v.fim,
            ])}
          />
          <h2>Documentos pessoais</h2>
          <RotinaForm action={acao("documento")} botao="Arquivar documento">
            <Escolha nome="pessoa" label="Pessoa" opcoes={pessoas} />
            <Campo nome="nome" label="Documento" />
            <Campo nome="validade" tipo="date" label="Vencimento" opcional />
            <label>
              PDF (até 800 KB)
              <input
                required
                type="file"
                name="arquivo"
                accept="application/pdf"
              />
            </label>
          </RotinaForm>
          <RotinaForm action={acao("alerta")} botao="Configurar alerta">
            <Campo
              nome="dias"
              tipo="number"
              min={0}
              valor={
                (await query("SELECT alerta_dias FROM rh_parametros"))[0]
                  .alerta_dias
              }
              label="Antecedência em dias"
            />
          </RotinaForm>
          <Tabela
            colunas={["Pessoa", "Documento", "Vencimento", "Alerta"]}
            linhas={docs.map((d) => [
              d.pessoa,
              <Link key={d.id} href={`/api/rh/documentos/${d.id}`}>
                {d.nome}
              </Link>,
              d.validade,
              d.alerta ? "Conferir vencimento" : "",
            ])}
          />
          <h2>Escalas</h2>
          <RotinaForm action={acao("escala")} botao="Registrar escala">
            <Escolha
              nome="vinculo"
              label="Colaborador"
              opcoes={vin.map((v) => ({
                id: v.id,
                nome: v.nome + " · " + v.funcao,
              }))}
            />
            <Campo nome="equipe" label="Equipe" />
            <Campo nome="local" label="Local" />
            <Campo nome="inicio" tipo="datetime-local" label="Entrada" />
            <Campo nome="fim" tipo="datetime-local" label="Saída" />
          </RotinaForm>
          <Tabela
            colunas={["Pessoa", "Equipe", "Local", "Entrada", "Saída"]}
            linhas={escalas.map((e) => [
              e.nome,
              e.equipe,
              e.local,
              e.inicio,
              e.fim,
            ])}
          />
        </>
      )}
      {aloj && (
        <>
          <h2>Alojamento</h2>
          <RotinaForm action={acao("quarto")} botao="Cadastrar quarto">
            <Escolha nome="imovel" label="Imóvel do patrimônio" opcoes={im} />
            <Campo nome="nome" label="Quarto" />
            <Campo nome="capacidade" tipo="number" min={1} label="Vagas" />
          </RotinaForm>
          <RotinaForm
            action={acao("ocupar")}
            botao="Registrar entrada ou mudança"
          >
            <Escolha nome="pessoa" label="Ocupante" opcoes={ocupantes} />
            <Escolha nome="quarto" label="Quarto" opcoes={quartos} />
            <Campo nome="inicio" tipo="date" label="Entrada" />
            <Campo nome="saida" tipo="date" label="Saída" opcional />
          </RotinaForm>
          <Tabela
            colunas={["Ocupante", "Unidade", "Quarto", "Entrada", "Saída"]}
            linhas={hist.map((o) => [
              o.nome,
              o.unidade,
              o.quarto,
              o.inicio,
              o.saida,
            ])}
          />
        </>
      )}
    </main>
  );
}
