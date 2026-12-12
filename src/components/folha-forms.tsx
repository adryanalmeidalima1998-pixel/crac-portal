"use client";
import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { abrirMesAction, entradaAction, salvarLinhaAction } from "@/server/actions/folha";
import { COMPONENTES, GRUPOS, type Componente } from "@/lib/folha/planilha";
import { lerValor } from "@/lib/finance/importacao";
import { mesLongo, moeda } from "@/lib/format";

export type LinhaInicial = {
  id?: string; atleta_id?:number|null; grupo: string; funcao?: string | null; nome?: string | null; remuneracao?: number | null;
  componentes?: Record<string, number>; desconto?: number | null; antecipacao?: number | null; a_pagar?: number | null;
  trct?: number | null; multa_fgts?: number | null; contrato?: string | null; observacao?: string | null;
};

const br = (v: number | null | undefined) => (v === null || v === undefined ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Formulário de uma linha da folha. A remuneração e o "a pagar" são calculados se ficarem em branco. */
export function LinhaForm({ competencia, inicial,atletas=[] }: { competencia: string; inicial: LinhaInicial;atletas?:{id:number;nome:string;posicao:string|null}[] }) {
  const [estado, acao, pendente] = useActionState(salvarLinhaAction, null);
  const [grupo, setGrupo] = useState(inicial.grupo);
  const inicialAtleta=atletas.find(a=>a.id===inicial.atleta_id);
  const [nome,setNome]=useState(inicial.nome??inicialAtleta?.nome??"");
  const [funcao,setFuncao]=useState(inicial.funcao??inicialAtleta?.posicao??"");
  const [comp, setComp] = useState<Record<string, string>>(
    Object.fromEntries((Object.keys(COMPONENTES) as Componente[]).map((k) => [k, br(inicial.componentes?.[k])])),
  );
  const [rem, setRem] = useState(br(inicial.remuneracao));
  const [desc, setDesc] = useState(br(inicial.desconto));
  const [ant, setAnt] = useState(br(inicial.antecipacao));
  const [pagar, setPagar] = useState(br(inicial.a_pagar));
  const [mostrarComp, setMostrarComp] = useState(Object.keys(inicial.componentes ?? {}).length > 0 || inicial.grupo === "Elenco");
  const somaComp = useMemo(() => Object.values(comp).reduce((a, v) => a + (lerValor(v) ?? 0), 0), [comp]);
  const remFinal = rem.trim() ? lerValor(rem) ?? 0 : somaComp;
  const pagarFinal = pagar.trim() ? lerValor(pagar) ?? 0 : Math.max(0, remFinal - (lerValor(desc) ?? 0) - (lerValor(ant) ?? 0));

  return (
    <form action={acao} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial.id ?? ""} />
      <input type="hidden" name="competencia" value={competencia} />
      <div className="form-row">
        <label>Grupo
          <select name="grupo" value={grupo} onChange={(e) => setGrupo(e.target.value)}>{GRUPOS.map((g) => <option key={g}>{g}</option>)}</select>
        </label>
        <label>{grupo === "Elenco" ? "Posição" : grupo === "Outras despesas" ? "Tipo de despesa" : "Função"}<input name="funcao" maxLength={200} value={funcao} onChange={e=>setFuncao(e.target.value)} /></label>
        <label>{grupo === "Outras despesas" ? "Fornecedor" : "Nome"}<input name="nome" maxLength={200} value={nome} onChange={e=>setNome(e.target.value)} /></label>
      </div>

      {grupo==="Elenco"&&<label>Vincular ao cadastro do atleta<select name="atleta_id" defaultValue={inicial.atleta_id??""} onChange={e=>{const a=atletas.find(x=>x.id===Number(e.target.value));if(a){setNome(a.nome);setFuncao(a.posicao??"")}}}><option value="">Sem vínculo (não entra na ficha individual)</option>{atletas.map(a=><option key={a.id} value={a.id}>{a.nome}{a.posicao?" · "+a.posicao:""} · #{a.id}</option>)}</select><small className="muted">Selecione o atleta correto. Nenhum vínculo é feito automaticamente pelo nome.</small></label>}
      <div className="form-row">
        <label>Remuneração (R$)
          <input name="remuneracao" inputMode="decimal" placeholder={somaComp > 0 ? br(somaComp) : "0,00"} value={rem} onChange={(e) => setRem(e.target.value)} />
          {somaComp > 0 && !rem.trim() && <span className="small muted">Em branco: vale a soma das partes, {moeda(somaComp)}</span>}
          {somaComp > 0 && rem.trim() && Math.abs((lerValor(rem) ?? 0) - somaComp) > 0.005 && (
            <span className="small" style={{ color: "var(--warning)" }}>As partes somam {moeda(somaComp)}, diferença de {moeda((lerValor(rem) ?? 0) - somaComp)} (ex.: CLT bruto x líquido)</span>
          )}
        </label>
        <label>Desconto (R$)<input name="desconto" inputMode="decimal" placeholder="0,00" value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        <label>Antecipação (R$)<input name="antecipacao" inputMode="decimal" placeholder="0,00" value={ant} onChange={(e) => setAnt(e.target.value)} /></label>
        <label>A pagar (R$)
          <input name="a_pagar" inputMode="decimal" placeholder={br(pagarFinal)} value={pagar} onChange={(e) => setPagar(e.target.value)} />
          <span className="small muted">{pagar.trim() ? "Valor informado" : `Em branco: o portal calcula ${moeda(pagarFinal)}`}</span>
        </label>
      </div>

      <div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMostrarComp((v) => !v)}>{mostrarComp ? "Esconder composição" : "Detalhar composição do salário"}</button>
      </div>
      {mostrarComp && (
        <div className="grid grid-3">
          {(Object.keys(COMPONENTES) as Componente[]).map((k) => (
            <label key={k}>{COMPONENTES[k]}
              <input name={`c_${k}`} inputMode="decimal" placeholder="0,00" value={comp[k]} onChange={(e) => setComp({ ...comp, [k]: e.target.value })} />
            </label>
          ))}
        </div>
      )}
      {!mostrarComp && (Object.keys(COMPONENTES) as Componente[]).map((k) => <input key={k} type="hidden" name={`c_${k}`} value={comp[k]} />)}

      <div className="form-row">
        <label>TRCT (R$)<input name="trct" inputMode="decimal" placeholder="0,00" defaultValue={br(inicial.trct)} /></label>
        <label>Multa do FGTS (R$)<input name="multa_fgts" inputMode="decimal" placeholder="0,00" defaultValue={br(inicial.multa_fgts)} /></label>
        <label>Contrato<input name="contrato" maxLength={200} defaultValue={inicial.contrato ?? ""} placeholder="Ex.: até 30/11/2027" /></label>
      </div>
      <label>Observação / pendência<textarea name="observacao" maxLength={500} rows={2} defaultValue={inicial.observacao ?? ""} placeholder="Ex.: fazer contrato, aguardar acordo..." /></label>
      <p className="small muted">Não coloque CPF, RG ou chave PIX aqui.</p>
      <div className="toolbar">
        <button className="btn" disabled={pendente}>{pendente ? "Salvando..." : inicial.id ? "Salvar alterações" : "Adicionar linha"}</button>
        <Link className="btn btn-ghost" href={`/folha?mes=${competencia}`}>Cancelar</Link>
      </div>
    </form>
  );
}

export function EntradaForm({ competencia }: { competencia: string }) {
  const [estado, acao, pendente] = useActionState(entradaAction, null);
  return (
    <form action={acao} className="stack" style={{ marginTop: 10 }}>
      {estado?.erro && <p className="alert alert-error small">{estado.erro}</p>}
      <input type="hidden" name="competencia" value={competencia} />
      <div className="form-row">
        <label>Entrada<input name="descricao" required maxLength={200} placeholder="Ex.: Cota CBF, patrocínio..." /></label>
        <label>Valor (R$)<input name="valor" required inputMode="decimal" placeholder="0,00" /></label>
      </div>
      <div><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : "Adicionar entrada"}</button></div>
    </form>
  );
}

export function NovoMesForm({ sugestao, meses, ano }: { sugestao: string; meses: string[]; ano: number }) {
  const [estado, acao, pendente] = useActionState(abrirMesAction, null);
  return (
    <form action={acao} className="card stack">
      {estado?.erro && <p className="alert alert-error">{estado.erro}</p>}
      <div className="form-row">
        <label>Mês novo<input type="month" name="competencia" required min={`${ano}-01`} max={`${ano}-12`} defaultValue={sugestao} /></label>
        <label>Começar a partir de
          <select name="base" defaultValue={meses[meses.length - 1] ?? ""}>
            <option value="">Mês em branco</option>
            {[...meses].reverse().map((m) => <option key={m} value={m}>Copiar a folha de {mesLongo(m)}</option>)}
          </select>
        </label>
      </div>
      <label className="check"><input type="checkbox" name="copiar_entradas" value="1" /> Copiar também as entradas</label>
      <p className="small muted">Copia as mesmas pessoas, funções, salários, composição, contratos e anotações. Descontos, antecipações e rescisões começam zerados; o "a pagar" volta a ser a remuneração. Depois é só ajustar quem entrou, saiu ou mudou.</p>
      <div className="toolbar">
        <button className="btn" disabled={pendente}>{pendente ? "Abrindo..." : "Abrir mês"}</button>
        <Link className="btn btn-ghost" href={`/folha?temporada=${ano}`}>Cancelar</Link>
      </div>
    </form>
  );
}
