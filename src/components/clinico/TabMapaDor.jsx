'use client'
// Aba "Mapa de dor e ficha da fisio" do departamento médico.
// Recebe as fontes por props para funcionar em qualquer portal (Guarani, CRAC).
import { useEffect, useMemo, useState } from 'react'
import MapaDorCorpo from './MapaDorCorpo'
import { agregarDor } from '@/lib/saude/mapa-dor.mjs'
import { alertasClinicos, relatosDoAtleta, restricaoAtiva, TESTES, RESTRICOES } from '@/lib/saude/ligacao-clinica.mjs'

const dia = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—'
const campo = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const rotulo = 'block text-xs font-semibold text-slate-600'

export default function TabMapaDor({ players = [], dmLogs = [], dmCasos = [], carregarQuestionario, api, podeEditar = true, hoje }) {
  const nomes = useMemo(() => [...new Set(players.map(p => p.nome || p.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [players])
  const idDe = nome => players.find(p => (p.nome || p.name) === nome)?.id || null
  const [atleta, setAtleta] = useState('')
  const [questionario, setQuestionario] = useState([])
  const [ficha, setFicha] = useState({ restricoes: [], ocorrencias: [] })
  const [erro, setErro] = useState(''), [aviso, setAviso] = useState(''), [carregando, setCarregando] = useState(true)
  const [recarga, setRecarga] = useState(0)
  const [formR, setFormR] = useState(null), [formO, setFormO] = useState(null), [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let vivo = true
    Promise.all([
      api.listar(),
      carregarQuestionario ? carregarQuestionario().catch(() => { if (vivo) setAviso('O questionário diário não carregou agora: o mapa mostra só DM e testes.'); return [] }) : Promise.resolve([]),
    ]).then(([f, q]) => { if (vivo) { setFicha({ restricoes: f.restricoes || [], ocorrencias: f.ocorrencias || [] }); setQuestionario(q || []); setErro('') } })
      .catch(e => { if (vivo) setErro(e.message || 'Não foi possível carregar a ficha.') })
      .finally(() => { if (vivo) setCarregando(false) })
    return () => { vivo = false }
  }, [api, carregarQuestionario, recarga])

  const relatos = useMemo(() => relatosDoAtleta(atleta, { questionario, dmLogs, dmCasos, ocorrencias: ficha.ocorrencias }), [atleta, questionario, dmLogs, dmCasos, ficha.ocorrencias])
  const agregado = useMemo(() => agregarDor(relatos, { hoje, dias: 60 }), [relatos, hoje])
  const alertas = useMemo(() => alertasClinicos({ ...ficha, hoje, atleta: atleta || undefined }), [ficha, hoje, atleta])
  const lesoes = atleta ? dmCasos.filter(c => (c.jogador || '').trim().toLowerCase() === atleta.trim().toLowerCase()) : []
  const restricoes = ficha.restricoes.filter(r => !atleta || r.atleta === atleta)
  const ocorrencias = ficha.ocorrencias.filter(o => !atleta || o.atleta === atleta)

  async function salvar(tipo, corpo) {
    setSalvando(true); setErro('')
    try { await api.criar(tipo, corpo); setFormR(null); setFormO(null); setRecarga(n => n + 1) }
    catch (e) { setErro(e.message || 'Não foi possível salvar.') } finally { setSalvando(false) }
  }
  async function acao(tipo, id, nome, pergunta) {
    if (pergunta && !window.confirm(pergunta)) return
    setErro('')
    try { await api.acao(tipo, id, nome); setRecarga(n => n + 1) } catch (e) { setErro(e.message || 'Não foi possível atualizar.') }
  }

  return (
    <div className="space-y-5">
      {erro && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
      {aviso && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{aviso}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className={rotulo}>Atleta
            <select value={atleta} onChange={e => setAtleta(e.target.value)} className={campo} style={{ minWidth: 240 }}>
              <option value="">Elenco todo</option>
              {nomes.map(n => <option key={n}>{n}</option>)}
            </select>
          </label>
          {podeEditar && <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setFormO({ atleta, data: hoje, teste: TESTES[0], regiao: '', intensidade: '', interrompeu: false, observacao: '' })} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white">Registrar dor em teste</button>
            <button type="button" onClick={() => setFormR({ atleta, restricao: RESTRICOES[0], regiao: '', inicio: hoje, fim: '', observacao: '' })} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold">Nova restrição</button>
          </div>}
        </div>
      </section>

      {alertas.length > 0 && <section className="rounded-2xl border-2 border-red-200 bg-red-50 p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-red-800">Pendências clínicas {atleta ? `de ${atleta}` : 'do elenco'}</h3>
        <ul className="mt-3 space-y-2">{alertas.map(a => <li key={a.tipo + a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
          <div className="min-w-0"><p className="text-sm"><b>{a.atleta}</b> · {a.texto}</p><p className="text-sm font-semibold text-slate-900">→ {a.acao}</p></div>
          {podeEditar && a.tipo === 'teste' && <button type="button" onClick={() => acao('ocorrencia', a.id, 'liberar', `Confirmar a liberação clínica de ${a.atleta}?`)} className="rounded-lg px-3 py-1.5 text-xs font-bold" style={{ background: '#16a34a', color: '#fff' }}>Liberar</button>}
          {podeEditar && a.tipo === 'restricao' && <button type="button" onClick={() => acao('restricao', a.id, 'encerrar', `Encerrar hoje a restrição de ${a.atleta}?`)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold">Encerrar</button>}
        </li>)}</ul>
      </section>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="mb-1 text-base font-black">Mapa de dor {atleta ? `· ${atleta}` : '· elenco'}</h3>
        <p className="mb-4 text-xs text-slate-500">Alimentado pelo questionário diário, pelas queixas registradas no DM e pela dor em testes.</p>
        {carregando ? <p className="text-sm text-slate-500">Carregando…</p> : <MapaDorCorpo agregado={agregado} />}
      </section>

      {atleta && <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-black">Ficha da fisio · lesões</h3>
          {!lesoes.length && <p className="mt-2 text-sm text-slate-500">Sem casos registrados no DM nesta temporada.</p>}
          <ul className="mt-2 space-y-2">{lesoes.map(c => <li key={c.id} className="rounded-xl bg-slate-50 p-3 text-sm">
            <p className="font-semibold">{c.diagnostico || c.tipo_lesao || 'Caso'} · {c.parte_corporal || 'região não informada'}{c.membro ? ` (${c.membro})` : ''}</p>
            <p className="text-xs text-slate-500">{c.status || '—'} · entrada {dia(c.data_entrada || c.data_lesao)}{c.previsao_retorno ? ` · retorno previsto ${dia(c.previsao_retorno)}` : ''}</p>
          </li>)}</ul>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-black">Ficha da fisio · restrições</h3>
          {!restricoes.length && <p className="mt-2 text-sm text-slate-500">Nenhuma restrição registrada.</p>}
          <ul className="mt-2 space-y-2">{restricoes.map(r => <li key={r.id} className={`rounded-xl p-3 text-sm ${restricaoAtiva(r, hoje) ? 'bg-amber-50' : 'bg-slate-50 text-slate-500'}`}>
            <p className="font-semibold">{r.restricao}{r.regiao ? ` · ${r.regiao}` : ''}</p>
            <p className="text-xs">{dia(r.inicio)} a {r.fim ? dia(r.fim) : 'sem data'}{r.encerrada_em ? ` · encerrada em ${dia(r.encerrada_em)}` : restricaoAtiva(r, hoje) ? ' · ativa' : ''}</p>
            {r.observacao && <p className="mt-1 text-xs">{r.observacao}</p>}
          </li>)}</ul>
        </div>
      </section>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-black">Dor durante testes e avaliações</h3>
        {!ocorrencias.length && <p className="mt-2 text-sm text-slate-500">Nenhuma ocorrência registrada.</p>}
        <ul className="mt-2 space-y-2">{ocorrencias.map(o => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm">
          <div><p className="font-semibold">{o.atleta} · {o.teste} · {dia(o.data)}</p><p className="text-xs text-slate-600">{o.regiao}{o.intensidade != null ? ` · dor ${o.intensidade}/10` : ''}{o.interrompeu ? ' · teste interrompido' : ''}{o.observacao ? ` · ${o.observacao}` : ''}</p></div>
          <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${o.liberado_em ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'}`}>{o.liberado_em ? `Liberado em ${dia(o.liberado_em)}` : 'Aguardando liberação clínica'}</span>
        </li>)}</ul>
      </section>

      {formO && <Modal titulo="Registrar dor em teste" onFechar={() => setFormO(null)} onSalvar={() => salvar('ocorrencia', { ...formO, atleta_id: idDe(formO.atleta) })} salvando={salvando}>
        <Atleta nomes={nomes} valor={formO.atleta} onChange={v => setFormO({ ...formO, atleta: v })} />
        <label className={rotulo}>Teste ou avaliação<select className={campo} value={formO.teste} onChange={e => setFormO({ ...formO, teste: e.target.value })}>{TESTES.map(t => <option key={t}>{t}</option>)}</select></label>
        <label className={rotulo}>Data<input type="date" className={campo} value={formO.data} onChange={e => setFormO({ ...formO, data: e.target.value })} /></label>
        <label className={rotulo}>Onde doeu (região e lado)<input className={campo} value={formO.regiao} maxLength={120} placeholder="Ex.: Posterior da coxa direita" onChange={e => setFormO({ ...formO, regiao: e.target.value })} /></label>
        <label className={rotulo}>Intensidade (0 a 10)<input inputMode="decimal" className={campo} value={formO.intensidade} onChange={e => setFormO({ ...formO, intensidade: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={formO.interrompeu} onChange={e => setFormO({ ...formO, interrompeu: e.target.checked })} /> O teste foi interrompido pela dor</label>
        <label className={rotulo}>Observação clínica (só o DM vê)<textarea rows={2} className={campo} value={formO.observacao} maxLength={1000} onChange={e => setFormO({ ...formO, observacao: e.target.value })} /></label>
        <p className="text-xs text-slate-500">O atleta fica com a pendência "confirmar a liberação clínica" até o DM liberar.</p>
      </Modal>}

      {formR && <Modal titulo="Nova restrição" onFechar={() => setFormR(null)} onSalvar={() => salvar('restricao', { ...formR, atleta_id: idDe(formR.atleta) })} salvando={salvando}>
        <Atleta nomes={nomes} valor={formR.atleta} onChange={v => setFormR({ ...formR, atleta: v })} />
        <label className={rotulo}>Restrição<select className={campo} value={formR.restricao} onChange={e => setFormR({ ...formR, restricao: e.target.value })}>{RESTRICOES.map(t => <option key={t}>{t}</option>)}</select></label>
        <label className={rotulo}>Região (opcional)<input className={campo} value={formR.regiao} maxLength={120} onChange={e => setFormR({ ...formR, regiao: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className={rotulo}>Início<input type="date" className={campo} value={formR.inicio} onChange={e => setFormR({ ...formR, inicio: e.target.value })} /></label>
          <label className={rotulo}>Fim (opcional)<input type="date" className={campo} value={formR.fim} onChange={e => setFormR({ ...formR, fim: e.target.value })} /></label>
        </div>
        <label className={rotulo}>Observação<textarea rows={2} className={campo} value={formR.observacao} maxLength={1000} onChange={e => setFormR({ ...formR, observacao: e.target.value })} /></label>
      </Modal>}
    </div>
  )
}

function Atleta({ nomes, valor, onChange }) {
  return <label className={rotulo}>Atleta<select className={campo} value={valor} onChange={e => onChange(e.target.value)}><option value="">Escolha…</option>{nomes.map(n => <option key={n}>{n}</option>)}</select></label>
}

function Modal({ titulo, children, onFechar, onSalvar, salvando }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={titulo}>
    <form onSubmit={e => { e.preventDefault(); onSalvar() }} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
      <h3 className="text-lg font-black">{titulo}</h3>
      {children}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onFechar} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold">Cancelar</button>
        <button disabled={salvando} className="rounded-xl px-5 py-2 text-sm font-bold disabled:opacity-50" style={{ background: '#0f172a', color: '#fff' }}>{salvando ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </form>
  </div>
}
