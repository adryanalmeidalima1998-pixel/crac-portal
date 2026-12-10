import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ParametrosForm } from "@/components/patrimonio-forms";
import { permite } from "@/lib/permissoes";
import { ORGANIZACOES } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { parametros } from "@/server/patrimonio/comum";
import { entidadesDoUsuario } from "@/server/entidades";

export const metadata = { title: "Organização da CRAC Propriedades" };

export default async function Configuracao({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("patrimonio");
  if (!permite(u.perfil, "pat.patrimonio", "ver")) notFound();
  const [p, ents] = await Promise.all([parametros(), entidadesDoUsuario(u)]);
  const sp = await searchParams;
  return (
    <>
      <PageHead titulo="Organização e alertas" kicker="CRAC Propriedades" />
      {sp.ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Configuração salva.</p>}
      <div className="card stack" style={{ maxWidth: 860 }}>
        <p>
          A parte contratante das locações (o clube, no contrato) vem da entidade configurada aqui. Hoje: <strong>{p.entidade ?? "não configurada"}</strong>,
          organização <strong>{ORGANIZACOES[p.organizacao].toLowerCase()}</strong>.
        </p>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li><strong>Operação interna</strong>: a CRAC Propriedades é uma área do clube; contratos e títulos saem no CNPJ do clube.</li>
          <li><strong>Entidade própria</strong>: pessoa jurídica separada. Cadastre antes a entidade em Configurações &gt; Entidades, com tipo Propriedades e o CNPJ real, e escolha-a aqui.</li>
          <li>Enquanto estiver <strong>a confirmar</strong>, a pendência continua aberta em Configurações e as locações usam a entidade escolhida abaixo.</li>
        </ul>
        {permite(u.perfil, "pat.patrimonio", "configurar")
          ? <ParametrosForm p={p} entidades={ents.map((e) => ({ id: e.id, nome: e.nome, tipo: e.tipo, cnpj: e.cnpj }))} />
          : <p className="small muted">Só presidência e administrador alteram esta configuração. Alertas: documentos {p.dias_alerta_documento} dias, locações {p.dias_alerta_locacao} dias antes.</p>}
      </div>
    </>
  );
}
