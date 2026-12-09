// @ts-nocheck
// Trazido do CIG (Guarani) e adaptado à plataforma: marca do ambiente e APIs por cliente.
'use client'
import { useState, useEffect } from 'react'
import { useBrand } from '../brand'
import { Plus, FileText, Trash2, Eye, Paperclip } from 'lucide-react'
import {
  Workspace,
  WorkspaceHeader,
  Button,
  Panel,
  SearchInput,
  Select,
  Field,
  Badge,
  Empty,
  Loading,
  ErrorNotice,
  inputClass,
} from '../shared/workspace-ui'
import { useWorkspaceRecords } from '../shared/use-records'
import ReportEditor from './report-editor'
import {
  POSITIONS,
  REPORT_STATUS,
  DECISIONS,
  includes,
  fmtDate,
  blankReport,
  api,
} from '../shared/workspace'
export default function ReportsPage() {
  const store = useWorkspaceRecords('reports'),
    brand = useBrand(),
    { canEdit } = brand,
    session = { user: { name: brand.userName } }
  const [editor, setEditor] = useState(null),
    [q, setQ] = useState(''),
    [position, setPosition] = useState(''),
    [status, setStatus] = useState(''),
    [decision, setDecision] = useState(''),
    [season, setSeason] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    if (store.loading) return
    const query = new URLSearchParams(window.location.search),
      id = query.get('id'),
      observation = query.get('observation'),
      rosterId = query.get('roster')
    if (id) {
      const record = store.records.find((r) => r.id === id)
      if (record) setEditor(record)
      else setError('Relatório não encontrado.')
    } else if (rosterId && canEdit) {
      api(`/api/cig/records/roster?id=${encodeURIComponent(rosterId)}`)
        .then(({ records }) => {
          const p = records[0]
          if (p)
            setEditor({
              ...blankReport(session.user.name),
              name: p.name,
              club: brand.clubShort,
              position: p.position,
              season: p.season,
              contract: p.contract || '',
              impact: p.squadRole || '',
            })
        })
        .catch((e) => setError(e.message))
    } else if (observation && canEdit) {
      api(
        `/api/cig/records/observations?id=${encodeURIComponent(observation)}`,
      )
        .then(({ records }) => {
          const match = records[0]
          if (!match) return
          const player = match.players?.find(
            (p) => p.id === query.get('player'),
          )
          setEditor({
            ...blankReport(session.user.name),
            observationId: match.id,
            name: player?.name || '',
            club: player?.club || '',
            position: player?.position || 'MEI',
            sample: `${match.home} x ${match.away} · ${fmtDate(match.date)}`,
            sources: match.method || '',
            description: player?.evidence?.slice(0, 650) || '',
          })
        })
        .catch((e) => setError(e.message))
    }
  }, [store.loading, canEdit])
  const seasons = [...new Set(store.records.map((r) => r.season))]
    .sort()
    .reverse()
  const filtered = store.records.filter(
    (r) =>
      includes(q, r.name, r.club, r.profile, r.author) &&
      (!position || r.position === position) &&
      (!status || r.status === status) &&
      (!decision || r.decision === decision) &&
      (!season || r.season === season) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to),
  )
  function open(r) {
    setEditor(r)
    window.history.replaceState(null, '', `/relatorios-jogadores?id=${r.id}`)
  }
  function back() {
    setEditor(null)
    window.history.replaceState(null, '', '/relatorios-jogadores')
  }
  async function remove(r) {
    if (!window.confirm(`Excluir o relatório de ${r.name} e seus anexos?`))
      return
    setBusy(true)
    setError('')
    try {
      await store.remove(r)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Workspace>
      {editor ? (
        <ReportEditor
          key={editor.id || 'new'}
          initial={editor}
          canEdit={canEdit}
          onSave={store.save}
          onBack={back}
        />
      ) : (
        <>
          <WorkspaceHeader
            title="Relatórios"
            description="Sua leitura do atleta, organizada para decidir. Crie avaliações individuais, reúna evidências e compartilhe em PDF."
            actions={
              canEdit && (
                <Button
                  onClick={() =>
                    setEditor(
                      blankReport(session.user.name),
                    )
                  }
                >
                  <Plus size={17} />
                  Novo relatório
                </Button>
              )
            }
          />
          <ErrorNotice message={store.error || error} onRetry={store.reload} />
          <div className="mb-6 flex flex-wrap gap-8 border-b border-slate-200 pb-5">
            {[
              ['Relatórios', store.records.length],
              [
                'Em construção',
                store.records.filter((r) => r.status === 'Rascunho').length,
              ],
              [
                'Concluídos',
                store.records.filter((r) => r.status === 'Concluído').length,
              ],
              [
                'Com anexos',
                store.records.filter((r) => r.attachments?.length).length,
              ],
            ].map(([label, count]) => (
              <div key={label}>
                <strong className="text-2xl font-semibold text-slate-800">
                  {count}
                </strong>
                <span className="ml-2 text-sm text-slate-500">{label}</span>
              </div>
            ))}
          </div>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <SearchInput value={q} onChange={setQ} />
            <Select
              label="Posição"
              value={position}
              onChange={setPosition}
              options={POSITIONS}
              all="Todas"
            />
            <Select
              label="Situação"
              value={status}
              onChange={setStatus}
              options={REPORT_STATUS}
              all="Todas"
            />
            <Select
              label="Recomendação"
              value={decision}
              onChange={setDecision}
              options={DECISIONS}
              all="Todas"
            />
            <Select
              label="Temporada"
              value={season}
              onChange={setSeason}
              options={seasons}
              all="Todas"
            />
          </div>
          <div className="mb-5 flex flex-wrap items-end gap-3">
            <Field label="Avaliações a partir de">
              <input
                className={inputClass}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field label="Até">
              <input
                className={inputClass}
                type="date"
                value={to}
                min={from}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
            {[q, position, status, decision, season, from, to].some(
              Boolean,
            ) && (
              <Button
                variant="secondary"
                onClick={() => {
                  setQ('')
                  setPosition('')
                  setStatus('')
                  setDecision('')
                  setSeason('')
                  setFrom('')
                  setTo('')
                }}
              >
                Limpar filtros
              </Button>
            )}
            <span className="ml-auto pb-2 text-xs text-slate-500">
              {filtered.length} de {store.records.length} relatórios
            </span>
          </div>
          <Panel>
            {store.loading ? (
              <Loading />
            ) : filtered.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      {[
                        'Atleta / perfil',
                        'Avaliação',
                        'Recomendação',
                        'Situação',
                        'Anexos',
                        '',
                      ].map((label, i) => (
                        <th key={i} className="px-5 py-3 font-medium">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => (
                      <tr
                        key={r.id}
                        className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60"
                      >
                        <td className="px-5 py-4">
                          <button className="text-left" onClick={() => open(r)}>
                            <strong className="font-semibold text-slate-800">
                              {r.name}
                            </strong>
                            <p className="mt-1 text-xs text-slate-500">
                              {[r.position, r.club, r.profile]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </button>
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-500">
                          {fmtDate(r.date)}
                          <p className="mt-1">{r.author}</p>
                        </td>
                        <td className="px-5 py-4">
                          <Badge
                            tone={
                              ['Avançar', 'Contratar'].includes(r.decision)
                                ? 'green'
                                : 'neutral'
                            }
                          >
                            {r.decision}
                          </Badge>
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-600">
                          {r.status}
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Paperclip size={13} />
                            {r.attachments?.length || 0}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-2">
                            <Button variant="secondary" onClick={() => open(r)}>
                              <Eye size={15} />
                              Abrir
                            </Button>
                            {canEdit && (
                              <Button
                                variant="secondary"
                                disabled={busy}
                                aria-label={`Excluir relatório de ${r.name}`}
                                onClick={() => remove(r)}
                              >
                                <Trash2 size={15} />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                icon={FileText}
                title={
                  store.records.length
                    ? 'Nenhum relatório para estes filtros'
                    : 'Seu acervo começa aqui'
                }
                description={
                  store.records.length
                    ? 'Altere a busca ou limpe os filtros.'
                    : 'Identifique o atleta, descreva como joga e registre sua conclusão. Os relatórios salvos e seus anexos ficam reunidos nesta página.'
                }
                action={
                  canEdit &&
                  !store.records.length && (
                    <Button
                      onClick={() =>
                        setEditor(
                          blankReport(session.user.name),
                        )
                      }
                    >
                      <Plus size={16} />
                      Criar primeiro relatório
                    </Button>
                  )
                }
              />
            )}
          </Panel>
        </>
      )}
    </Workspace>
  )
}
