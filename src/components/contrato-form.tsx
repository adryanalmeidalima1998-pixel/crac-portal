"use client";
import { useActionState, useState } from "react";
import { salvarContratoAction } from "@/server/actions/juridico";
import { CONDICOES, PERIODICIDADE, cronograma, extenso, type Condicao, type Especie } from "@/lib/juridico/contratos";

type Tipo = { id: string; codigo: string; nome: string; financeiro: "receber" | "pagar" | "nenhum"; condicao_ativacao: Condicao; papel_clube: string; papel_parte: string; natureza_id: string | null; centro_custo_id: string | null };
type Op = { id: string; nome: string };
export type InicialContrato = {
  id: string | null; especie: Especie; contrato_pai_id: string | null; pai_numero: string | null; tipo_id: string; entidade_id: string;
  partes: { parceiro_id: string; papel: string; representante: string | null }[]; objeto: string; vigencia_inicio: string; vigencia_fim: string | null; data_efeito: string | null;
  valor_total: number; parcelas_qtd: number | null; primeiro_vencimento: string | null; intervalo_meses: number; forma_pagamento: string | null; reajuste: string | null;
  foro: string | null; clausulas_especificas: string | null; natureza_id: string | null; centro_custo_id: string | null; versao_atual: number;
  oportunidade_id?: string | null; oportunidade_rotulo?: string | null;
  imovel_id?: string | null; imovel_rotulo?: string | null; entidade_rotulo?: string | null;
  atleta_id?: number | null; atleta_rotulo?: string | null;
};

const num = (s: string) => { const t = (s ?? "").trim(); if (!t) return NaN; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
const br2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (iso: string) => iso.split("-").reverse().join("/");

/** Gerar minuta (ou ajustar o rascunho): tipo, partes cadastradas, objeto, vigência, valores, pagamento, anexos e cláusulas. */
export function ContratoForm({ chave, inicial, opcoes }: {
  chave: string; inicial: InicialContrato;
  opcoes: { tipos: Tipo[]; parceiros: (Op & { documento: string | null })[]; entidades: Op[]; naturezas: (Op & { tipo: string })[]; centros: Op[] };
}) {
  const [estado, acao, pendente] = useActionState(salvarContratoAction, null);
  const novo = !inicial.id;
  const filho = inicial.especie !== "contrato";
  const [tipoId, setTipoId] = useState(inicial.tipo_id || opcoes.tipos[0]?.id || "");
  const tipo = opcoes.tipos.find((t) => t.id === tipoId);
  const [f, setF] = useState({
    entidade_id: inicial.entidade_id || opcoes.entidades[0]?.id || "", objeto: inicial.objeto, vigencia_inicio: inicial.vigencia_inicio, vigencia_fim: inicial.vigencia_fim ?? "",
    data_efeito: inicial.data_efeito ?? "", valor_total: inicial.valor_total ? br2(inicial.valor_total) : "", parcelas_qtd: inicial.parcelas_qtd ? String(inicial.parcelas_qtd) : "",
    primeiro_vencimento: inicial.primeiro_vencimento ?? "", intervalo_meses: String(inicial.intervalo_meses || 1), forma_pagamento: inicial.forma_pagamento ?? "",
    reajuste: inicial.reajuste ?? "", foro: inicial.foro ?? "Catalão/GO", clausulas_especificas: inicial.clausulas_especificas ?? "",
    natureza_id: inicial.natureza_id ?? "", centro_custo_id: inicial.centro_custo_id ?? "", comentario: "",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const [partes, setPartes] = useState(inicial.partes.length ? inicial.partes.map((p) => ({ ...p, representante: p.representante ?? "" }))
    : [{ parceiro_id: "", papel: tipo?.papel_parte ?? "", representante: "" }]);
  const muda = (i: number, p: Partial<(typeof partes)[number]>) => setPartes((ps) => ps.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const valor = num(f.valor_total);
  const qtd = Math.floor(num(f.parcelas_qtd));
  let previa: { vencimento: string; valor: number }[] = [];
  let erroPrevia: string | null = null;
  if (valor > 0 && qtd > 0) {
    try { previa = cronograma(valor, qtd, f.primeiro_vencimento || f.vigencia_inicio, Number(f.intervalo_meses)); } catch (e) { erroPrevia = (e as Error).message; }
  }
  const fin = tipo?.financeiro ?? "nenhum";
  const naturezas = opcoes.naturezas.filter((n) => (fin === "receber" ? n.tipo === "receita" : n.tipo === "despesa"));

  const json = JSON.stringify({
    especie: inicial.especie, contrato_pai_id: inicial.contrato_pai_id, tipo_id: tipoId, entidade_id: f.entidade_id,
    partes: partes.map((p) => ({ parceiro_id: p.parceiro_id, papel: p.papel, representante: p.representante })),
    objeto: f.objeto, vigencia_inicio: f.vigencia_inicio, vigencia_fim: f.vigencia_fim, data_efeito: f.data_efeito,
    valor_total: Number.isFinite(valor) ? valor : 0, parcelas_qtd: f.parcelas_qtd, primeiro_vencimento: f.primeiro_vencimento, intervalo_meses: Number(f.intervalo_meses),
    forma_pagamento: f.forma_pagamento, reajuste: f.reajuste, foro: f.foro, clausulas_especificas: f.clausulas_especificas, natureza_id: f.natureza_id, centro_custo_id: f.centro_custo_id,
    oportunidade_id: inicial.oportunidade_id ?? null, imovel_id: inicial.imovel_id ?? null, atleta_id: inicial.atleta_id ?? null,
  });

  return (
    <form action={acao} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      <input type="hidden" name="dados_json" value={json} />

      <div className="card stack">
        <h2>{filho ? `${inicial.especie === "aditivo" ? "Aditivo" : "Distrato"} do contrato ${inicial.pai_numero}` : "Tipo e partes"}</h2>
        <div className="form-row">
          <label>Tipo de contrato
            <select value={tipoId} disabled={filho || !novo || !!inicial.imovel_id || !!inicial.atleta_id} onChange={(e) => { setTipoId(e.target.value); const t = opcoes.tipos.find((x) => x.id === e.target.value); setPartes((ps) => ps.map((p, i) => (i === 0 && t ? { ...p, papel: t.papel_parte } : p))); }}>
              {opcoes.tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
          {opcoes.entidades.length > 1 && !filho && !inicial.imovel_id && (
            <label>Entidade<select value={f.entidade_id} onChange={(e) => set({ entidade_id: e.target.value })}>{opcoes.entidades.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
          )}
        </div>
        {inicial.imovel_rotulo && <p className="small"><span className="badge badge-info">CRAC Propriedades</span> Locação do imóvel {inicial.imovel_rotulo}: ao salvar, a locação fica ligada a este contrato.
          Parte contratante pelo clube: <strong>{inicial.entidade_rotulo ?? "entidade configurada"}</strong> (Patrimônio &gt; Configuração).</p>}
        {inicial.atleta_rotulo && <p className="small"><span className="badge badge-info">Futebol</span> Contrato do atleta {inicial.atleta_rotulo}: ao salvar, fica na ficha dele (Futebol &gt; Elenco).</p>}
        {inicial.oportunidade_rotulo && <p className="small"><span className="badge badge-info">CRM</span> Minuta da oportunidade {inicial.oportunidade_rotulo}: ao salvar, o contrato fica vinculado a ela.</p>}
        {tipo && (
          <p className="small muted">
            Clube como <strong>{tipo.papel_clube}</strong>. Efeito financeiro: {fin === "nenhum" ? "nenhum" : fin === "receber" ? "contas a receber" : "contas a pagar"}
            {fin !== "nenhum" && <>, ativado {CONDICOES[tipo.condicao_ativacao].toLowerCase()}</>}. Gerar a minuta não cria nada no financeiro.
          </p>
        )}
        {partes.map((p, i) => (
          <div key={i} className="form-row">
            <label style={{ gridColumn: "span 2" }}>Parte {i + 1} (cadastro de parceiros)
              <select value={p.parceiro_id} required onChange={(e) => muda(i, { parceiro_id: e.target.value })}>
                <option value="" disabled>Escolha</option>
                {opcoes.parceiros.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.documento ? ` · ${x.documento}` : ""}</option>)}
              </select>
            </label>
            <label>Papel<input value={p.papel} required maxLength={40} onChange={(e) => muda(i, { papel: e.target.value })} /></label>
            <label>Representante<input value={p.representante} maxLength={160} placeholder="Nome e cargo" onChange={(e) => muda(i, { representante: e.target.value })} /></label>
            {partes.length > 1 && <div style={{ alignSelf: "end" }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => setPartes((ps) => ps.filter((_, j) => j !== i))}>Tirar</button></div>}
          </div>
        ))}
        <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setPartes((ps) => [...ps, { parceiro_id: "", papel: "Interveniente", representante: "" }])}>Adicionar parte</button></div>
        <p className="small muted">A parte precisa estar no cadastro de parceiros (Financeiro &gt; Parceiros). A primeira parte é a que recebe ou paga no financeiro.</p>
      </div>

      <div className="card stack">
        <h2>Objeto e vigência</h2>
        <label>Objeto<textarea rows={3} value={f.objeto} required minLength={5} maxLength={4000} onChange={(e) => set({ objeto: e.target.value })} /></label>
        <div className="form-row">
          {filho && <label>Data de efeito<input type="date" value={f.data_efeito} required onChange={(e) => set({ data_efeito: e.target.value, vigencia_inicio: f.vigencia_inicio || e.target.value })} /></label>}
          <label>Início da vigência<input type="date" value={f.vigencia_inicio} required onChange={(e) => set({ vigencia_inicio: e.target.value })} /></label>
          <label>{inicial.especie === "aditivo" ? "Novo fim da vigência (opcional)" : "Fim da vigência"}<input type="date" value={f.vigencia_fim} onChange={(e) => set({ vigencia_fim: e.target.value })} /></label>
          <label>Foro<input value={f.foro} maxLength={120} onChange={(e) => set({ foro: e.target.value })} /></label>
        </div>
      </div>

      {inicial.especie !== "distrato" && (
        <div className="card stack">
          <h2>{inicial.especie === "aditivo" ? "Novo cronograma (parcelas em aberto a partir da data de efeito)" : "Valores e pagamento"}</h2>
          <div className="form-row">
            <label>{inicial.especie === "aditivo" ? "Valor do novo cronograma (R$)" : "Valor total (R$)"}<input value={f.valor_total} inputMode="decimal" placeholder="0,00" onChange={(e) => set({ valor_total: e.target.value })} /></label>
            <label>Parcelas<input value={f.parcelas_qtd} inputMode="numeric" onChange={(e) => set({ parcelas_qtd: e.target.value })} /></label>
            <label>Periodicidade<select value={f.intervalo_meses} onChange={(e) => set({ intervalo_meses: e.target.value })}>{Object.entries(PERIODICIDADE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>1º vencimento<input type="date" value={f.primeiro_vencimento} onChange={(e) => set({ primeiro_vencimento: e.target.value })} /></label>
          </div>
          <div className="form-row">
            <label>Forma de pagamento<input value={f.forma_pagamento} maxLength={300} placeholder="Boleto, PIX, depósito..." onChange={(e) => set({ forma_pagamento: e.target.value })} /></label>
            <label>Reajuste<input value={f.reajuste} maxLength={300} placeholder="IPCA a cada 12 meses" onChange={(e) => set({ reajuste: e.target.value })} /></label>
            {fin !== "nenhum" && (
              <>
                <label>Natureza financeira<select value={f.natureza_id} onChange={(e) => set({ natureza_id: e.target.value })}><option value="">Padrão do tipo</option>{naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select></label>
                <label>Centro de custo<select value={f.centro_custo_id} onChange={(e) => set({ centro_custo_id: e.target.value })}><option value="">Padrão do tipo</option>{opcoes.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
              </>
            )}
          </div>
          {valor > 0 && <p className="small">{brl(valor)} ({extenso(valor)}){previa.length ? ` em ${previa.length} parcela(s): ${previa.slice(0, 4).map((p) => `${dBR(p.vencimento)} ${brl(p.valor)}`).join(" · ")}${previa.length > 4 ? " · ..." : ""}` : ""}</p>}
          {erroPrevia && <p className="small neg">{erroPrevia}</p>}
          {inicial.especie === "aditivo" && <p className="small muted">Parcelas já pagas (mesmo em parte) não mudam. Deixe o valor em branco se o aditivo não mexe em valores.</p>}
        </div>
      )}

      <div className="card stack">
        <h2>Cláusulas específicas e anexos</h2>
        <label>Cláusulas específicas<textarea rows={4} maxLength={20000} value={f.clausulas_especificas} placeholder="Exclusividade, contrapartidas, multas, condições próprias deste contrato..." onChange={(e) => set({ clausulas_especificas: e.target.value })} /></label>
        {novo ? <label>Anexos (PDF, imagem, Word ou Excel, até 5 MB cada)<input type="file" name="anexos" multiple accept=".pdf,image/*,.docx,.xlsx" /></label>
          : <label>O que mudou nesta versão<input value={f.comentario} name="comentario" maxLength={1000} onChange={(e) => set({ comentario: e.target.value })} /></label>}
      </div>

      <div className="toolbar">
        <button className="btn" disabled={pendente}>{pendente ? "Gerando..." : novo ? "Gerar minuta (Word e PDF)" : `Gerar versão ${inicial.versao_atual + 1}`}</button>
        <a className="btn btn-ghost" href={inicial.id ? `/juridico/contratos/${inicial.id}` : "/juridico/minutas"}>Cancelar</a>
      </div>
    </form>
  );
}
