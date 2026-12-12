import { PageHead } from "@/components/ui";
import { ContaFormUI,ImportarContas } from "@/components/conta-form";
import { exigirLogin } from "@/server/auth";
import { listarContas } from "@/server/finance/contas";
import { podeGerencial } from "@/server/finance/gerencial";
import { entidadesDoUsuario } from "@/server/entidades";
import { notFound } from "next/navigation";
export const metadata={title:"Contas bancárias"};
export default async function Contas(){
 const u=await exigirLogin();if(!podeGerencial(u,"ver"))notFound();
 const [contas,ents]=await Promise.all([listarContas(u),entidadesDoUsuario(u,true)]);
 const edita=podeGerencial(u,"orcar");
 return <><PageHead titulo="Contas bancárias" kicker="Titularidade, entidade e saldo inicial"/><p className="alert alert-info">Transcreva os dados do documento oficial, revise a prévia e confirme a titularidade. A conta incompleta da Store fica inativa. Nenhum dado bancário é preenchido por suposição.</p><div className="stack">{contas.map(c=><section className="card stack" key={c.id}><div className="card-head"><h2>{c.nome} · {c.entidade??"Legado sem entidade"}</h2><span className={c.ativo&&c.verificada?"badge badge-ok":"badge badge-atencao"}>{c.ativo&&c.verificada?"Verificada e ativa":"Pendente / inativa"}</span></div><p>{c.banco??"Banco a confirmar"} · {c.finalidade??"Finalidade a confirmar"} · {c.saldo_validado?"Saldo confirmado":"Saldo não conferido"}</p>{edita&&<details><summary>Editar / conferir dados</summary><ContaFormUI conta={c} entidades={ents}/></details>}</section>)}{edita&&<section className="card stack"><h2>Importação conferida (documento oficial)</h2><ImportarContas entidades={ents} contas={contas.map(c=>({id:c.id,entidade_id:c.entidade_id,ativo:c.ativo,nome:c.nome}))}/><details><summary>Cadastro manual</summary><ContaFormUI conta={null} entidades={ents}/></details></section>}</div></>;
}
