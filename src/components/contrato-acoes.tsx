"use client";
import { useActionState } from "react";
import { acaoContratoAction, anexarContratoAction, processarAtivacoesAction, salvarTipoAction, enviarModeloAction } from "@/server/actions/juridico";

const ROTULO: Record<string, string> = {
  gerar_versao: "Gerar nova versão", enviar_revisao: "Enviar para revisão jurídica", devolver: "Devolver para ajustes", revisar: "Concluir revisão",
  aprovar: "Aprovar", assinar: "Registrar assinatura", cancelar: "Cancelar minuta", ativar: "Ativar ou reprocessar no financeiro",
};

/** Uma etapa do fluxo. A chave impede que a mesma confirmação, reenviada, grave de novo. */
export function AcaoContrato({ id, acao, chave, hoje, perigo }: { id: string; acao: string; chave: string; hoje?: string; perigo?: boolean }) {
  const [estado, act, pendente] = useActionState(acaoContratoAction, null);
  const motivo = acao === "devolver" || acao === "cancelar";
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="acao" value={acao} />
      <input type="hidden" name="chave" value={chave} />
      {acao === "assinar" && <label>Data da assinatura<input type="date" name="data_assinatura" required max={hoje} defaultValue={hoje} /></label>}
      {(motivo || acao === "revisar" || acao === "gerar_versao" || acao === "aprovar") && (
        <label>{motivo ? "Motivo" : acao === "gerar_versao" ? "O que mudou" : "Observação (opcional)"}
          <textarea name="motivo" rows={2} maxLength={1000} required={motivo} minLength={motivo ? 5 : undefined} />
        </label>
      )}
      <div className="toolbar"><button className={`btn btn-sm ${perigo ? "btn-danger" : ""}`} disabled={pendente}>{pendente ? "Gravando..." : `Confirmar: ${ROTULO[acao].toLowerCase()}`}</button></div>
    </form>
  );
}

export function AnexarContrato({ id }: { id: string }) {
  const [estado, act, pendente] = useActionState(anexarContratoAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {estado?.ok && <p className="alert alert-success" role="status">{estado.ok}</p>}
      <input type="hidden" name="id" value={id} />
      <div className="toolbar">
        <input type="file" name="arquivo" required accept=".pdf,image/*,.docx,.xlsx" aria-label="Arquivo" />
        <input name="descricao" maxLength={300} placeholder="Descrição (ex.: contrato assinado)" aria-label="Descrição do anexo" />
        <button className="btn btn-ghost btn-sm" disabled={pendente}>{pendente ? "Enviando..." : "Anexar"}</button>
      </div>
    </form>
  );
}

export function ProcessarAtivacoes() {
  const [estado, act, pendente] = useActionState(processarAtivacoesAction, null);
  return (
    <form action={act} className="toolbar">
      <button className="btn btn-ghost btn-sm" disabled={pendente}>{pendente ? "Processando..." : "Processar ativações do dia"}</button>
      {estado?.ok && <span className="small">{estado.ok}</span>}
      {estado?.erro && <span className="small neg">{estado.erro}</span>}
    </form>
  );
}

export function EnviarModelo({ tipos }: { tipos: { id: string; nome: string }[] }) {
  const [estado, act, pendente] = useActionState(enviarModeloAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {estado?.ok && <p className="alert alert-success" role="status">{estado.ok}</p>}
      <div className="form-row">
        <label>Tipo de contrato<select name="tipo_id" required defaultValue="">{[<option key="" value="" disabled>Escolha</option>, ...tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)]}</select></label>
        <label style={{ gridColumn: "span 2" }}>Modelo aprovado (.docx)<input type="file" name="arquivo" required accept=".docx" /></label>
      </div>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Conferindo..." : "Enviar modelo aprovado"}</button></div>
    </form>
  );
}

export function TipoForm({ t, naturezas, centros }: {
  t: { id: string; condicao_ativacao: string; regra_aditivo: string; natureza_id: string | null; centro_custo_id: string | null; financeiro: string };
  naturezas: { id: string; nome: string; tipo: string }[]; centros: { id: string; nome: string }[];
}) {
  const [estado, act, pendente] = useActionState(salvarTipoAction, null);
  const nat = naturezas.filter((n) => (t.financeiro === "receber" ? n.tipo === "receita" : n.tipo === "despesa"));
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {estado?.ok && <p className="alert alert-success" role="status">{estado.ok}</p>}
      <input type="hidden" name="id" value={t.id} />
      <div className="form-row">
        <label>Ativação financeira<select name="condicao_ativacao" defaultValue={t.condicao_ativacao}>
          <option value="assinatura">Na assinatura</option><option value="inicio_vigencia">Assinado e com a vigência iniciada</option><option value="manual">Manual, pelo financeiro</option></select></label>
        <label>No aditivo<select name="regra_aditivo" defaultValue={t.regra_aditivo}>
          <option value="substituir_abertas">Substituir parcelas em aberto a partir do efeito</option><option value="somar_novas">Manter todas e somar as novas</option></select></label>
        <label>Natureza padrão<select name="natureza_id" defaultValue={t.natureza_id ?? ""}><option value="">Definir depois</option>{nat.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select></label>
        <label>Centro de custo padrão<select name="centro_custo_id" defaultValue={t.centro_custo_id ?? ""}><option value="">Definir depois</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      </div>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : "Salvar regras"}</button></div>
    </form>
  );
}
