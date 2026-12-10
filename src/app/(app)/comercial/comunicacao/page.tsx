import { exigirLogin } from "@/server/auth";
import { autorizar } from "@/server/rotinas";
import { query } from "@/server/db";
import { entidadesDoUsuario } from "@/server/entidades";
import { Escolha, Campo, Tabela, type Opcao } from "@/components/rotina-campos";
import { RotinaForm } from "@/components/rotina-form";
import { gravar } from "@/server/actions/operacoes-portal";
export default async function Page() {
  const u = await exigirLogin();
  autorizar(u, "com.pautas");
  const entidades = await entidadesDoUsuario(u),
    ids = entidades.map((e) => e.id);
  const [jogos, eventos, contra, resp, pautas] = await Promise.all([
    query<Opcao>(
      "SELECT id,data::text||' · '||adversario nome FROM fut_jogos WHERE status<>'cancelado' ORDER BY data DESC",
    ),
    query<Opcao>(
      "SELECT id,dia::text||' · '||nome nome FROM com_eventos WHERE entidade=ANY($1) ORDER BY dia DESC",
      [ids],
    ),
    query<Opcao>(
      "SELECT cp.id,p.nome||' · '||cp.descricao nome FROM com_contrapartidas cp JOIN com_oportunidades o ON o.id=cp.oportunidade_id JOIN parceiros p ON p.id=o.parceiro_id WHERE o.entidade_id=ANY($1) AND cp.status IN ('prevista','em_execucao') ORDER BY nome",
      [ids],
    ),
    query<Opcao>("SELECT id,nome FROM usuarios WHERE ativo ORDER BY nome"),
    query(
      "SELECT p.id,p.titulo,p.dia::text,p.canal,p.fase,p.anexo,p.evidencia,p.publicado_em::text,u.nome,j.adversario,e.nome evento,cp.descricao entrega FROM com_pautas p JOIN usuarios u ON u.id=p.responsavel LEFT JOIN fut_jogos j ON j.id=p.jogo LEFT JOIN com_eventos e ON e.id=p.evento LEFT JOIN com_contrapartidas cp ON cp.id=p.contrapartida WHERE p.entidade=ANY($1) ORDER BY p.dia,p.titulo",
      [ids],
    ),
  ]);
  return (
    <main>
      <h1>Calendário de comunicação</h1>
      <RotinaForm
        action={gravar.bind(null, "comunicacao", "criar")}
        botao="Criar pauta"
      >
        <Escolha nome="entidade" label="Entidade" opcoes={entidades} />
        <Campo nome="titulo" label="Pauta" />
        <Campo nome="canal" label="Canal ou CRAC TV" />
        <Campo nome="dia" tipo="date" label="Data programada" />
        <Escolha nome="responsavel" label="Responsável" opcoes={resp} />
        <Escolha nome="jogo" label="Jogo" opcoes={jogos} opcional />
        <Escolha nome="evento" label="Evento" opcoes={eventos} opcional />
        <Escolha
          nome="contrapartida"
          label="Entrega de patrocínio"
          opcoes={contra}
          opcional
        />
        <Campo tipo="url" nome="anexo" label="Link do material" opcional />
      </RotinaForm>
      <Tabela
        colunas={[
          "Data",
          "Pauta",
          "Canal",
          "Responsável",
          "Jogo ou evento",
          "Contrapartida",
          "Material",
          "Fase",
          "Publicação",
        ]}
        linhas={pautas.map((p) => [
          p.dia,
          p.titulo,
          p.canal,
          p.nome,
          [p.adversario, p.evento].filter(Boolean).join(" · "),
          p.entrega,
          p.anexo && (
            <a key="a" href={p.anexo}>
              Material
            </a>
          ),
          p.fase,
          p.evidencia ? (
            <a key="p" href={p.evidencia}>
              {p.publicado_em}
            </a>
          ) : (
            <RotinaForm
              key={p.id}
              action={gravar.bind(null, "comunicacao", "avancar")}
              botao={
                (
                  {
                    pauta: "Iniciar produção",
                    produção: "Enviar à revisão",
                    revisão: "Aprovar e programar",
                    programação: "Confirmar publicação",
                  } as Record<string, string>
                )[p.fase]
              }
            >
              <input name="id" type="hidden" value={p.id} />
              <input name="fase" type="hidden" value={p.fase} />
              {p.fase === "programação" && (
                <Campo nome="evidencia" label="URL da publicação" tipo="url" />
              )}
            </RotinaForm>
          ),
        ])}
      />
    </main>
  );
}
