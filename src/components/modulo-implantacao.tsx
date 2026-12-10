import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ICONES } from "@/components/icones";
import { MODULOS } from "@/lib/modulos";
import { exigirArea } from "@/server/auth";

const ETAPA: Record<string, string> = {
  compras: "Etapa 2: requisição, cotação, pedido com aprovação por alçada e recebimento que gera a conta a pagar.",
  estoque: "Etapa 2: itens por local, entradas pelo recebimento de compras, saídas por requisição, transferência, inventário e kit por atleta.",
  juridico: "Etapa 3: modelos de contrato, geração de minuta (.docx e PDF), aprovação, vigência e parcelas no Financeiro.",
  comercial: "Etapa 4: carga da planilha comercial, cotas de patrocínio, funil de negociação, propostas e contrapartidas.",
  patrimonio: "Etapa 6: depende da definição da entidade da CRAC Propriedades (pendência em Configurações).",
  rh: "Etapa posterior: colaboradores, documentos e alojamento.",
};

/** Página de um módulo ainda em implantação: mostra o que vem e o que já pode ser usado. */
export async function ModuloEmImplantacao({ id }: { id: string }) {
  const m = MODULOS.find((x) => x.id === id);
  if (!m) notFound();
  await exigirArea(m.area);
  const Ico = ICONES[m.icone];
  const telas = m.grupos.flatMap((g) => g.telas).filter((t) => !t.exato);
  return (
    <>
      <PageHead titulo={m.nome} kicker={m.descricao} />
      <div className="card stack" style={{ maxWidth: 820 }}>
        <div className="toolbar"><span className="modulo-ico"><Ico aria-hidden /></span><span className="badge badge-muted">Em implantação</span></div>
        <p>{ETAPA[m.id] ?? "Módulo planejado."}</p>
        <ul className="plano-lista">
          {telas.map((t) => {
            const I = ICONES[t.icone];
            return (
              <li key={t.href}>
                <I aria-hidden style={{ width: 18, height: 18, color: "var(--accent)" }} />
                {t.breve ? <span>{t.label} <span className="small muted">· em construção</span></span> : <Link href={t.href}>{t.label} <span className="small muted">· já disponível</span></Link>}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
