import Link from "next/link";
import { redirect } from "next/navigation";
import { GuiaSetor } from "@/components/guia-setor";
import { encerrarOutrasSessoes, exigirSessaoIndividual, PERFIS } from "@/server/auth";
import { restritos } from "@/lib/permissoes";
export const metadata={title:"Primeiros passos"};
async function encerrar(){
  "use server";
  await encerrarOutrasSessoes();
  redirect("/primeiros-passos?ok=1");
}
export default async function Guia({searchParams}:{searchParams:Promise<{ok?:string}>}){
  const u=await exigirSessaoIndividual();
  if(u.trocar_senha)redirect("/trocar-senha");
  return <main className="stack" style={{width:"min(100%,760px)",margin:"auto",padding:"clamp(16px,4vw,32px)"}}>
    <Link href={restritos.includes(u.perfil)?"/rotina":"/"}>← Início</Link>
    <h1>{PERFIS[u.perfil]}</h1>
    <section className="card stack"><h2>Primeiros passos</h2><GuiaSetor perfil={u.perfil} inteiro/></section>
    <section className="card stack"><h2>Trocar de aparelho</h2>
      <p>Conclua os lançamentos e confira se foram salvos. No celular do clube, abra o portal e use o mesmo login individual. Os registros salvos já estarão na conta.</p>
      <p>Quando entrar no aparelho novo, encerre as outras sessões aqui. Em celular compartilhado, evite salvar a senha e saia da conta ao terminar.</p>
      <Link href="/instalar">Instalar o portal no celular</Link>
      <form action={encerrar}><button className="btn btn-ghost">Encerrar sessões nos outros aparelhos</button></form>
      {(await searchParams).ok==="1"&&<p role="status">Outras sessões encerradas. Esta continua ativa.</p>}
      <form action="/api/auth/sair" method="post"><button className="btn btn-ghost">Sair deste aparelho</button></form>
    </section>
  </main>;
}
