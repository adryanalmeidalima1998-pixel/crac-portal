import Link from "next/link";
import { AtletaLink } from "./atleta-link";
import type { Usuario } from "@/server/auth";
import { hojeBR } from "@/lib/periodo";
import { data } from "@/lib/format";
import { redirect } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { confirmarNomes, boletim } from "@/server/saude/boletim";
import type { Disponibilidade } from "@/server/saude/disponibilidade";
import { AtualizarBoletim } from "./atualizar-boletim";
import s from "./boletim-fisio.module.css";

type Dados = Awaited<ReturnType<typeof boletim>>;
const rotulo = { acompanhamento: "Em acompanhamento", restrito: "Com restrição", conferir: "A conferir", disponivel: "Disponível" };

async function salvar(form: FormData) {
  "use server";
  const u = await exigirLogin();
  const ok = await confirmarNomes(u,form).catch(() => false);
  redirect("/saude/disponibilidade?vinculos=" + (ok ? "ok" : "revisar") + "#fisioterapia");
}

export function BoletimFisio({ dados: b, dm, verElenco }: { dados: Dados; verElenco?:boolean; dm?: Disponibilidade[] }) {
  if (!b) return null;
  const situacoes = new Map(dm?.map(a => [a.atleta_id, a.situacao]));
  const conferir = (id: number | null, estado: keyof typeof rotulo) => {
    const atual = id && situacoes.get(id);
    return !!atual && estado !== "conferir" && (atual === "disponivel") !== (estado === "disponivel");
  };
  return <section id="fisioterapia" className={"card " + s.boletim} aria-labelledby="titulo-fisio">
    <div className={s.cab}>
      <div><h2 id="titulo-fisio">Boletim da Fisioterapia</h2>
        {!b.erro && <p className="small muted">Profissional · {b.atualizado}</p>}</div>
      {dm && <AtualizarBoletim />}
    </div>
    {b.erro ? <p role="status">Boletim indisponível. Confira a conexão, o acesso e o formato da planilha com a TI.</p> : <>
      {b.falha && <p className={s.aviso} role="status">A consulta falhou. Exibindo a última leitura bem-sucedida.</p>}
      {b.de !== hojeBR().iso && <p className={s.aviso}>Há registros de outra data. Confirme a atualização com a Fisioterapia.</p>}
      {b.atletas.length > 0 && <div className={s.resumo}>
        <span><b>{b.disponiveis}</b> {b.disponiveis === 1 ? "disponível" : "disponíveis"}</span>
        <span><b>{b.acompanhados}</b> em acompanhamento ou com restrição</span>
        {b.atletas.some(a => a.estado === "conferir") && <span><b>{b.atletas.filter(a => a.estado === "conferir").length}</b> a conferir</span>}
      </div>}
      {dm && <p className="small muted">{b.atletas.filter(a=>a.id).length} vinculados ao elenco · {b.semInforme} sem boletim vinculado{verElenco && <> · <Link href="/futebol/profissional">Ver elenco</Link></>}</p>}
      {!!b.duplicados && <p className={s.aviso}>Nomes duplicados na origem ficaram fora dos totais. Confira a planilha.</p>}
      {!!b.pendencias && <p className={s.aviso}>{b.atletas.some(a => !a.id)
        ? "O boletim inclui os nomes originais da planilha. Falta confirmar " + b.pendencias + " vínculo(s) com o elenco para comparar com o DM."
        : "Há registros sem vínculo confirmado. Esta visão inclui somente os atletas identificados."}</p>}
      {!!b.semInforme && !b.pendencias && <p className="small muted">Sem registro na planilha · {b.semInforme}</p>}
      <div className={s.casos}>
        {b.atletas.filter(a => a.estado !== "disponivel" || conferir(a.id, a.estado) || a.clinica?.revisarData).map(a => {
          const c = a.clinica;
          return <article key={a.id ?? a.nome}>
            <h3><AtletaLink id={dm && a.id}>{a.nome}</AtletaLink> <small className="muted">{a.posicao || c?.posicao}</small></h3>
            {!a.id && <small className="muted">Nome da planilha · vínculo pendente</small>}
            <p>{rotulo[a.estado]} · Retorno {a.retorno ? data(a.retorno) : "a definir"}</p>
            {conferir(a.id, a.estado) && <p className={s.aviso}>Situação diferente no DM. Confirmar com a equipe.</p>}
            <Detalhes c={c} />
          </article>;
        })}
      </div>
      {!!b.disponiveis && <details><summary>Ver disponíveis na planilha ({b.disponiveis})</summary>
        <div className={s.nomes}>{b.atletas.filter(a => a.estado === "disponivel").map(a => <AtletaLink key={a.id ?? a.nome} id={dm && a.id}>{a.nome}</AtletaLink>)}</div>
      </details>}
      {dm && b.edicao.length > 0 && !b.falha && <details data-edicao-boletim="">
        <summary>Conferir nomes do elenco</summary>
        <form action={salvar} className="stack">
          <p>Selecione o nome de jogo apenas quando tiver certeza da identidade. Para retirar um vínculo manual, escolha “Sem vínculo”.</p>
          <p className="small muted">O portal guarda a escolha nas próximas leituras. A coluna opcional “ID do atleta” aceita o número do elenco sem #. Confira na planilha os números repetidos ou incompatíveis.</p>
          <div className={s.opcoes}>
            {b.edicao.map(e => <label key={e.hash}>{e.nome} · {e.posicao}
              {e.pendente && e.idPortal !== null && <small className={s.aviso}>Conferir ID na planilha {e.idPortal > 0 ? "#"+e.idPortal : "(inválido)"}</small>}
              {e.pendente && e.idPortal === null && !e.sugestao && <small className="muted">Identidade a conferir</small>}
              {e.sugestao && <small className={s.dica}>Sugestão por nome e posição · {b.opcoes.find(a=>a.id===e.sugestao)?.nome}</small>}
              <select name={"vinculo-"+e.hash+"-"+e.versao} defaultValue={e.id}>
                <option value={0}>Sem vínculo</option>
                {e.id > 0 && !b.opcoes.some(a=>a.id===e.id) && <option value={e.id}>Fora do elenco</option>}
                {[...b.opcoes].sort((a,c)=>Number(c.id===e.sugestao)-Number(a.id===e.sugestao)).map(a => <option key={a.id} value={a.id}>{a.id===e.sugestao && "Sugestão · "}{a.nome} · {a.posicao} · #{a.id}</option>)}
              </select>
            </label>)}
          </div>
          <label><input type="checkbox" name="conferi" value="sim" required /> Conferi os vínculos selecionados</label>
          <button className="btn">Salvar vínculos</button>
        </form>
      </details>}
      <p className="small muted">Consulta em {b.consulta} · Brasília. {dm && "Consulta automática a cada 65 segundos nesta tela. Leituras são reutilizadas por até um minuto. "}O boletim não altera a liberação do DM.</p>
    </>}
  </section>;
}

function Detalhes({ c }: { c: import("@/lib/saude/boletim").Registro["clinica"] | null }) {
  return <>{c?.revisarData && <p className={s.aviso}>Conferir data da lesão e dias de afastamento.</p>}
            {c && <details><summary>Detalhes clínicos</summary>
              <dl>{[["Situação",c.status], ["Lesão", c.lesao], ["Lado",c.lado], ["Data da lesão",c.inicio],
                ["Dias de afastamento",c.dias], ["Fase",c.fase], ["Previsão",c.previsao], ["Restrição",c.restricao],
                ["Revisar em",c.revisar]].filter(([,v]) => v).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            </details>}</>;
}

export async function BoletimAtleta({u,id}: {u:Usuario; id:number}) {
  const b = await boletim(u).catch(()=>null);
  if (!b || b.erro) return null;
  const a = b.atletas.find(linha=>linha.id===id);
  if (!a) return null;
  const [dia,hora] = a.atualizado.split("T");
  return <section className={"card "+s.boletim} aria-label="Fisioterapia do atleta">
    <div className={s.cab}>
      <div><h2>Fisioterapia · {rotulo[a.estado]}</h2>
        <p className="small muted">{data(dia)}{hora && " às "+hora.slice(0,5)} · Profissional
          {a.retorno && " · Retorno previsto em "+data(a.retorno)}</p></div>
      <Link href="/saude/disponibilidade#fisioterapia" className="btn btn-ghost btn-sm">Ver boletim</Link>
    </div>
    {(b.falha || dia !== hojeBR().iso) && <p className={s.aviso}>Último informe disponível. Confirme a atualização com a Fisioterapia.</p>}
    <Detalhes c={a.clinica}/>
    <p className="small muted">A liberação esportiva é registrada separadamente pelo DM.</p>
  </section>;
}
