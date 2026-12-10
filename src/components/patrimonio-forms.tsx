"use client";
import { useActionState, useState, type ReactNode } from "react";
import {
  acaoBemAction, acaoImovelAction, acaoManutencaoAction, salvarBemAction, salvarImovelAction, salvarManutencaoAction, salvarParametrosAction, type Estado,
} from "@/server/actions/patrimonio";
import { CATEGORIAS_BEM, CATEGORIAS_IMOVEL, ORGANIZACOES, SITUACOES_IMOVEL, TIPOS_DOCUMENTO, TIPOS_MANUTENCAO, VINCULOS } from "@/lib/patrimonio/regras";

type Op = { id: string; nome: string };
type Acao = (s: Estado, f: FormData) => Promise<Estado>;
const ACOES: Record<"imovel" | "bem" | "manutencao", Acao> = { imovel: acaoImovelAction, bem: acaoBemAction, manutencao: acaoManutencaoAction };
const br2 = (v: number | null | undefined) => (v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const novaChave = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);

/** Formulário de uma ação (documento, vínculo, situação, transferência...). Os campos vêm como children. */
export function FormAcao({ alvo, id, acao, rotulo, children, perigo, inline, extra, arquivo, chave }: {
  alvo: "imovel" | "bem" | "manutencao"; id: string; acao: string; rotulo: string; children?: ReactNode; perigo?: boolean; inline?: boolean;
  extra?: Record<string, string>; arquivo?: boolean; chave?: boolean;
}) {
  const [estado, act, pendente] = useActionState(ACOES[alvo], null);
  const [k] = useState(novaChave);
  return (
    <form action={act} className={inline ? "toolbar" : "stack"} encType={arquivo ? "multipart/form-data" : undefined} data-acao={acao}>
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="acao" value={acao} />
      {chave && <input type="hidden" name="chave" value={k} />}
      {chave && <input type="hidden" name="chave_envio" value={k} />}
      {extra && Object.entries(extra).map(([n, v]) => <input key={n} type="hidden" name={n} value={v} />)}
      {children}
      <div className={inline ? undefined : "toolbar"}><button className={`btn btn-sm ${perigo ? "btn-danger" : inline ? "btn-ghost" : ""}`} disabled={pendente}>{pendente ? "..." : rotulo}</button></div>
    </form>
  );
}

export type InicialImovel = {
  id: string; entidade_id: string; imovel_pai_id: string | null; nome: string; categoria: string; tipo_vinculo: string; proprietario_id: string | null;
  responsavel_id: string | null; endereco: string | null; cidade: string | null; uf: string | null; cep: string | null; matricula: string | null; area_m2: number | null;
  situacao: string; observacoes: string | null;
} | null;

export function ImovelForm({ inicial, chave, opcoes, pai }: {
  inicial: InicialImovel; chave: string; pai?: string | null;
  opcoes: { entidades: Op[]; imoveis: (Op & { entidade_id: string })[]; parceiros: Op[]; usuarios: Op[] };
}) {
  const [estado, act, pendente] = useActionState(salvarImovelAction, null);
  const [vinculo, setVinculo] = useState(inicial?.tipo_vinculo ?? "proprio");
  const [paiId, setPaiId] = useState(inicial?.imovel_pai_id ?? pai ?? "");
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial?.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="card stack">
        <h2>Identificação</h2>
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Nome<input name="nome" required minLength={2} maxLength={120} defaultValue={inicial?.nome ?? ""} placeholder="Estádio Genervino da Fonseca, Loja 2..." /></label>
          <label>Categoria<select name="categoria" defaultValue={inicial?.categoria ?? "estadio"}>{Object.entries(CATEGORIAS_IMOVEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Situação<select name="situacao" defaultValue={inicial?.situacao ?? "em_uso"}>{Object.entries(SITUACOES_IMOVEL).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select></label>
        </div>
        <div className="form-row">
          {opcoes.entidades.length > 1
            ? <label>Entidade<select name="entidade_id" defaultValue={inicial?.entidade_id ?? opcoes.entidades[0]?.id}>{opcoes.entidades.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
            : <input type="hidden" name="entidade_id" value={inicial?.entidade_id ?? opcoes.entidades[0]?.id ?? ""} />}
          <label style={{ gridColumn: "span 2" }}>Espaço dentro de (deixe em branco se for um imóvel)
            <select name="imovel_pai_id" value={paiId} onChange={(e) => setPaiId(e.target.value)}>
              <option value="">É um imóvel</option>
              {opcoes.imoveis.filter((i) => i.id !== inicial?.id).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </select>
          </label>
          <label>Responsável<select name="responsavel_id" defaultValue={inicial?.responsavel_id ?? ""}><option value="">Eu</option>{opcoes.usuarios.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
        </div>
      </div>
      <div className="card stack">
        <h2>Vínculo e localização</h2>
        <div className="form-row">
          <label>Tipo de vínculo<select name="tipo_vinculo" value={vinculo} onChange={(e) => setVinculo(e.target.value)}>{Object.entries(VINCULOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {vinculo !== "proprio" && (
            <label style={{ gridColumn: "span 2" }}>Proprietário (cadastro de parceiros){paiId ? " · opcional no espaço" : ""}
              <select name="proprietario_id" defaultValue={inicial?.proprietario_id ?? ""} required={!paiId}>
                <option value="">Escolha</option>{opcoes.parceiros.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </label>
          )}
          <label>Área (m²)<input name="area_m2" inputMode="decimal" defaultValue={inicial?.area_m2 != null ? inicial.area_m2.toLocaleString("pt-BR") : ""} /></label>
        </div>
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Endereço<input name="endereco" maxLength={300} defaultValue={inicial?.endereco ?? ""} /></label>
          <label>Cidade<input name="cidade" maxLength={80} defaultValue={inicial?.cidade ?? (inicial ? "" : "Catalão")} /></label>
          <label>UF<input name="uf" maxLength={2} defaultValue={inicial?.uf ?? (inicial ? "" : "GO")} style={{ textTransform: "uppercase" }} /></label>
        </div>
        <div className="form-row">
          <label>CEP<input name="cep" inputMode="numeric" maxLength={9} defaultValue={inicial?.cep ?? ""} /></label>
          <label>Matrícula (cartório)<input name="matricula" maxLength={80} defaultValue={inicial?.matricula ?? ""} /></label>
        </div>
        <label>Observações<textarea name="observacoes" rows={2} maxLength={2000} defaultValue={inicial?.observacoes ?? ""} /></label>
      </div>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : inicial ? "Salvar alterações" : "Cadastrar"}</button></div>
    </form>
  );
}

/** Campos do documento (dentro de FormAcao com arquivo). */
export function CamposDocumento({ substitui }: { substitui?: { id: string; tipo: string } }) {
  return (
    <>
      {substitui && <input type="hidden" name="substitui_id" value={substitui.id} />}
      <div className="form-row">
        <label>Tipo<select name="tipo" defaultValue={substitui?.tipo ?? "alvara"}>{Object.entries(TIPOS_DOCUMENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Número<input name="numero" maxLength={80} /></label>
        <label>Emissão<input type="date" name="emissao" /></label>
        <label>Validade<input type="date" name="validade" /></label>
      </div>
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Descrição<input name="descricao" maxLength={300} /></label>
        <label style={{ gridColumn: "span 2" }}>Arquivo (PDF, imagem ou Word, até 5 MB)<input type="file" name="arquivo" accept=".pdf,image/*,.docx" /></label>
      </div>
    </>
  );
}

export type InicialBem = {
  id: string; entidade_id: string; descricao: string; categoria: string; plaqueta: string | null; marca: string | null; modelo: string | null; numero_serie: string | null;
  imovel_id: string | null; responsavel_id: string | null; data_aquisicao: string | null; valor_aquisicao: number | null; situacao: string; observacoes: string | null;
} | null;

export function BemForm({ inicial, chave, opcoes, local }: {
  inicial: InicialBem; chave: string; local?: string | null; opcoes: { entidades: Op[]; locais: (Op & { entidade_id: string })[]; usuarios: Op[] };
}) {
  const [estado, act, pendente] = useActionState(salvarBemAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial?.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="card stack">
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Descrição<input name="descricao" required minLength={2} maxLength={200} defaultValue={inicial?.descricao ?? ""} placeholder="Esteira ergométrica, Freezer horizontal..." /></label>
          <label>Categoria<select name="categoria" defaultValue={inicial?.categoria ?? "mobiliario"}>{Object.entries(CATEGORIAS_BEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Plaqueta<input name="plaqueta" maxLength={30} defaultValue={inicial?.plaqueta ?? ""} style={{ textTransform: "uppercase" }} /></label>
        </div>
        <div className="form-row">
          <label>Marca<input name="marca" maxLength={80} defaultValue={inicial?.marca ?? ""} /></label>
          <label>Modelo<input name="modelo" maxLength={80} defaultValue={inicial?.modelo ?? ""} /></label>
          <label>Nº de série<input name="numero_serie" maxLength={80} defaultValue={inicial?.numero_serie ?? ""} /></label>
          <label>Situação<select name="situacao" defaultValue={inicial?.situacao ?? "em_uso"}><option value="em_uso">Em uso</option><option value="guardado">Guardado</option><option value="em_manutencao">Em manutenção</option></select></label>
        </div>
        <div className="form-row">
          {opcoes.entidades.length > 1 && !inicial
            ? <label>Entidade<select name="entidade_id" defaultValue={opcoes.entidades[0]?.id}>{opcoes.entidades.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
            : <input type="hidden" name="entidade_id" value={inicial?.entidade_id ?? opcoes.entidades[0]?.id ?? ""} />}
          {inicial
            ? <label style={{ gridColumn: "span 2" }}>Local<input value={local ?? "Sem local"} disabled /><span className="small muted">Para mudar, use Transferir na ficha do bem.</span></label>
            : <label style={{ gridColumn: "span 2" }}>Imóvel ou espaço<select name="imovel_id" defaultValue=""><option value="">Sem local definido</option>{opcoes.locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>}
          <label>Responsável<select name="responsavel_id" defaultValue={inicial?.responsavel_id ?? ""}><option value="">Nenhum</option>{opcoes.usuarios.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
        </div>
        <div className="form-row">
          <label>Data de aquisição<input type="date" name="data_aquisicao" defaultValue={inicial?.data_aquisicao ?? ""} /></label>
          <label>Valor de aquisição (R$)<input name="valor_aquisicao" inputMode="decimal" defaultValue={br2(inicial?.valor_aquisicao)} /></label>
        </div>
        <label>Observações<textarea name="observacoes" rows={2} maxLength={2000} defaultValue={inicial?.observacoes ?? ""} /></label>
      </div>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : inicial ? "Salvar alterações" : "Cadastrar bem"}</button></div>
    </form>
  );
}

export type InicialManutencao = {
  id: string; imovel_id: string | null; bem_id: string | null; titulo: string; descricao: string | null; tipo: string; prioridade: string; responsavel_id: string;
  prazo: string; custo_previsto: number;
} | null;

export function ManutencaoForm({ inicial, chave, opcoes, hoje, eu, padrao, trocaResponsavel = true }: {
  inicial: InicialManutencao; chave: string; hoje: string; eu: string; padrao?: { imovel_id?: string | null; bem_id?: string | null };
  opcoes: { locais: Op[]; bens: (Op & { imovel_id: string | null })[]; usuarios: Op[] }; trocaResponsavel?: boolean;
}) {
  const [estado, act, pendente] = useActionState(salvarManutencaoAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial?.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="card stack">
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Título<input name="titulo" required minLength={3} maxLength={160} defaultValue={inicial?.titulo ?? ""} placeholder="Vazamento no vestiário visitante" /></label>
          <label>Tipo<select name="tipo" defaultValue={inicial?.tipo ?? "corretiva"}>{Object.entries(TIPOS_MANUTENCAO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Prioridade<select name="prioridade" defaultValue={inicial?.prioridade ?? "normal"}><option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></label>
        </div>
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Imóvel ou espaço<select name="imovel_id" defaultValue={inicial?.imovel_id ?? padrao?.imovel_id ?? ""}><option value="">Nenhum (só o bem)</option>{opcoes.locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
          <label style={{ gridColumn: "span 2" }}>Bem (opcional)<select name="bem_id" defaultValue={inicial?.bem_id ?? padrao?.bem_id ?? ""}><option value="">Nenhum</option>{opcoes.bens.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
        </div>
        <div className="form-row">
          <label>Responsável
            <select name="responsavel_id" required defaultValue={inicial?.responsavel_id ?? eu} disabled={!trocaResponsavel}>{opcoes.usuarios.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
            {!trocaResponsavel && <input type="hidden" name="responsavel_id" value={inicial?.responsavel_id ?? eu} />}
          </label>
          <label>Prazo<input type="date" name="prazo" required min={inicial ? undefined : hoje} defaultValue={inicial?.prazo ?? ""} /></label>
          <label>Custo previsto (R$)<input name="custo_previsto" inputMode="decimal" defaultValue={br2(inicial?.custo_previsto ?? null)} placeholder="0,00" /></label>
        </div>
        <label>Descrição<textarea name="descricao" rows={3} maxLength={4000} defaultValue={inicial?.descricao ?? ""} /></label>
      </div>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : inicial ? "Salvar alterações" : "Abrir ordem de manutenção"}</button></div>
    </form>
  );
}

export function ParametrosForm({ p, entidades }: {
  p: { organizacao: string; entidade_id: string | null; dias_alerta_documento: number; dias_alerta_locacao: number };
  entidades: (Op & { tipo: string; cnpj: string | null })[];
}) {
  const [estado, act, pendente] = useActionState(salvarParametrosAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Organização da CRAC Propriedades<select name="organizacao" defaultValue={p.organizacao}>{Object.entries(ORGANIZACOES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label style={{ gridColumn: "span 2" }}>Parte contratante nas locações (entidade)
          <select name="entidade_id" defaultValue={p.entidade_id ?? ""} required>
            <option value="" disabled>Escolha</option>
            {entidades.map((e) => <option key={e.id} value={e.id}>{e.nome} · {e.tipo === "clube" ? "clube" : e.tipo === "propriedades" ? "propriedades" : "outra"}{e.cnpj ? "" : " · sem CNPJ"}</option>)}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>Alerta de documento (dias antes)<input name="dias_alerta_documento" inputMode="numeric" defaultValue={p.dias_alerta_documento} /></label>
        <label>Alerta de fim de locação (dias antes)<input name="dias_alerta_locacao" inputMode="numeric" defaultValue={p.dias_alerta_locacao} /></label>
      </div>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar configuração"}</button></div>
    </form>
  );
}
