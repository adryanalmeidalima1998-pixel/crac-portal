'use client'
import { AtletaLink } from "@/components/atleta-link";
import { useEffect, useMemo, useState } from 'react'
import { Button, EmptyState } from '@/gfc/kit'

const TEMPORADAS = [{ id: '2027', label: 'Temporada 2027' }]
const GRAV = {
  grave: { label: 'Grave', cls: 'bg-red-50 text-red-700', bar: 'bg-red-500' },
  moderada: { label: 'Moderada', cls: 'bg-amber-50 text-amber-700', bar: 'bg-amber-500' },
  leve: { label: 'Leve', cls: 'bg-sky-50 text-sky-700', bar: 'bg-sky-500' },
}
const ORIGEM = { caso: 'Alta do DM', registros: 'Atendimentos', dossie: 'Dossiê', manual: 'Lançado à mão' }
const MEMBROS = ['', 'Direito', 'Esquerdo', 'Bilateral', 'MID', 'MIE', 'MSD', 'MSE']

const fmt = iso => {
  if (!iso) return null
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00')
  return isNaN(d) ? null : d.toLocaleDateString('pt-BR')
}
const vazio = () => ({ jogador: '', diagnostico: '', parte_corporal: '', membro: '', gravidade: 'leve', cirurgia: false, data_lesao: '', data_alta: '', dias_fora: '', conduta: '', observacoes: '' })
const iniciais = n => (n || '').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()

function Foto({ nome, url, size = 40 }) {
  return (
    <span className="grid flex-shrink-0 place-items-center overflow-hidden rounded-full bg-[#EEF2EF] ring-1 ring-[var(--gfc-border)]" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" className="h-full w-full object-cover object-top" onError={e => { e.target.style.display = 'none' }} />
        : <span className="text-[12px] font-semibold text-[#41524A]">{iniciais(nome)}</span>}
    </span>
  )
}

function Campo({ label, children, span }) {
  return (
    <label className={`block ${span ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-[12px] font-medium text-[var(--gfc-text-2)]">{label}</span>
      {children}
    </label>
  )
}
const inp = 'w-full rounded-lg border border-[var(--gfc-border)] bg-white px-3 py-2 text-[13px] text-[#0A1912] outline-none focus:border-green-500'

function EditorRegistro({ inicial, players, onClose, onSave, onDelete, salvando }) {
  const [f, setF] = useState(() => ({ ...vazio(), ...inicial, dias_fora: inicial?.dias_fora ?? '' }))
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const calc = f.data_lesao && f.data_alta ? Math.round((new Date(f.data_alta + 'T12:00:00') - new Date(f.data_lesao + 'T12:00:00')) / 86400000) + 1 : null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-[#EEF2EF] px-6 py-4">
          <p className="text-[17px] font-semibold text-[#0A1912]">{inicial?.id ? 'Editar registro' : 'Novo registro no histórico'}</p>
          <p className="text-[12.5px] text-[var(--gfc-text-2)]">Os dias fora contam da lesão até a alta. Preencha à mão se o período real for outro.</p>
        </div>
        <div className="grid flex-1 gap-4 overflow-y-auto p-6 sm:grid-cols-2">
          <Campo label="Atleta" span>
            <input list="hist-atletas" value={f.jogador} onChange={e => set('jogador', e.target.value)} className={inp} placeholder="Nome do atleta" />
            <datalist id="hist-atletas">{(players || []).map(p => <option key={p.id || p.nome} value={p.nome} />)}</datalist>
          </Campo>
          <Campo label="Lesão ou diagnóstico" span>
            <input value={f.diagnostico || ''} onChange={e => set('diagnostico', e.target.value)} className={inp} placeholder="Ex.: Lesão de LCA, lesão grau 2 do reto femoral" />
          </Campo>
          <Campo label="Região do corpo"><input value={f.parte_corporal || ''} onChange={e => set('parte_corporal', e.target.value)} className={inp} placeholder="Ex.: joelho" /></Campo>
          <Campo label="Membro">
            <select value={f.membro || ''} onChange={e => set('membro', e.target.value)} className={inp}>{MEMBROS.map(m => <option key={m} value={m}>{m || 'Não informado'}</option>)}</select>
          </Campo>
          <Campo label="Gravidade">
            <div className="flex gap-1.5">
              {Object.entries(GRAV).map(([k, g]) => (
                <button key={k} type="button" onClick={() => set('gravidade', k)}
                  className={`flex-1 rounded-lg border px-2 py-2 text-[13px] font-medium ${f.gravidade === k ? 'border-[#0A1912] bg-[#0A1912] text-white' : 'border-[var(--gfc-border)] text-[#41524A]'}`}>{g.label}</button>
              ))}
            </div>
          </Campo>
          <Campo label="Cirurgia">
            <label className="flex h-[38px] items-center gap-2 text-[13px]"><input type="checkbox" checked={!!f.cirurgia} onChange={e => set('cirurgia', e.target.checked)} /> Passou por cirurgia</label>
          </Campo>
          <Campo label="Data da lesão"><input type="date" value={f.data_lesao || ''} onChange={e => set('data_lesao', e.target.value)} className={inp} /></Campo>
          <Campo label="Data da alta"><input type="date" value={f.data_alta || ''} onChange={e => set('data_alta', e.target.value)} className={inp} /></Campo>
          <Campo label="Dias fora">
            <input type="number" min="1" value={f.dias_fora ?? ''} onChange={e => set('dias_fora', e.target.value)} className={inp} placeholder={calc ? `${calc} pelas datas` : 'Sem datas'} />
          </Campo>
          <div />
          <Campo label="Conduta" span><textarea rows={2} value={f.conduta || ''} onChange={e => set('conduta', e.target.value)} className={inp} /></Campo>
          <Campo label="Observações" span><textarea rows={3} value={f.observacoes || ''} onChange={e => set('observacoes', e.target.value)} className={inp} /></Campo>
        </div>
        <div className="flex items-center gap-2 border-t border-[#EEF2EF] bg-[#F6F8F7] px-6 py-3">
          {inicial?.id && <button type="button" onClick={() => { if (window.confirm('Apagar este registro do histórico?')) onDelete(inicial.id) }} className="text-[13px] text-red-600 hover:underline">Apagar registro</button>}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => onSave({ ...f, dias_fora: f.dias_fora === '' || f.dias_fora === calc || String(f.dias_fora) === String(calc) ? '' : f.dias_fora })} disabled={salvando || !f.jogador?.trim()}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
        </div>
      </div>
    </div>
  )
}

export default function TabHistorico({ getPhotoUrl, players, podeEditar }) {
  const [temporada, setTemporada] = useState('2027')
  const [dados, setDados] = useState({ registros: [], abertos: [] })
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [grav, setGrav] = useState('todas')
  const [editando, setEditando] = useState(null)
  const [salvando, setSalvando] = useState(false)

  async function carregar(t = temporada) {
    setCarregando(true); setErro('')
    try {
      const r = await fetch(`/api/dm/historico?temporada=${t}`)
      const d = await r.json()
      if (!r.ok) throw new Error(d.error)
      setDados({ registros: d.registros || [], abertos: d.abertos || [] })
    } catch (e) { setErro(e.message || 'Não foi possível carregar o histórico.') }
    finally { setCarregando(false) }
  }
  useEffect(() => { carregar(temporada) }, [temporada]) // eslint-disable-line react-hooks/exhaustive-deps

  async function salvar(f) {
    if (!podeEditar) return
    setSalvando(true)
    try {
      const r = await fetch('/api/dm/historico', { method: f.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, temporada }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error)
      setEditando(null); await carregar()
    } catch (e) { alert('Não foi possível salvar: ' + e.message) }
    finally { setSalvando(false) }
  }
  async function apagar(id) {
    if (!podeEditar) return
    const r = await fetch(`/api/dm/historico?temporada=${temporada}&id=${id}`, { method: 'DELETE' })
    if (r.ok) { setEditando(null); carregar() } else alert('Não foi possível apagar o registro.')
  }
  async function refazer() {
    if (!podeEditar) return
    if (!window.confirm('Montar de novo a 2026 pelos atendimentos do DM e pelo dossiê? Os registros que você editou ou lançou à mão ficam como estão.')) return
    setCarregando(true)
    await fetch('/api/dm/historico', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ temporada: '2026', acao: 'reconstruir' }) })
    carregar()
  }

  const termo = busca.trim().toLowerCase()
  const filtrados = useMemo(() => dados.registros.filter(r =>
    (grav === 'todas' || r.gravidade === grav) &&
    (!termo || [r.jogador, r.diagnostico, r.parte_corporal].some(v => String(v || '').toLowerCase().includes(termo)))
  ), [dados.registros, grav, termo])

  const atletas = useMemo(() => {
    const grupos = new Map()
    filtrados.forEach(r => {
      const chave = r.atleta_id ? `atleta:${r.atleta_id}` : `nome:${r.jogador}`
      if (!grupos.has(chave)) grupos.set(chave, [])
      grupos.get(chave).push(r)
    })
    return Array.from(grupos, ([chave, lista]) => ({
      chave, nome: lista[0].jogador, atletaId: lista[0].atleta_id, lista,
      dias: lista.reduce((s, r) => s + (r.dias_fora || 0), 0),
      ultima: lista.map(r => r.data_lesao || r.data_entrada || '').sort().slice(-1)[0],
    })).sort((a, b) => (b.ultima || '').localeCompare(a.ultima || '') || a.nome.localeCompare(b.nome))
  }, [filtrados])

  const totalDias = filtrados.reduce((s, r) => s + (r.dias_fora || 0), 0)
  const graves = filtrados.filter(r => r.gravidade === 'grave').length
  const abertos = dados.abertos.filter(c => !termo || String(c.jogador || '').toLowerCase().includes(termo))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-[var(--gfc-border)] bg-white p-0.5">
          {TEMPORADAS.map(t => (
            <button key={t.id} onClick={() => setTemporada(t.id)}
              className={`rounded-md px-3 py-1.5 text-[13px] font-medium ${temporada === t.id ? 'bg-[#0A1912] text-white' : 'text-[#41524A] hover:text-green-700'}`}>{t.label}</button>
          ))}
        </div>
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar atleta, lesão ou região" aria-label="Buscar no histórico"
          className="min-w-[220px] flex-1 rounded-lg border border-[var(--gfc-border)] bg-white px-3 py-2 text-[13px] outline-none focus:border-green-500 sm:max-w-xs" />
        <div className="flex gap-1">
          {[['todas', 'Todas'], ['grave', 'Graves'], ['moderada', 'Moderadas'], ['leve', 'Leves']].map(([k, l]) => (
            <button key={k} onClick={() => setGrav(k)}
              className={`rounded-lg border px-2.5 py-1.5 text-[12.5px] font-medium ${grav === k ? 'border-[#0A1912] bg-[#0A1912] text-white' : 'border-[var(--gfc-border)] bg-white text-[#41524A]'}`}>{l}</button>
          ))}
        </div>
        <span className="flex-1" />
        {podeEditar && <Button icon="mais" onClick={() => setEditando({ ...vazio() })}>Adicionar registro</Button>}
      </div>

      {!carregando && !erro && (
        <div className="flex flex-wrap gap-x-8 gap-y-2 rounded-xl border border-[var(--gfc-border)] bg-white px-5 py-3.5 text-[13px] text-[var(--gfc-text-2)]">
          <span><strong className="mr-1 text-[20px] font-bold tabular-nums text-[#0A1912]">{filtrados.length}</strong>lesões registradas</span>
          <span><strong className="mr-1 text-[20px] font-bold tabular-nums text-[#0A1912]">{atletas.length}</strong>atletas</span>
          <span><strong className="mr-1 text-[20px] font-bold tabular-nums text-[#0A1912]">{totalDias}</strong>dias fora no total</span>
          <span><strong className="mr-1 text-[20px] font-bold tabular-nums text-red-700">{graves}</strong>graves</span>
        </div>
      )}

      {abertos.length > 0 && (
        <section>
          <h3 className="mb-2 text-[14px] font-semibold text-[#0A1912]">Ainda no DM nesta temporada</h3>
          <div className="flex flex-wrap gap-2">
            {abertos.map(c => (
              <div key={c.id} className="flex items-center gap-2.5 rounded-lg border border-[var(--gfc-border)] bg-white py-2 pl-2 pr-3.5">
                <Foto nome={c.jogador} url={getPhotoUrl(c.atleta_id)} size={30} />
                <div className="text-[12.5px] leading-tight">
                  <p className="font-semibold text-[#0A1912]"><AtletaLink id={c.atleta_id}>{c.jogador}</AtletaLink></p>
                  <p className="text-[var(--gfc-text-2)]">{c.hd_texto || c.diagnostico || 'Sem diagnóstico'}{c.data_lesao ? `, desde ${fmt(c.data_lesao)}` : ''}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-[12px] text-[var(--gfc-text-2)]">Entram no histórico quando recebem alta na aba Atletas em Tratamento.</p>
        </section>
      )}

      {carregando ? (
        <p className="py-10 text-center text-[13px] text-[var(--gfc-text-2)]">Carregando o histórico…</p>
      ) : erro ? (
        <EmptyState title="Não foi possível carregar o histórico">{erro}</EmptyState>
      ) : !atletas.length ? (
        <EmptyState icon="dm" title={dados.registros.length ? 'Nada encontrado com esse filtro' : 'Nenhuma lesão registrada nesta temporada'}>
          {dados.registros.length ? 'Limpe a busca ou troque a gravidade.' : 'Os casos aparecem aqui quando o atleta recebe alta. Também dá para lançar um registro à mão.'}
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {atletas.map(a => (
            <section key={a.chave} className="overflow-hidden rounded-xl border border-[var(--gfc-border)] bg-white shadow-[var(--shadow-box)]">
              <header className="flex items-center gap-3 border-b border-[#EEF2EF] px-4 py-3">
                <Foto nome={a.nome} url={getPhotoUrl(a.atletaId)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-[#0A1912]"><AtletaLink id={a.atletaId}>{a.nome}</AtletaLink></p>
                  <p className="text-[12.5px] text-[var(--gfc-text-2)]">{a.lista.length} {a.lista.length === 1 ? 'lesão' : 'lesões'}, {a.dias} dias fora</p>
                </div>
              </header>
              <ul>
                {a.lista.map(r => {
                  const g = GRAV[r.gravidade] || GRAV.leve
                  const inicio = fmt(r.data_lesao || r.data_entrada)
                  const alta = fmt(r.data_alta)
                  return (
                    <li key={r.id} className="relative grid gap-x-4 gap-y-1 border-b border-[#F1F4F2] py-3 pl-5 pr-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_210px_90px_auto] sm:items-center">
                      <span className={`absolute inset-y-2 left-0 w-1 rounded-r ${g.bar}`} />
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-[#15211B]">{r.diagnostico || 'Sem diagnóstico'}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--gfc-text-2)]">
                          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${g.cls}`}>{g.label}</span>
                          {r.cirurgia && <span className="rounded bg-[#0A1912] px-1.5 py-0.5 text-[11px] font-semibold text-white">Cirurgia</span>}
                          {[r.parte_corporal, r.membro].filter(Boolean).join(', ')}
                        </p>
                        {r.observacoes && <p className="mt-1 text-[12px] text-[var(--gfc-text-2)]">{r.observacoes}</p>}
                      </div>
                      <p className="text-[12.5px] tabular-nums text-[#41524A]">{inicio || 'Sem data'}<span className="text-[var(--gfc-text-2)]"> até </span>{alta || (r.data_alta === null && r.origem === 'dossie' ? 'em recuperação' : 'sem alta')}</p>
                      <p className="text-[13px] tabular-nums"><strong className="text-[16px] text-[#0A1912]">{r.dias_fora ?? '?'}</strong> <span className="text-[var(--gfc-text-2)]">dias</span></p>
                      <div className="flex items-center gap-3 sm:justify-end">
                        <span className="text-[11px] text-[#8A988F]">{ORIGEM[r.origem] || ''}</span>
                        {podeEditar && <button onClick={() => setEditando(r)} className="rounded-lg border border-[var(--gfc-border)] px-2.5 py-1 text-[12.5px] font-medium text-[#15211B] hover:border-green-300 hover:text-green-700">Editar</button>}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {temporada === '2026' && !carregando && dados.registros.some(r => r.origem === 'registros') && (
        <p className="text-[12px] text-[var(--gfc-text-2)]">Na 2026 os casos foram montados pelos atendimentos diários do DM (a partir de abril). Os períodos podem ser mais curtos que o afastamento real.{podeEditar && " Corrija as datas em Editar."}</p>
      )}

      {podeEditar && editando && <EditorRegistro inicial={editando} players={players} salvando={salvando} onClose={() => setEditando(null)} onSave={salvar} onDelete={apagar} />}
    </div>
  )
}
