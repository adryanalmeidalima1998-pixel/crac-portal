'use client'
import { AtletaLink } from "@/components/atleta-link";
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Page, PageHeader, Tabs, Button, Stat, EmptyState } from '@/gfc/kit'
import { urlFotoAtleta } from '@/lib/futebol/fotos'
import { PhotoSelectorModal } from '@/gfc/photos/PhotoSelectorModal'
import TabHistorico from './TabHistorico'
import TabMapaDor from '@/components/clinico/TabMapaDor'
import CasosEmAcompanhamento from './CasosEmAcompanhamento'
import { hojeBR } from '@/lib/periodo'

const STYLE = `
  .bc { font-family: 'Barlow Condensed', sans-serif; }
  .dm-font { font-family: 'DM Sans', sans-serif; }
  .card-hover { transition: all 0.2s ease; }
  .card-hover:hover { transform: translateY(-2px); box-shadow: 0 12px 28px -8px rgba(0,0,0,0.12); }
  .pulse-dot { animation: pulse 2.5s infinite; }
  @keyframes pulse { 0%,100%{opacity:1;} 50%{opacity:0.35;} }
  .input-field {
    width: 100%; padding: 8px 12px; border: 1px solid #e2e8f0;
    border-radius: 10px; font-size: 11px; font-family: 'DM Sans', sans-serif;
    background: #f8fafc; color: #0f172a; outline: none; transition: border-color 0.15s;
  }
  .input-field:focus { border-color: #dc2626; background: white; }
  select.input-field { cursor: pointer; }
  .modal-scroll::-webkit-scrollbar { width: 4px; }
  .modal-scroll::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 2px; }
  .player-search-dropdown {
    position: absolute; top: 100%; left: 0; right: 0; z-index: 100;
    background: white; border: 1px solid #e2e8f0; border-radius: 12px;
    box-shadow: 0 8px 24px -4px rgba(0,0,0,0.15);
    max-height: 220px; overflow-y: auto;
    margin-top: 4px;
  }
  .player-search-dropdown::-webkit-scrollbar { width: 3px; }
  .player-search-dropdown::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 2px; }
  .player-option { display: flex; align-items: center; gap: 10px; padding: 8px 12px; cursor: pointer; transition: background 0.1s; }
  .player-option:hover { background: #fef2f2; }
  .player-option-photo { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; object-position: top; background: #f1f5f9; flex-shrink: 0; }
  .player-option-initials { width: 32px; height: 32px; border-radius: 50%; background: #dc2626; display: flex; align-items: center; justify-content: center; font-family: 'Barlow Condensed', sans-serif; font-weight: 900; font-size: 11px; color: white; flex-shrink: 0; }
  .tipo-badge {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 4px 10px; border-radius: 8px; font-size: 9px;
    font-weight: 900; text-transform: uppercase; letter-spacing: 0.08em;
    cursor: pointer; border: 1.5px solid transparent; transition: all 0.15s;
    font-family: 'Barlow Condensed', sans-serif;
  }
  .log-row { transition: background 0.1s; }
  .log-row:hover { background: #fef7f7; }
  @media print {
    body * { visibility: hidden; }
    #relatorio-print, #relatorio-print * { visibility: visible; }
    #relatorio-print { position: absolute; top: 0; left: 0; width: 100%; }
  }
`

const PARTES_CORPO = [
  'Abdômen','Adutor','Antebraço / Punho','Braço / Cotovelo','Cabeça / Face',
  'Canela / Tibial Anterior','Coluna Cervical','Coluna Lombar','Coluna Torácica',
  'Coxa Anterior / Quadríceps','Coxa Posterior / Isquiotibiais',
  'Flexores de quadril','Glúteo','Joelho','Mão / Dedos','Ombro','Panturrilha',
  'Pé','Púbis / Virilha','Quadril','Reto Femoral','Tendão Calcâneo','Tornozelo',
]
const MEMBROS_AFETADOS = ['Bilateral','MID','MID e MIE','MIE','MMSS','MSD','MSD e MSE','MSE']
const TIPOS_TRABALHO = ['Tratamento','Recovery','Manutenção','Preventivo / Ativação','Avaliação']
const PERIODOS = ['Manhã','Tarde','Noite','Integral']
const PRE_POS_OPCOES = ['Pré Treino','Pós Treino']
const CATEGORIAS = ['Profissional','Sub-20','Sub-17']

const TIPOS_LESAO = [
  'Articular','Clínica','Ligamentar','Muscular','Neurológica','Óssea','Overuse','Sobrecarga','Tendínosa','Traumática',
]
const DIAGNOSTICOS = [
  'Cervicalgia',
  'Contusão (Pancada)',
  'Contratura Muscular',
  'COVID / Doença Viral',
  'Distensão Adutor',
  'Distensão Bíceps Femoral',
  'Distensão Quadríceps',
  'Entorse de Joelho',
  'Entorse de Tornozelo',
  'Fadiga Muscular',
  'Fratura por Estresse',
  'Fratura Traumática',
  'Gastroenterite',
  'Gripe',
  'LCA – Ligamento Cruzado Anterior',
  'LCL – Ligamento Colateral Lateral',
  'LCM – Ligamento Colateral Medial',
  'LCP – Ligamento Cruzado Posterior',
  'Lesão Grau 1 – Isquiotibial',
  'Lesão Grau 2 – Isquiotibial',
  'Lesão Grau 3 – Isquiotibial',
  'Lesão Grau 1 – Quadríceps',
  'Lesão Grau 2 – Quadríceps',
  'Lesão Grau 3 – Quadríceps',
  'Lesão Grau 1 – Reto Femoral',
  'Lesão Grau 2 – Reto Femoral',
  'Lesão Grau 1 – Semimembranoso',
  'Lesão Grau 2 – Semimembranoso',
  'Lombalgia',
  'Luxação',
  'Menisco Lateral',
  'Menisco Medial',
  'Pubalgia',
  'Ruptura de Aquiles',
  'Ruptura Muscular',
  'Sobrecarga Muscular',
  'Tendinite Aquileana',
  'Tendinite Patelar',
]
const ESTAGIOS = ['Fase Aguda','Fase Subaguda','Reabilitação','Transição','Retorno Progressivo']
const STATUS_OPTIONS = ['Tratamento','Recovery','Manutenção']
const MEMBROS = ['Bilateral','MID','MID e MIE','MIE','MMSS','MSD','MSD e MSE','MSE']
const PERIODOS_REL = ['Manhã','Tarde','Integral']

const STATUS_CFG = {
  'Tratamento': { bg:'bg-red-50',border:'border-red-200',badge:'bg-red-100 text-red-700',dot:'bg-red-500',header:'from-red-600 to-red-700',kpi:'border-red-200 bg-red-50',icon:'🚨' },
  'Recovery':   { bg:'bg-amber-50',border:'border-amber-200',badge:'bg-amber-100 text-amber-700',dot:'bg-amber-500',header:'from-amber-500 to-amber-600',kpi:'border-amber-200 bg-amber-50',icon:'🔄' },
  'Manutenção': { bg:'bg-blue-50',border:'border-blue-200',badge:'bg-blue-100 text-blue-700',dot:'bg-blue-500',header:'from-blue-600 to-blue-700',kpi:'border-blue-200 bg-blue-50',icon:'🔧' },
}
const DEFAULT_STATUS_CFG = STATUS_CFG['Tratamento']

const TIPO_TRABALHO_CFG = {
  'Tratamento':            { color:'bg-red-100 text-red-700 border-red-200',    icon:'🚨' },
  'Recovery':              { color:'bg-amber-100 text-amber-700 border-amber-200', icon:'🔄' },
  'Manutenção':            { color:'bg-blue-100 text-blue-700 border-blue-200',  icon:'🔧' },
  'Preventivo / Ativação': { color:'bg-green-100 text-green-700 border-green-200',icon:'🟢' },
  'Avaliação':             { color:'bg-purple-100 text-purple-700 border-purple-200',icon:'📋' },
}

const PRE_POS_CFG = {
  'Pré Treino': { color:'bg-sky-100 text-sky-700 border-sky-200',       icon:'⏱️' },
  'Pós Treino': { color:'bg-violet-100 text-violet-700 border-violet-200', icon:'🏁' },
}

// Define o período automaticamente pelo horário atual
function getPeriodoPorHora(d = new Date()) {
  const h = d.getHours()
  if (h < 12) return 'Manhã'
  if (h < 18) return 'Tarde'
  return 'Noite'
}

const ESTAGIO_COLORS = {
  'Fase Aguda':'bg-red-100 text-red-700',
  'Fase Subaguda':'bg-orange-100 text-orange-700',
  'Reabilitação':'bg-yellow-100 text-yellow-700',
  'Transição':'bg-blue-100 text-blue-700',
  'Retorno Progressivo':'bg-green-100 text-green-700',
}

const jsonOuErro = async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Não foi possível concluir.'); return d }
const TABS = ['Atletas em Tratamento','Histórico','Registros DM','Gerar Relatório','Gráficos','Status Recuperação','Mapa de Dor e Ficha']

// ─── CORES STATUS RECUPERAÇÃO ──────────────────────────────────────────────────
const COR_STATUS = {
  'Verde':    { bg: 'bg-green-500',  text: 'text-white',    label: '🟢', hex: '#22c55e' },
  'Amarelo':  { bg: 'bg-yellow-400', text: 'text-gray-900', label: '🟡', hex: '#facc15' },
  'Vermelho': { bg: 'bg-red-500',    text: 'text-white',    label: '🔴', hex: '#ef4444' },
}
const COR_OPTIONS = ['Verde', 'Amarelo', 'Vermelho']
const TESTES_LABEL = { recuperacao: 'Recuperação', cmj: 'CMJ', pcr: 'PCR', forca: 'Força' }

// helpers de cor
const NOTA_COR = (n) => (n == null) ? null : n >= 7 ? 'Verde' : n >= 5 ? 'Amarelo' : 'Vermelho'
// CMJ: direcional — ES negativo = queda de performance (fadiga); positivo = melhora → sempre Verde
const CMJ_ES_COR  = (es) => (es == null) ? null : es >= -0.2 ? 'Verde' : es >= -0.8 ? 'Amarelo' : 'Vermelho'
const PCR_ES_COR  = (es) => (es == null) ? null : es <= 0.2 ? 'Verde' : es <= 0.8 ? 'Amarelo' : 'Vermelho'
// Força: vermelho se queda > 15% do basal OU assimetria bilateral > 15%
const FORCA_COR   = (quedaPct, assimetria) => {
  if (quedaPct == null && assimetria == null) return null
  const q = quedaPct ?? 0
  const a = assimetria ?? 0
  if (q > 15 || a > 15) return 'Vermelho'
  if (q > 10) return 'Amarelo'
  return 'Verde'
}
const COR_BG  = { Verde: '#22c55e', Amarelo: '#facc15', Vermelho: '#ef4444' }
const COR_TXT = { Verde: '#fff',    Amarelo: '#1f2937', Vermelho: '#fff'    }

// ─── PICKER: RECUPERAÇÃO (nota 1-10) ─────────────────────────────────────────
function RecuperacaoPicker({ value, onSave, onClose }) {
  return (
    <div data-picker style={{
      position:'absolute', zIndex:300, top:'110%', left:'50%', transform:'translateX(-50%)',
      background:'white', border:'1px solid #e5e7eb', borderRadius:14,
      boxShadow:'0 8px 32px -4px rgba(0,0,0,0.18)', padding:'12px 14px', minWidth:220,
    }}>
      <p style={{fontSize:9,fontWeight:900,textTransform:'uppercase',letterSpacing:'0.08em',color:'#6b7280',margin:'0 0 10px',textAlign:'center'}}>
        Nota de Recuperação (1–10)
      </p>
      <div style={{display:'flex',gap:5,flexWrap:'wrap',justifyContent:'center',marginBottom:8}}>
        {[1,2,3,4,5,6,7,8,9,10].map(n => {
          const cor = NOTA_COR(n)
          const active = value === n
          return (
            <button key={n} onClick={() => onSave(n)} style={{
              width:34,height:34,borderRadius:8,
              border: active ? '2.5px solid #1f2937' : '2px solid transparent',
              background: COR_BG[cor] || '#f3f4f6',
              color: COR_TXT[cor] || '#374151',
              fontSize:13,fontWeight:900,cursor:'pointer',
              transform: active ? 'scale(1.15)' : 'scale(1)',
              boxShadow: active ? '0 2px 8px rgba(0,0,0,0.2)' : 'none',
            }}>{n}</button>
          )
        })}
      </div>
      <div style={{display:'flex',justifyContent:'space-between',fontSize:8,color:'#9ca3af',padding:'0 2px',marginBottom:8}}>
        <span>🔴 Ruim (1–4)</span><span>🟡 Médio (5–6)</span><span>🟢 Bom (7–10)</span>
      </div>
      {value != null && (
        <button onClick={() => onSave(null)} style={{width:'100%',padding:'4px 0',borderRadius:8,border:'1px solid #fca5a5',background:'#fef2f2',color:'#dc2626',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer',marginBottom:4}}>
          Limpar nota
        </button>
      )}
      <button onClick={onClose} style={{width:'100%',padding:'4px 0',borderRadius:8,border:'1px solid #e5e7eb',background:'#f9fafb',color:'#6b7280',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer'}}>
        Fechar
      </button>
    </div>
  )
}

// ─── PICKER: CMJ (valor em cm, ES automático) ─────────────────────────────────
function CMJPicker({ value, basal, dp, onSave, onClose }) {
  const [input, setInput] = useState(value != null ? String(value) : '')
  const valNum = parseFloat(input)
  const previewES = (!isNaN(valNum) && basal != null && dp) ? (valNum - basal) / dp : null
  const previewCor = previewES != null ? CMJ_ES_COR(previewES) : null
  const esLabel = (e) => e == null ? '' : Math.abs(e) <= 0.2 ? 'Trivial' : Math.abs(e) <= 0.5 ? 'Pouca Fadiga' : Math.abs(e) <= 0.8 ? 'Fadiga Moderada' : 'Fadiga Alta'
  const isNewRecord = !isNaN(valNum) && basal != null && valNum > basal

  return (
    <div data-picker style={{position:'absolute',zIndex:300,top:'110%',left:'50%',transform:'translateX(-50%)',background:'white',border:'1px solid #e5e7eb',borderRadius:14,boxShadow:'0 8px 32px -4px rgba(0,0,0,0.18)',padding:'14px 16px',minWidth:230}}>
      <p style={{fontSize:9,fontWeight:900,textTransform:'uppercase',letterSpacing:'0.08em',color:'#6b7280',margin:'0 0 10px',textAlign:'center'}}>CMJ — Salto com Contramovimento</p>
      {basal != null && (
        <div style={{background:'#f8fafc',borderRadius:8,padding:'6px 10px',marginBottom:10,fontSize:9,color:'#475569',display:'flex',justifyContent:'space-between'}}>
          <span>Basal: <strong>{basal} cm</strong></span>
          {dp && <span>DP: <strong>{dp.toFixed(2)}</strong></span>}
        </div>
      )}
      <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:10}}>
        <input type="number" step="0.1" min="0" max="100" value={input} onChange={e => setInput(e.target.value)} placeholder="Ex: 47.3" autoFocus
          style={{flex:1,padding:'8px 10px',border:'1.5px solid #e2e8f0',borderRadius:10,fontSize:16,fontWeight:700,textAlign:'center',fontFamily:'Barlow Condensed, sans-serif',color:'#0f172a',outline:'none'}} />
        <span style={{fontSize:11,color:'#64748b',fontWeight:700}}>cm</span>
      </div>
      {previewES != null && (
        <div style={{background:COR_BG[previewCor]||'#f3f4f6',color:COR_TXT[previewCor]||'#374151',borderRadius:10,padding:'8px 12px',marginBottom:10,textAlign:'center'}}>
          <div style={{fontSize:16,fontWeight:900}}>ES: {previewES > 0 ? '+' : ''}{previewES.toFixed(2)}</div>
          <div style={{fontSize:9,opacity:0.85,marginTop:2}}>{esLabel(previewES)}{isNewRecord ? ' — Novo Basal!' : ''}</div>
        </div>
      )}
      <div style={{display:'flex',gap:6}}>
        {value != null && <button onClick={() => onSave(null)} style={{flex:1,padding:'6px 0',borderRadius:8,border:'1px solid #fca5a5',background:'#fef2f2',color:'#dc2626',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer'}}>Limpar</button>}
        <button onClick={onClose} style={{flex:1,padding:'6px 0',borderRadius:8,border:'1px solid #e5e7eb',background:'#f9fafb',color:'#6b7280',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer'}}>Cancelar</button>
        <button onClick={() => { if (!isNaN(valNum) && valNum > 0) onSave(valNum) }} disabled={isNaN(valNum)||valNum<=0}
          style={{flex:1,padding:'6px 0',borderRadius:8,border:'none',background:'#1f2937',color:'white',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer',opacity:(isNaN(valNum)||valNum<=0)?0.4:1}}>Salvar</button>
      </div>
    </div>
  )
}

// ─── PICKER: PCR (mg/dL, ES direcional) ───────────────────────────────────────
function PCRPicker({ value, basal, dp, onSave, onClose }) {
  const [input, setInput] = useState(value != null ? String(value) : '')
  const valNum = parseFloat(input)
  const previewES = (!isNaN(valNum) && basal != null && dp) ? (valNum - basal) / dp : null
  const previewCor = previewES != null ? PCR_ES_COR(previewES) : null
  const esLabel = (e) => e == null ? '' : e <= 0 ? 'PCR caiu — boa recuperação' : e <= 0.2 ? 'Trivial' : e <= 0.8 ? 'Inflamação moderada' : 'Inflamação alta'

  return (
    <div data-picker style={{position:'absolute',zIndex:300,top:'110%',left:'50%',transform:'translateX(-50%)',background:'white',border:'1px solid #e5e7eb',borderRadius:14,boxShadow:'0 8px 32px -4px rgba(0,0,0,0.18)',padding:'14px 16px',minWidth:240}}>
      <p style={{fontSize:9,fontWeight:900,textTransform:'uppercase',letterSpacing:'0.08em',color:'#6b7280',margin:'0 0 10px',textAlign:'center'}}>PCR — Proteína C-Reativa</p>
      {basal != null && (
        <div style={{background:'#f8fafc',borderRadius:8,padding:'6px 10px',marginBottom:10,fontSize:9,color:'#475569',display:'flex',justifyContent:'space-between'}}>
          <span>Basal: <strong>{Number(basal).toFixed(2)} mg/dL</strong></span>
          {dp && <span>DP: <strong>{Number(dp).toFixed(4)}</strong></span>}
        </div>
      )}
      <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:10}}>
        <input type="number" step="0.01" min="0" max="50" value={input} onChange={e => setInput(e.target.value)} placeholder="Ex: 0.83" autoFocus
          style={{flex:1,padding:'8px 10px',border:'1.5px solid #e2e8f0',borderRadius:10,fontSize:16,fontWeight:700,textAlign:'center',fontFamily:'Barlow Condensed, sans-serif',color:'#0f172a',outline:'none'}} />
        <span style={{fontSize:10,color:'#64748b',fontWeight:700}}>mg/dL</span>
      </div>
      {previewES != null && (
        <div style={{background:COR_BG[previewCor]||'#f3f4f6',color:COR_TXT[previewCor]||'#374151',borderRadius:10,padding:'8px 12px',marginBottom:10,textAlign:'center'}}>
          <div style={{fontSize:16,fontWeight:900}}>ES: {previewES > 0 ? '+' : ''}{previewES.toFixed(2)}</div>
          <div style={{fontSize:9,opacity:0.85,marginTop:2}}>{esLabel(previewES)}</div>
        </div>
      )}
      <div style={{fontSize:8,color:'#94a3b8',textAlign:'center',marginBottom:10}}>ES positivo = mais inflamação (ruim) · ES negativo = boa recuperação</div>
      <div style={{display:'flex',gap:6}}>
        {value != null && <button onClick={() => onSave(null)} style={{flex:1,padding:'6px 0',borderRadius:8,border:'1px solid #fca5a5',background:'#fef2f2',color:'#dc2626',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer'}}>Limpar</button>}
        <button onClick={onClose} style={{flex:1,padding:'6px 0',borderRadius:8,border:'1px solid #e5e7eb',background:'#f9fafb',color:'#6b7280',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer'}}>Cancelar</button>
        <button onClick={() => { if (!isNaN(valNum) && valNum >= 0) onSave(valNum) }} disabled={isNaN(valNum)||valNum<0}
          style={{flex:1,padding:'6px 0',borderRadius:8,border:'none',background:'#1f2937',color:'white',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer',opacity:(isNaN(valNum)||valNum<0)?0.4:1}}>Salvar</button>
      </div>
    </div>
  )
}

// ─── PICKER: FORÇA Nordic Hamstring (E+D, % queda) ────────────────────────────
function ForcaPicker({ value_esq, value_dir, basal, absolutaApres, onSave, onClose }) {
  const [esq, setEsq] = useState(value_esq != null ? String(value_esq) : '')
  const [dir, setDir] = useState(value_dir != null ? String(value_dir) : '')
  const eNum = parseFloat(esq), dNum = parseFloat(dir)
  const bothValid = !isNaN(eNum) && !isNaN(dNum) && eNum > 0 && dNum > 0
  const absoluta   = bothValid ? (eNum + dNum) / 2 : null
  const maxVal     = bothValid ? Math.max(eNum, dNum) : null
  const assimetria = bothValid ? (Math.abs(eNum - dNum) / maxVal) * 100 : null

  // Compara vs os dois referenciais, usa o pior
  const quedaVsAbsoluta = (absoluta != null && absolutaApres != null && absolutaApres > 0)
    ? ((absolutaApres - absoluta) / absolutaApres) * 100 : null
  const quedaVsBasal    = (absoluta != null && basal != null && basal > 0)
    ? ((basal - absoluta) / basal) * 100 : null
  const quedaFinal = Math.max(quedaVsAbsoluta ?? -Infinity, quedaVsBasal ?? -Infinity)
  const quedaPct   = quedaFinal === -Infinity ? null : quedaFinal

  const cor = FORCA_COR(quedaPct, assimetria)
  const quedaLabel = (q, a) => {
    if (a != null && a > 15) return `Assimetria bilateral alta (${a.toFixed(1)}%)`
    if (q == null) return ''
    return q <= 0 ? 'Força acima dos dois referenciais' : q <= 10 ? 'Pouca fadiga' : q <= 15 ? 'Fadiga moderada' : 'Fadiga alta'
  }
  const assAlerta = assimetria != null && assimetria > 15

  return (
    <div data-picker style={{position:'absolute',zIndex:300,top:'110%',right:0,background:'white',border:'1px solid #e5e7eb',borderRadius:14,boxShadow:'0 8px 32px -4px rgba(0,0,0,0.18)',padding:'14px 16px',minWidth:280}}>
      <p style={{fontSize:9,fontWeight:900,textTransform:'uppercase',letterSpacing:'0.08em',color:'#6b7280',margin:'0 0 10px',textAlign:'center'}}>Força — Nordic Hamstring (N)</p>
      {/* Dois referenciais */}
      <div style={{display:'flex',gap:6,marginBottom:10}}>
        {absolutaApres != null && (
          <div style={{flex:1,background:'#f0fdf4',borderRadius:8,padding:'5px 8px',fontSize:9,color:'#15803d',textAlign:'center',border:'1px solid #bbf7d0'}}>
            <div style={{fontSize:8,opacity:0.8}}>Apresentação (fixo)</div>
            <strong style={{fontSize:11}}>{Number(absolutaApres).toFixed(1)} N</strong>
          </div>
        )}
        {basal != null && (
          <div style={{flex:1,background:'#eff6ff',borderRadius:8,padding:'5px 8px',fontSize:9,color:'#1d4ed8',textAlign:'center',border:'1px solid #bfdbfe'}}>
            <div style={{fontSize:8,opacity:0.8}}>Basal pós-jogo (melhor)</div>
            <strong style={{fontSize:11}}>{Number(basal).toFixed(1)} N</strong>
          </div>
        )}
      </div>
      <div style={{display:'flex',gap:8,marginBottom:10}}>
        <div style={{flex:1}}>
          <p style={{fontSize:8,fontWeight:900,textTransform:'uppercase',color:'#6b7280',margin:'0 0 4px',textAlign:'center'}}>Esquerda (N)</p>
          <input type="number" step="1" min="0" value={esq} onChange={e => setEsq(e.target.value)} placeholder="Ex: 407" autoFocus
            style={{width:'100%',padding:'8px 6px',border:'1.5px solid #bfdbfe',borderRadius:10,fontSize:15,fontWeight:700,textAlign:'center',fontFamily:'Barlow Condensed, sans-serif',color:'#1e40af',outline:'none',boxSizing:'border-box'}} />
        </div>
        <div style={{flex:1}}>
          <p style={{fontSize:8,fontWeight:900,textTransform:'uppercase',color:'#6b7280',margin:'0 0 4px',textAlign:'center'}}>Direita (N)</p>
          <input type="number" step="1" min="0" value={dir} onChange={e => setDir(e.target.value)} placeholder="Ex: 378"
            style={{width:'100%',padding:'8px 6px',border:'1.5px solid #fde68a',borderRadius:10,fontSize:15,fontWeight:700,textAlign:'center',fontFamily:'Barlow Condensed, sans-serif',color:'#92400e',outline:'none',boxSizing:'border-box'}} />
        </div>
      </div>
      {bothValid && (
        <>
          <div style={{background:COR_BG[cor]||'#f3f4f6',color:COR_TXT[cor]||'#374151',borderRadius:10,padding:'8px 12px',marginBottom:8,textAlign:'center'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',fontSize:11,fontWeight:700}}>
              <span>Absoluta: <strong>{absoluta.toFixed(1)} N</strong></span>
              {quedaPct != null && <span style={{fontSize:14,fontWeight:900}}>{quedaPct > 0 ? '-' : '+'}{Math.abs(quedaPct).toFixed(1)}%</span>}
            </div>
            {quedaPct != null && <div style={{fontSize:9,opacity:0.85,marginTop:3}}>{quedaLabel(quedaPct, assimetria)}</div>}
          </div>
          <div style={{background:assAlerta?'#fee2e2':'#f0fdf4',border:`1px solid ${assAlerta?'#fca5a5':'#bbf7d0'}`,borderRadius:8,padding:'5px 10px',marginBottom:8,fontSize:9,color:assAlerta?'#991b1b':'#166534',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <span>Assimetria E/D:</span>
            <strong style={{fontSize:11}}>{assAlerta ? '🚨 ' : ''}{assimetria.toFixed(1)}%{assAlerta ? ' — Vermelho!' : ' — OK'}</strong>
          </div>
        </>
      )}
      <div style={{fontSize:8,color:'#94a3b8',textAlign:'center',marginBottom:10}}>Verde ≤10% queda · Amarelo 11-15% · Vermelho &gt;15% queda ou &gt;15% assimetria</div>
      <div style={{display:'flex',gap:6}}>
        {(value_esq != null || value_dir != null) && <button onClick={() => onSave(null, null)} style={{flex:1,padding:'6px 0',borderRadius:8,border:'1px solid #fca5a5',background:'#fef2f2',color:'#dc2626',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer'}}>Limpar</button>}
        <button onClick={onClose} style={{flex:1,padding:'6px 0',borderRadius:8,border:'1px solid #e5e7eb',background:'#f9fafb',color:'#6b7280',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer'}}>Cancelar</button>
        <button onClick={() => { if (bothValid) onSave(eNum, dNum) }} disabled={!bothValid}
          style={{flex:1,padding:'6px 0',borderRadius:8,border:'none',background:'#1f2937',color:'white',fontSize:9,fontWeight:900,textTransform:'uppercase',cursor:'pointer',opacity:bothValid?1:0.4}}>Salvar</button>
      </div>
    </div>
  )
}

// ─── ABA STATUS RECUPERAÇÃO ────────────────────────────────────────────────────
function TabStatusRecuperacao({ players, getPhotoUrl, podeEditar }) {
  const [rows,         setRows]         = useState([])
  const [loading,      setLoading]      = useState(true)
  const [partidas,     setPartidas]     = useState([])
  const [partidaSel,   setPartidaSel]   = useState('')
  const [showForm,     setShowForm]     = useState(false)
  const [novaPartida,  setNovaPartida]  = useState('')
  const [novaData,     setNovaData]     = useState('')
  const [jogadoresSel, setJogadoresSel] = useState([])
  const [saving,       setSaving]       = useState(false)
  const [confirmDel,   setConfirmDel]   = useState(null)
  const [pickerOpen,   setPickerOpen]   = useState(null) // { rowId, col }
  const [cmjBasals,    setCmjBasals]    = useState({})
  const [cmjDP,        setCmjDP]        = useState(5.03)
  const [pcrBasals,    setPcrBasals]    = useState({})
  const [pcrDP,        setPcrDP]        = useState(0.4606)
  const [forcaBasals,  setForcaBasals]  = useState({})

  const fetchRows = useCallback(async () => {
    setLoading(true)
    try {
      const [srRes, cmjRes, pcrRes, forcaRes] = await Promise.all([
        fetch('/api/status-recuperacao'),
        fetch('/api/cmj-basal'),
        fetch('/api/pcr-basal'),
        fetch('/api/forca-basal'),
      ])
      const srData    = await srRes.json()
      const cmjData   = await cmjRes.json()
      const pcrData   = await pcrRes.json()
      const forcaData = await forcaRes.json()

      const all = srData.rows || []
      setRows(all)
      const map = {}
      all.forEach(r => { map[r.partida] = r.data_partida })
      const pts = Object.entries(map).map(([p, d]) => ({ partida: p, data: d }))
        .sort((a, b) => new Date(b.data) - new Date(a.data))
      setPartidas(pts)
      if (!partidaSel && pts.length > 0) setPartidaSel(pts[0].partida)

      const cm = {}
      ;(cmjData.basals || []).forEach(b => { cm[b.jogador.toLowerCase().trim()] = parseFloat(b.basal) })
      setCmjBasals(cm)
      if (cmjData.dp) setCmjDP(cmjData.dp)

      const pm = {}
      ;(pcrData.basals || []).forEach(b => { pm[b.jogador.toLowerCase().trim()] = parseFloat(b.basal) })
      setPcrBasals(pm)
      if (pcrData.dp) setPcrDP(pcrData.dp)

      const fm = {}
      ;(forcaData.basals || []).forEach(b => {
        const k = b.jogador.toLowerCase().trim()
        fm[k] = {
          basal:    b.basal                  != null ? parseFloat(b.basal)                  : null,
          absoluta: b.absoluta_apresentacao  != null ? parseFloat(b.absoluta_apresentacao)  : null,
        }
      })
      setForcaBasals(fm)
    } finally { setLoading(false) }
  }, [partidaSel])

  useEffect(() => { fetchRows() }, [])

  // Fecha picker ao clicar fora
  useEffect(() => {
    if (!pickerOpen) return
    function handler(e) { if (!e.target.closest('[data-picker]')) setPickerOpen(null) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [pickerOpen])

  const rowsPartida = rows.filter(r => r.partida === partidaSel)

  async function upsert(row, patch) {
    if (!podeEditar) return
    await fetch('/api/status-recuperacao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'upsert',
        partida: row.partida,
        data_partida: row.data_partida,
        jogador: row.jogador,
        recuperacao_nota: row.recuperacao_nota ?? null,
        cmj_valor:        row.cmj_valor ?? null,
        pcr_valor:        row.pcr_valor ?? null,
        forca_esquerda:   row.forca_esquerda ?? null,
        forca_direita:    row.forca_direita ?? null,
        ...patch,
      })
    })
    fetchRows()
  }

  async function handleNovaPartida() {
    if (!podeEditar) return
    if (!novaPartida.trim() || !novaData || jogadoresSel.length === 0) return
    setSaving(true)
    await fetch('/api/status-recuperacao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'nova_partida',
        partida: novaPartida.trim(),
        data_partida: novaData,
        jogadores: jogadoresSel,
      })
    })
    setSaving(false)
    setShowForm(false)
    setNovaPartida('')
    setNovaData('')
    setJogadoresSel([])
    await fetchRows()
    setPartidaSel(novaPartida.trim())
  }

  async function handleDeletePartida() {
    if (!podeEditar) return
    await fetch(`/api/status-recuperacao?partida=${encodeURIComponent(confirmDel)}`, { method: 'DELETE' })
    setConfirmDel(null)
    if (partidaSel === confirmDel) setPartidaSel('')
    fetchRows()
  }

  const toggleJogador = (nome) => {
    setJogadoresSel(prev => prev.includes(nome) ? prev.filter(n => n !== nome) : [...prev, nome])
  }

  const fmtDataPartida = (d) => {
    if (!d) return ''
    return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
  }

  // Renderiza célula com picker para cada coluna
  const Valor = podeEditar ? 'button' : 'span'

  function CelulaRecuperacao({ row }) {
    const nota = row.recuperacao_nota != null ? Number(row.recuperacao_nota) : null
    const cor  = NOTA_COR(nota)
    const open = podeEditar && pickerOpen?.rowId === row.id && pickerOpen?.col === 'recuperacao'
    return (
      <td className="px-4 py-2.5 text-center">
        <div data-picker style={{position:'relative',display:'inline-block'}}>
          <Valor onClick={podeEditar ? () => setPickerOpen(open ? null : { rowId: row.id, col: 'recuperacao' }) : undefined}
            style={{width:52,height:36,borderRadius:10,background:cor?COR_BG[cor]:'#f3f4f6',color:cor?COR_TXT[cor]:'#9ca3af',border:open?'2.5px solid #1f2937':'2px solid transparent',fontSize:nota!=null?16:12,fontWeight:900,cursor:podeEditar?'pointer':'default',boxShadow:cor?'0 1px 4px rgba(0,0,0,0.12)':'none',transition:'all 0.15s',display:'flex',alignItems:'center',justifyContent:'center'}}>
            {nota != null ? nota : '—'}
          </Valor>
          {open && <RecuperacaoPicker value={nota} onSave={v => { setPickerOpen(null); upsert(row, { recuperacao_nota: v }) }} onClose={() => setPickerOpen(null)} />}
        </div>
      </td>
    )
  }

  function CelulaCMJ({ row }) {
    const bKey = row.jogador.toLowerCase().trim()
    const basal = cmjBasals[bKey] ?? null
    const val  = row.cmj_valor != null ? parseFloat(row.cmj_valor) : null
    const es   = row.cmj_es   != null ? parseFloat(row.cmj_es)   : null
    const cor  = row.cmj || null
    const open = podeEditar && pickerOpen?.rowId === row.id && pickerOpen?.col === 'cmj'
    return (
      <td className="px-4 py-2.5 text-center">
        <div data-picker style={{position:'relative',display:'inline-block'}}>
          <Valor onClick={podeEditar ? () => setPickerOpen(open ? null : { rowId: row.id, col: 'cmj' }) : undefined}
            style={{minWidth:64,height:36,borderRadius:10,padding:'0 8px',background:cor?COR_BG[cor]:'#f3f4f6',color:cor?COR_TXT[cor]:'#9ca3af',border:open?'2.5px solid #1f2937':'2px solid transparent',fontSize:10,fontWeight:900,cursor:podeEditar?'pointer':'default',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',lineHeight:1.2,boxShadow:cor?'0 1px 4px rgba(0,0,0,0.12)':'none',transition:'all 0.15s'}}>
            {val != null ? (<><span style={{fontSize:11}}>{val.toFixed(1)} cm</span>{es!=null&&<span style={{fontSize:8,opacity:0.85}}>ES {es>0?'+':''}{es.toFixed(2)}</span>}</>) : '—'}
          </Valor>
          {open && <CMJPicker value={val} basal={basal} dp={cmjDP} onSave={v => { setPickerOpen(null); upsert(row, { cmj_valor: v }) }} onClose={() => setPickerOpen(null)} />}
        </div>
      </td>
    )
  }

  function CelulaPCR({ row }) {
    const bKey = row.jogador.toLowerCase().trim()
    const basal = pcrBasals[bKey] ?? null
    const val  = row.pcr_valor != null ? parseFloat(row.pcr_valor) : null
    const es   = row.pcr_es   != null ? parseFloat(row.pcr_es)   : null
    const cor  = row.pcr || null
    const open = podeEditar && pickerOpen?.rowId === row.id && pickerOpen?.col === 'pcr'
    return (
      <td className="px-4 py-2.5 text-center">
        <div data-picker style={{position:'relative',display:'inline-block'}}>
          <Valor onClick={podeEditar ? () => setPickerOpen(open ? null : { rowId: row.id, col: 'pcr' }) : undefined}
            style={{minWidth:72,height:36,borderRadius:10,padding:'0 8px',background:cor?COR_BG[cor]:'#f3f4f6',color:cor?COR_TXT[cor]:'#9ca3af',border:open?'2.5px solid #1f2937':'2px solid transparent',fontSize:10,fontWeight:900,cursor:podeEditar?'pointer':'default',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',lineHeight:1.2,boxShadow:cor?'0 1px 4px rgba(0,0,0,0.12)':'none',transition:'all 0.15s'}}>
            {val != null ? (<><span style={{fontSize:11}}>{val.toFixed(2)} mg/dL</span>{es!=null&&<span style={{fontSize:8,opacity:0.85}}>ES {es>0?'+':''}{es.toFixed(2)}</span>}</>) : '—'}
          </Valor>
          {open && <PCRPicker value={val} basal={basal} dp={pcrDP} onSave={v => { setPickerOpen(null); upsert(row, { pcr_valor: v }) }} onClose={() => setPickerOpen(null)} />}
        </div>
      </td>
    )
  }

  function CelulaForca({ row }) {
    const bKey = row.jogador.toLowerCase().trim()
    const basalObj = forcaBasals[bKey] ?? {}
    const basal        = basalObj.basal    ?? null
    const absolutaApres= basalObj.absoluta ?? null
    const fEsq = row.forca_esquerda != null ? parseFloat(row.forca_esquerda) : null
    const fDir = row.forca_direita  != null ? parseFloat(row.forca_direita)  : null
    const fAbs = row.forca_absoluta != null ? parseFloat(row.forca_absoluta) : null
    const fQue = row.forca_queda_pct != null ? parseFloat(row.forca_queda_pct) : null
    const fAss = row.forca_assimetria != null ? parseFloat(row.forca_assimetria) : null
    const cor  = row.forca || null
    const open = podeEditar && pickerOpen?.rowId === row.id && pickerOpen?.col === 'forca'
    const assAlerta = fAss != null && fAss > 15
    return (
      <td className="px-4 py-2.5 text-center">
        <div data-picker style={{position:'relative',display:'inline-block'}}>
          <Valor onClick={podeEditar ? () => setPickerOpen(open ? null : { rowId: row.id, col: 'forca' }) : undefined}
            style={{minWidth:72,height:36,borderRadius:10,padding:'0 8px',background:cor?COR_BG[cor]:'#f3f4f6',color:cor?COR_TXT[cor]:'#9ca3af',border:open?'2.5px solid #1f2937':'2px solid transparent',fontSize:10,fontWeight:900,cursor:podeEditar?'pointer':'default',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',lineHeight:1.2,boxShadow:cor?'0 1px 4px rgba(0,0,0,0.12)':'none',transition:'all 0.15s',gap:1}}>
            {fAbs != null ? (<><span style={{fontSize:11}}>{fAbs.toFixed(0)} N</span>{fQue!=null&&<span style={{fontSize:8,opacity:0.85}}>{fQue>0?'-':'+'}{Math.abs(fQue).toFixed(1)}%{assAlerta?' ⚠':''}</span>}</>) : '—'}
          </Valor>
          {open && <ForcaPicker value_esq={fEsq} value_dir={fDir} basal={basal} absolutaApres={absolutaApres} onSave={(e, d) => { setPickerOpen(null); upsert(row, { forca_esquerda: e, forca_direita: d }) }} onClose={() => setPickerOpen(null)} />}
        </div>
      </td>
    )
  }

  // ─── PDF GERAÇÃO ──────────────────────────────────────────────────────────────
  function gerarPdfRecuperacao() {
    const partida = partidaSel
    const dataPartida = partidas.find(p => p.partida === partida)?.data
    const dataFmt = dataPartida
      ? new Date(dataPartida).toLocaleDateString('pt-BR', { timeZone:'UTC', day:'2-digit', month:'long', year:'numeric' })
      : ''

    const COR_PDF = {
      Verde:    { bg: '#22c55e', text: '#fff', label: 'APTO' },
      Amarelo:  { bg: '#facc15', text: '#1f2937', label: 'ATENÇÃO' },
      Vermelho: { bg: '#ef4444', text: '#fff', label: 'ALERTA' },
    }
    const pill = (cor, texto, sub) => {
      const c = COR_PDF[cor] || { bg: '#e5e7eb', text: '#6b7280', label: '—' }
      return `
        <div style="background:${c.bg};color:${c.text};border-radius:10px;padding:6px 10px;display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:72px;min-height:44px;gap:2px;">
          <span style="font-size:13px;font-weight:900;line-height:1">${texto || '—'}</span>
          ${sub ? `<span style="font-size:9px;opacity:0.85;line-height:1">${sub}</span>` : ''}
        </div>`
    }
    const pillVazio = () => `<div style="min-width:72px;min-height:44px;background:#f3f4f6;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:16px;">—</div>`

    const linhas = rowsPartida.map((row, i) => {
      const photoUrl = getPhotoUrl(row.atleta_id)
      const initials = (row.jogador||'').split(' ').filter(Boolean).map(n=>n[0]).join('').substring(0,2).toUpperCase()
      const avatarHtml = photoUrl
        ? `<img src="${photoUrl}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;object-position:top;border:2px solid #e5e7eb;flex-shrink:0;" crossorigin="anonymous"/>`
        : `<div style="width:40px;height:40px;border-radius:50%;background:#dc2626;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><span style="color:#fff;font-size:12px;font-weight:900;">${initials}</span></div>`

      // Recuperação
      const nota = row.recuperacao_nota != null ? Number(row.recuperacao_nota) : null
      const recCor = NOTA_COR(nota)
      const recHtml = nota != null ? pill(recCor, `${nota}/10`, recCor === 'Verde' ? 'Ótimo' : recCor === 'Amarelo' ? 'Regular' : 'Ruim') : pillVazio()

      // CMJ
      const cmjVal = row.cmj_valor != null ? parseFloat(row.cmj_valor) : null
      const cmjEs  = row.cmj_es   != null ? parseFloat(row.cmj_es)   : null
      const cmjCor = row.cmj || null
      const cmjHtml = cmjVal != null
        ? pill(cmjCor, `${cmjVal.toFixed(1)} cm`, cmjEs != null ? `ES ${cmjEs>0?'+':''}${cmjEs.toFixed(2)}` : null)
        : pillVazio()

      // PCR
      const pcrVal = row.pcr_valor != null ? parseFloat(row.pcr_valor) : null
      const pcrEs  = row.pcr_es   != null ? parseFloat(row.pcr_es)   : null
      const pcrCor = row.pcr || null
      const pcrHtml = pcrVal != null
        ? pill(pcrCor, `${pcrVal.toFixed(2)}`, pcrEs != null ? `ES ${pcrEs>0?'+':''}${pcrEs.toFixed(2)}` : null)
        : pillVazio()

      // Força
      const fAbs = row.forca_absoluta  != null ? parseFloat(row.forca_absoluta)  : null
      const fQue = row.forca_queda_pct != null ? parseFloat(row.forca_queda_pct) : null
      const fAss = row.forca_assimetria!= null ? parseFloat(row.forca_assimetria): null
      const fCor = row.forca || null
      const fAssAlert = fAss != null && fAss > 15
      const fSub = fQue != null ? `${fQue > 0 ? '-' : '+'}${Math.abs(fQue).toFixed(1)}%${fAssAlert ? ' ⚠' : ''}` : null
      const forcaHtml = fAbs != null ? pill(fCor, `${fAbs.toFixed(0)} N`, fSub) : pillVazio()

      const bg = i % 2 === 0 ? '#ffffff' : '#f9fafb'
      return `
        <tr style="background:${bg};">
          <td style="padding:10px 16px;border-bottom:1px solid #f3f4f6;">
            <div style="display:flex;align-items:center;gap:10px;">
              ${avatarHtml}
              <div>
                <div style="font-size:12px;font-weight:900;color:#111827;letter-spacing:0.03em;text-transform:uppercase;">${row.jogador}</div>
              </div>
            </div>
          </td>
          <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #f3f4f6;">${recHtml}</td>
          <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #f3f4f6;">${cmjHtml}</td>
          <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #f3f4f6;">${pcrHtml}</td>
          <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #f3f4f6;">${forcaHtml}</td>
        </tr>`
    }).join('')

    // Contagem de status
    const contagem = { Verde: 0, Amarelo: 0, Vermelho: 0 }
    rowsPartida.forEach(row => {
      const cors = [row.recuperacao, row.cmj, row.pcr, row.forca].filter(Boolean)
      if (cors.includes('Vermelho')) contagem.Vermelho++
      else if (cors.includes('Amarelo')) contagem.Amarelo++
      else if (cors.length > 0) contagem.Verde++
    })

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<title>Status Recuperação — ${partida}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap');
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:'Inter',sans-serif; background:#fff; color:#111827; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  @page { size:A4 landscape; margin:14mm 14mm 12mm 14mm; }
  @media print {
    body { font-size:11px; }
    .no-print { display:none !important; }
  }
  .header { display:flex; align-items:center; justify-content:space-between; margin-bottom:20px; padding-bottom:14px; border-bottom:3px solid #dc2626; }
  .logo-area { display:flex; align-items:center; gap:12px; }
  .logo-circle { width:40px; height:54px; flex-shrink:0; } .logo-circle img { width:100%; height:100%; object-fit:contain; }
  .title-block h1 { font-size:20px; font-weight:900; color:#dc2626; letter-spacing:-0.02em; line-height:1; }
  .title-block p { font-size:10px; color:#6b7280; margin-top:3px; font-weight:600; }
  .meta { text-align:right; }
  .meta .partida { font-size:14px; font-weight:900; color:#111827; }
  .meta .data { font-size:10px; color:#6b7280; margin-top:2px; }
  .kpi-bar { display:flex; gap:10px; margin-bottom:18px; }
  .kpi { flex:1; border-radius:12px; padding:10px 14px; display:flex; align-items:center; gap:10px; }
  .kpi-n { font-size:26px; font-weight:900; line-height:1; }
  .kpi-label { font-size:9px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; opacity:0.8; margin-top:2px; }
  table { width:100%; border-collapse:collapse; }
  thead th { background:#1f2937; color:#fff; font-size:9px; font-weight:900; text-transform:uppercase; letter-spacing:0.08em; padding:10px 14px; text-align:center; }
  thead th:first-child { text-align:left; border-radius:8px 0 0 0; }
  thead th:last-child { border-radius:0 8px 0 0; }
  .legend { display:flex; gap:16px; margin-top:14px; justify-content:flex-end; align-items:center; font-size:9px; color:#6b7280; }
  .legend-dot { width:10px; height:10px; border-radius:3px; display:inline-block; margin-right:4px; }
  .footer { margin-top:16px; font-size:8px; color:#9ca3af; display:flex; justify-content:space-between; }
  .print-btn { position:fixed; top:16px; right:16px; background:#dc2626; color:#fff; border:none; border-radius:10px; padding:10px 20px; font-size:13px; font-weight:900; cursor:pointer; letter-spacing:0.04em; box-shadow:0 4px 12px rgba(220,38,38,0.3); }
  .print-btn:hover { background:#b91c1c; }
</style>
</head>
<body>
<button class="print-btn no-print" onclick="window.print()">⬇ Baixar PDF</button>

<div class="header">
  <div class="logo-area">
    <div class="logo-circle"><img src="${location.origin}/brand/crac-escudo-256.png" alt="CRAC"/></div>
    <div class="title-block">
      <h1>STATUS RECUPERAÇÃO</h1>
      <p>Clube Recreativo e Atlético Catalano · Departamento Médico &amp; Fisiologia</p>
    </div>
  </div>
  <div class="meta">
    <div class="partida">${partida}</div>
    <div class="data">${dataFmt}</div>
  </div>
</div>

<div class="kpi-bar">
  <div class="kpi" style="background:#f0fdf4;border:1.5px solid #bbf7d0;">
    <div class="kpi-n" style="color:#16a34a;">${contagem.Verde}</div>
    <div><div class="kpi-label" style="color:#15803d;">✓ Aptos</div></div>
  </div>
  <div class="kpi" style="background:#fefce8;border:1.5px solid #fde68a;">
    <div class="kpi-n" style="color:#ca8a04;">${contagem.Amarelo}</div>
    <div><div class="kpi-label" style="color:#92400e;">⚠ Atenção</div></div>
  </div>
  <div class="kpi" style="background:#fef2f2;border:1.5px solid #fecaca;">
    <div class="kpi-n" style="color:#dc2626;">${contagem.Vermelho}</div>
    <div><div class="kpi-label" style="color:#991b1b;">🚨 Alerta</div></div>
  </div>
  <div class="kpi" style="background:#f8fafc;border:1.5px solid #e2e8f0;">
    <div class="kpi-n" style="color:#334155;">${rowsPartida.length}</div>
    <div><div class="kpi-label" style="color:#475569;">Atletas testados</div></div>
  </div>
</div>

<table>
  <thead>
    <tr>
      <th style="text-align:left;width:220px;">Atleta</th>
      <th>Recuperação<br/><span style="font-weight:400;opacity:0.7;font-size:7px">Subjetiva (1–10)</span></th>
      <th>CMJ<br/><span style="font-weight:400;opacity:0.7;font-size:7px">Effect Size</span></th>
      <th>PCR<br/><span style="font-weight:400;opacity:0.7;font-size:7px">Effect Size</span></th>
      <th>Força Nordic<br/><span style="font-weight:400;opacity:0.7;font-size:7px">% Queda Basal</span></th>
    </tr>
  </thead>
  <tbody>${linhas}</tbody>
</table>

<div class="legend">
  <span><span class="legend-dot" style="background:#22c55e;"></span>Verde = Apto</span>
  <span><span class="legend-dot" style="background:#facc15;"></span>Amarelo = Atenção</span>
  <span><span class="legend-dot" style="background:#ef4444;"></span>Vermelho = Alerta</span>
</div>

<div class="footer">
  <span>Gerado em ${new Date().toLocaleString('pt-BR')} · Portal de Gestão do CRAC</span>
  <span>Confidencial — Uso interno</span>
</div>
</body>
</html>`

    const win = window.open('', '_blank', 'width=1100,height=750')
    if (!win) { alert('Permita pop-ups para gerar o PDF.'); return }
    win.document.write(html)
    win.document.close()
  }

  return (
    <div>
      {/* Cabeçalho */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-[13px] font-black uppercase tracking-widest text-gray-800">Status Recuperação Fisiológica</h2>
          <p className="text-[10px] text-gray-400 mt-0.5">Testes realizados nos atletas após a partida anterior</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={gerarPdfRecuperacao}
            disabled={rowsPartida.length === 0}
            className="flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-widest px-3 py-2 rounded-xl transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3.5 h-3.5"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>
            Gerar PDF
          </button>
          {podeEditar && <button onClick={async () => {
            if (!confirm('Recalcular cores de todos os registros existentes com a nova lógica?')) return
            const res = await fetch('/api/status-recuperacao', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type: 'recalcular_cores' }),
            })
            const data = await res.json()
            if (data.ok) { alert(`${data.atualizados} registro(s) recalculado(s).`); fetchRows() }
            else alert('Erro: ' + data.error)
          }}
            className="flex items-center gap-1.5 bg-gray-700 hover:bg-gray-900 text-white text-[10px] font-black uppercase tracking-widest px-3 py-2 rounded-xl transition-colors">
            ↻ Recalcular Cores
          </button>}
          {podeEditar && <button onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-xl transition-colors">
            + Nova Partida
          </button>}
        </div>
      </div>

      {/* Seletor de Partida */}
      {partidas.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {partidas.map(p => (
            <button key={p.partida} onClick={() => setPartidaSel(p.partida)}
              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all
                ${partidaSel === p.partida ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-200 hover:border-red-300'}`}>
              {p.partida}
              <span className="ml-1.5 font-normal opacity-70">{fmtDataPartida(p.data)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Tabela */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-gray-400 text-[11px]">Carregando...</div>
      ) : rowsPartida.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <span className="text-4xl">🏃</span>
          <p className="text-[11px] text-gray-400 font-bold">
            {partidas.length === 0 ? 'Nenhuma partida cadastrada ainda.' : 'Selecione uma partida acima.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
          {/* Legenda */}
          <div className="flex items-center gap-4 px-5 py-3 border-b border-gray-100 bg-gray-50">
            <span className="text-[9px] font-black uppercase tracking-widest text-gray-500">Legenda:</span>
            {COR_OPTIONS.map(c => (
              <span key={c} className="flex items-center gap-1.5 text-[9px] text-gray-600 font-bold">
                <span className={`w-3 h-3 rounded-sm ${COR_STATUS[c].bg}`}/>
                {c}
              </span>
            ))}
            {podeEditar && <span className="text-[9px] text-gray-400 ml-1">· Clique na célula para registrar o valor</span>}
            <div className="ml-auto">
              {podeEditar && <button onClick={() => setConfirmDel(partidaSel)}
                className="text-[9px] text-red-400 hover:text-red-600 font-bold transition-colors">
                🗑 Excluir partida
              </button>}
            </div>
          </div>

          <table className="w-full">
            <thead>
              <tr className="bg-gray-800 text-white">
                <th className="text-left px-5 py-3 text-[9px] font-black uppercase tracking-widest w-48">Atleta</th>
                <th className="text-center px-4 py-3 text-[9px] font-black uppercase tracking-widest">
                  Recuperação<span className="block text-[7px] font-normal opacity-60 mt-0.5">Subjetiva (1–10)</span>
                </th>
                <th className="text-center px-4 py-3 text-[9px] font-black uppercase tracking-widest">
                  CMJ<span className="block text-[7px] font-normal opacity-60 mt-0.5">Effect Size</span>
                </th>
                <th className="text-center px-4 py-3 text-[9px] font-black uppercase tracking-widest">
                  PCR<span className="block text-[7px] font-normal opacity-60 mt-0.5">Effect Size</span>
                </th>
                <th className="text-center px-4 py-3 text-[9px] font-black uppercase tracking-widest">
                  Força<span className="block text-[7px] font-normal opacity-60 mt-0.5">% Queda Basal</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rowsPartida.map((row, i) => {
                const photoUrl = getPhotoUrl(row.atleta_id)
                const initials = (row.jogador || '').split(' ').filter(Boolean).map(n => n[0]).join('').substring(0,2).toUpperCase()
                return (
                  <tr key={row.id} className={`border-b border-gray-50 ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'} hover:bg-red-50/30 transition-colors`}>
                    <td className="px-5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {photoUrl ? (
                          <img src={photoUrl} alt={row.jogador} className="w-7 h-7 rounded-full object-cover object-top border border-gray-100 flex-shrink-0"/>
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-red-600 flex items-center justify-center flex-shrink-0">
                            <span className="text-[8px] font-black text-white">{initials}</span>
                          </div>
                        )}
                        <span className="text-[11px] font-black text-gray-800 bc uppercase"><AtletaLink id={row.atleta_id}>{row.jogador}</AtletaLink></span>
                      </div>
                    </td>
                    <CelulaRecuperacao row={row} />
                    <CelulaCMJ row={row} />
                    <CelulaPCR row={row} />
                    <CelulaForca row={row} />
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Nova Partida */}
      {podeEditar && showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="text-[13px] font-black uppercase tracking-widest text-gray-800">Nova Partida</h3>
              <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-lg">✕</button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 modal-scroll">
              <div className="space-y-4">
                <div>
                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-500 block mb-1">Partida *</label>
                  <input className="input-field" placeholder="Ex: CRAC x Goiânia" value={novaPartida} onChange={e => setNovaPartida(e.target.value)}/>
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-500 block mb-1">Data da Partida *</label>
                  <input type="date" className="input-field" value={novaData} onChange={e => setNovaData(e.target.value)}/>
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase tracking-widest text-gray-500 block mb-2">
                    Atletas que atuaram 45+ min * <span className="font-normal text-gray-400">({jogadoresSel.length} selecionados)</span>
                  </label>
                  <div className="border border-gray-200 rounded-xl max-h-56 overflow-y-auto modal-scroll">
                    {players.sort((a,b) => (a.nome||'').localeCompare(b.nome||'')).map(p => (
                      <button key={p.id || p.nome} onClick={() => toggleJogador(p.nome)}
                        className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors border-b border-gray-50 last:border-0
                          ${jogadoresSel.includes(p.nome) ? 'bg-red-50' : 'hover:bg-gray-50'}`}>
                        <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors
                          ${jogadoresSel.includes(p.nome) ? 'bg-red-600 border-red-600' : 'border-gray-300'}`}>
                          {jogadoresSel.includes(p.nome) && <span className="text-white text-[8px] font-black">✓</span>}
                        </div>
                        <span className="text-[11px] font-bold text-gray-700 bc uppercase">{p.nome}</span>
                        {p.posicao && <span className="text-[8px] text-gray-400 ml-auto">{p.posicao}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="flex gap-2 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setShowForm(false)} className="flex-1 px-4 py-2 border border-gray-200 rounded-xl text-[10px] font-black uppercase tracking-widest text-gray-600 hover:bg-gray-50 transition-colors">
                Cancelar
              </button>
              <button onClick={handleNovaPartida} disabled={saving || !novaPartida.trim() || !novaData || jogadoresSel.length === 0}
                className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-colors">
                {saving ? 'Salvando...' : 'Criar Partida'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmar exclusão */}
      {podeEditar && confirmDel && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full text-center">
            <p className="text-[13px] font-black text-gray-800 mb-2">Excluir partida?</p>
            <p className="text-[11px] text-gray-500 mb-5">Todos os dados de <strong>{confirmDel}</strong> serão removidos.</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDel(null)} className="flex-1 px-4 py-2 border border-gray-200 rounded-xl text-[10px] font-black uppercase tracking-widest text-gray-600 hover:bg-gray-50">Cancelar</button>
              <button onClick={handleDeletePartida} className="flex-1 px-4 py-2 bg-red-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-red-700">Excluir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


function emptyCase() {
  return {
    jogador:'',atleta_id:null,disponibilidade:'',parte_corporal:'',tipo_lesao:'',diagnostico:'',hd_texto:'',
    estagio:'',status:'Tratamento',membro:'',sintomatico:true,conduta:'',
    data_entrada:'',data_lesao:'',data_exame:'',data_cirurgia:'',previsao_retorno:'',observacoes:'',
  }
}
function emptyLog() {
  return {
    data:'',jogador:'',posicao:'',pe_dominante:'',categoria:'Profissional',
    periodo:getPeriodoPorHora(),local_queixa:'',membro_afetado:'',hd:'',tipo_trabalho:'',pre_pos:'',observacoes:'',
  }
}

function parseDate(iso) {
  if (!iso) return null
  try {
    // Se já tem hora (ex: "2026-03-30T00:00:00.000Z" ou "2026-03-30T12:00:00"), usa direto
    // Se é só data (ex: "2026-03-30"), adiciona T12:00:00 para evitar problema de fuso
    const s = String(iso).trim()
    const d = s.includes('T') ? new Date(s) : new Date(s + 'T12:00:00')
    return isNaN(d.getTime()) ? null : d
  } catch { return null }
}
function fmtDate(iso) {
  const d = parseDate(iso)
  if (!d) return '—'
  try { return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'}) } catch { return String(iso) }
}
function fmtDatePtBr(iso) {
  const d = parseDate(iso)
  if (!d) return '—'
  try { return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'}) } catch { return String(iso) }
}
function fmtDateLong(iso) {
  const d = parseDate(iso)
  if (!d) return ''
  try { return d.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}) } catch { return String(iso) }
}
function daysUntilReturn(iso) {
  const d = parseDate(iso)
  if (!d) return null
  return Math.round((d - new Date()) / 86400000)
}
function buildHD(c) {
  if (c.hd_texto) return c.hd_texto
  const parts = []
  if (c.diagnostico) parts.push(c.diagnostico)
  if (c.parte_corporal) parts.push(c.parte_corporal)
  return parts.join(' – ') || '—'
}

// ─── PLAYER SEARCH AUTOCOMPLETE ──────────────────────────────────────────────
function PlayerSearchInput({ value, onChange, onSelect, players, getPhotoUrl, placeholder }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(value || '')
  const ref = useRef(null)

  useEffect(() => { setQuery(value || '') }, [value])

  const filtered = query.length < 1 ? players : players.filter(p =>
    p.nome.toLowerCase().includes(query.toLowerCase())
  )

  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function selectPlayer(p) {
    setQuery(p.nome)
    onChange(p.nome)
    onSelect(p)
    setOpen(false)
  }

  return (
    <div ref={ref} style={{ position:'relative' }}>
      <div style={{ position:'relative' }}>
        <input
          className="input-field"
          value={query}
          placeholder={placeholder || 'Buscar atleta...'}
          onChange={e => { setQuery(e.target.value); onChange(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          autoComplete="off"
        />
        <svg style={{ position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',pointerEvents:'none',color:'#94a3b8' }}
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} width={14} height={14}>
          <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
        </svg>
      </div>
      {open && filtered.length > 0 && (
        <div className="player-search-dropdown">
          {filtered.map(p => {
            const photo = getPhotoUrl(p.id)
            const initials = p.nome.split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase()
            return (
              <div key={p.id || p.nome} className="player-option" onMouseDown={() => selectPlayer(p)}>
                {photo
                  ? <img src={photo} alt={p.nome} className="player-option-photo" onError={e => e.target.style.display='none'} />
                  : <div className="player-option-initials">{initials}</div>
                }
                <div>
                  <p style={{ fontSize:11,fontWeight:700,color:'#0f172a',lineHeight:1.2 }}>{p.nome}</p>
                  <p style={{ fontSize:9,color:'#64748b',marginTop:1 }}>
                    {p.posicao} {p.pe_dominante ? `· Pé ${p.pe_dominante}` : ''}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── CARD DE CASO ─────────────────────────────────────────────────────────────
function CaseCard({ c, getPhotoUrl, onEdit, onDelete, onRegistrar, onPhotoClick, podeEditar }) {
  const cfg = STATUS_CFG[c.status] || DEFAULT_STATUS_CFG
  const stageCls = ESTAGIO_COLORS[c.estagio] || 'bg-gray-100 text-gray-600'
  const photoUrl = getPhotoUrl(c.atleta_id)
  const initials = (c.jogador||'').split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase()
  const returnDays = daysUntilReturn(c.previsao_retorno)
  const daysLabel = returnDays===null ? null : returnDays<0 ? `${Math.abs(returnDays)}d atraso` : returnDays===0 ? 'Retorna hoje' : `${returnDays}d p/ retorno`
  const daysColor = returnDays===null ? '' : returnDays<=0 ? 'text-red-600' : returnDays<=7 ? 'text-amber-600' : 'text-green-600'
  const [confirming, setConfirming] = useState(false)
  const [alta, setAlta] = useState(() => hojeBR().iso)

  const tone = { Tratamento: 'bg-red-50 text-red-700', Recovery: 'bg-amber-50 text-amber-700', 'Manutenção': 'bg-sky-50 text-sky-700' }[c.status] || 'bg-[#EEF2EF] text-[#41524A]'
  const bar = { Tratamento: 'bg-red-500', Recovery: 'bg-amber-500', 'Manutenção': 'bg-sky-500' }[c.status] || 'bg-[#A3B1A9]'

  return (
    <div className="relative flex flex-col overflow-hidden rounded-xl border border-[var(--gfc-border)] bg-white shadow-[var(--shadow-box)] transition-shadow hover:shadow-[var(--shadow-hover)]">
      <span className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
      <div className="flex items-center gap-3 p-4 pl-5">
        <button type="button" className="relative flex-shrink-0" disabled={!onPhotoClick} onClick={e => { e.stopPropagation(); onPhotoClick?.(c.atleta_id) }} title={onPhotoClick ? "Alterar foto" : "Foto do atleta"}>
          <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-full bg-[#EEF2EF] ring-1 ring-[var(--gfc-border)]">
            {photoUrl
              ? <img src={photoUrl} alt={c.jogador} className="h-full w-full object-cover object-top" onError={e=>{e.target.style.display='none'}} />
              : <span className="text-sm font-semibold text-[#41524A]">{initials}</span>}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-[#0A1912]"><AtletaLink id={c.atleta_id}>{c.jogador}</AtletaLink></p>
          <div className="mt-1 flex flex-wrap gap-1">
            <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>{c.status}</span>
            {c.membro && <span className="rounded-md bg-[#EEF2EF] px-1.5 py-0.5 text-[11px] font-medium text-[#41524A]">{c.membro}</span>}
            <span className="rounded-md bg-[#EEF2EF] px-1.5 py-0.5 text-[11px] font-medium text-[#41524A]">{c.sintomatico ? 'Sintomático' : 'Assintomático'}</span>
          </div>
        </div>
      </div>

      <div className="space-y-3 px-5 pb-4 text-[13px]">
        <div>
          <p className="text-[11px] text-[var(--gfc-text-2)]">Hipótese diagnóstica</p>
          <p className="font-medium leading-snug text-[#15211B]">{buildHD(c)}</p>
          {(c.parte_corporal || c.tipo_lesao) && (
            <p className="mt-0.5 text-[12px] text-[var(--gfc-text-2)]">{[c.parte_corporal, c.tipo_lesao].filter(Boolean).join(' · ')}</p>
          )}
        </div>
        {c.conduta && (
          <div className="rounded-lg bg-[#F6F8F7] px-3 py-2">
            <p className="text-[11px] text-[var(--gfc-text-2)]">Conduta</p>
            <p className="text-[12.5px] text-[#15211B]">{c.conduta}</p>
          </div>
        )}
        {c.estagio && <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${stageCls}`}>{c.estagio}</span>}
        <dl className="space-y-1 border-t border-[#EEF2EF] pt-3 text-[12px]">
          {c.data_lesao && <div className="flex justify-between"><dt className="text-[var(--gfc-text-2)]">Lesão</dt><dd className="tabular-nums">{fmtDate(c.data_lesao)}</dd></div>}
          {c.data_cirurgia && <div className="flex justify-between"><dt className="text-[var(--gfc-text-2)]">Cirurgia</dt><dd className="tabular-nums">{fmtDate(c.data_cirurgia)}</dd></div>}
          {c.previsao_retorno && (
            <div className="flex justify-between gap-2"><dt className="text-[var(--gfc-text-2)]">Previsão de retorno</dt>
              <dd className={`text-right font-semibold tabular-nums ${daysColor}`}>{fmtDate(c.previsao_retorno)}{daysLabel && <span className="block text-[11px] font-medium">{daysLabel}</span>}</dd></div>
          )}
        </dl>
        {c.observacoes && <p className="text-[12px] italic text-[var(--gfc-text-2)]">{c.observacoes}</p>}
      </div>

      {podeEditar && <div className="mt-auto border-t border-[#EEF2EF] px-5 py-3 space-y-2">
        <button onClick={() => onRegistrar(c)} className="w-full rounded-lg bg-[#075a87] py-2 text-[13px] font-semibold text-white">Registrar atendimento</button>
        <div className="flex gap-2">
        <button onClick={() => onEdit(c)} className="flex-1 rounded-lg border border-[var(--gfc-border)] py-1.5 text-[13px] font-medium text-[#15211B] hover:border-green-300 hover:text-green-700">Editar</button>
        {confirming ? null : (
          <button data-escrita onClick={() => setConfirming(true)} aria-label="Dar alta ou remover caso" className="rounded-lg border border-[var(--gfc-border)] px-3 py-1.5 text-[13px] text-[#41524A] hover:border-green-300 hover:text-green-700">Dar alta</button>
        )}
        </div>
      </div>}
      {podeEditar && confirming && (
        <div className="border-t border-[#EEF2EF] bg-[#F6F8F7] px-5 py-3 text-[12.5px]">
          <label className="flex items-center justify-between gap-3">
            <span className="text-[var(--gfc-text-2)]">Data da alta</span>
            <input type="date" value={alta} onChange={e => setAlta(e.target.value)} className="rounded-md border border-[var(--gfc-border)] bg-white px-2 py-1 tabular-nums" />
          </label>
          <p className="mt-2 text-[11.5px] text-[var(--gfc-text-2)]">O caso sai da lista e fica guardado no histórico da temporada.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button onClick={() => { onDelete(c.id, { alta }); setConfirming(false) }} className="rounded-lg bg-[#0A1912] px-3 py-1.5 text-[13px] font-medium text-white hover:bg-green-800">Confirmar alta</button>
            <button onClick={() => setConfirming(false)} className="rounded-lg border border-[var(--gfc-border)] bg-white px-3 py-1.5 text-[13px] text-[var(--gfc-text-2)]">Cancelar</button>
            <button data-escrita onClick={() => { if (window.confirm('Excluir sem guardar no histórico? Use só para caso lançado por engano.')) { onDelete(c.id, { modo: 'excluir' }); setConfirming(false) } }}
              className="ml-auto px-1 py-1.5 text-[12px] text-[#8A988F] underline-offset-2 hover:text-red-600 hover:underline">Excluir (lançado errado)</button>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── MODAL FORM ───────────────────────────────────────────────────────────────
function ModalForm({ title, children, onClose, onSave, saving }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <p className="bc text-xl font-black uppercase text-gray-900">{title}</p>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div className="p-6 overflow-y-auto modal-scroll flex-1">{children}</div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-2xl">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest text-gray-500 hover:bg-gray-100">Cancelar</button>
          <button onClick={onSave} disabled={saving}
            className="px-5 py-2 rounded-xl bg-red-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-red-700 shadow-sm disabled:opacity-60">
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  )
}

function FormGrid({ children }) { return <div className="grid grid-cols-2 gap-4">{children}</div> }
function FormField({ label, children, span }) {
  return (
    <div className={span ? 'col-span-2' : ''}>
      <label className="block text-[9px] font-black uppercase tracking-widest text-gray-500 mb-1.5">{label}</label>
      {children}
    </div>
  )
}
function SectionDivider({ label }) {
  return (
    <div className="col-span-2 flex items-center gap-2 mt-2">
      <div className="h-px flex-1 bg-gray-100" />
      <span className="text-[8px] font-black uppercase tracking-widest text-gray-400">{label}</span>
      <div className="h-px flex-1 bg-gray-100" />
    </div>
  )
}

// ─── LOG FORM MODAL ───────────────────────────────────────────────────────────
function LogFormModal({ logForm, setLogForm, players, getPhotoUrl, onClose, onSave, saving, isEditing }) {
  const photoUrl = getPhotoUrl(logForm.atleta_id)
  const initials = logForm.jogador ? logForm.jogador.split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase() : ''

  function handleSelectPlayer(p) {
    setLogForm(f => ({
      ...f,
      jogador: p.nome,
      atleta_id: p.id,
      posicao: p.posicao || '',
      pe_dominante: p.pe_dominante || '',
    }))
  }

  const tipoCfg = TIPO_TRABALHO_CFG[logForm.tipo_trabalho] || null

  return (
    <ModalForm title={isEditing ? 'Editar Registro DM' : 'Novo Registro DM'} onClose={onClose} onSave={onSave} saving={saving}>
      <FormGrid>
        {/* DATA / PERÍODO */}
        <SectionDivider label="Data e Período" />
        <FormField label="Data *">
          <input type="date" value={logForm.data} onChange={e => setLogForm(f => ({ ...f, data: e.target.value }))} className="input-field" />
        </FormField>
        <FormField label="Período">
          <select value={logForm.periodo} onChange={e => setLogForm(f => ({ ...f, periodo: e.target.value }))} className="input-field">
            <option value="">Selecione...</option>
            {PERIODOS.map(p => <option key={p}>{p}</option>)}
          </select>
        </FormField>
        <FormField label="Categoria">
          <select value={logForm.categoria} onChange={e => setLogForm(f => ({ ...f, categoria: e.target.value }))} className="input-field">
            {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
          </select>
        </FormField>
        <FormField label="Momento do Treino">
          <select value={logForm.pre_pos} onChange={e => setLogForm(f => ({ ...f, pre_pos: e.target.value }))} className="input-field">
            <option value="">— Não se aplica —</option>
            {PRE_POS_OPCOES.map(p => <option key={p}>{p}</option>)}
          </select>
        </FormField>

        {/* ATLETA */}
        <SectionDivider label="Atleta" />
        <FormField label="Nome do Atleta *" span>
          <PlayerSearchInput
            value={logForm.jogador}
            onChange={name => setLogForm(f => ({ ...f, jogador: name, atleta_id: null }))}
            onSelect={handleSelectPlayer}
            players={players}
            getPhotoUrl={getPhotoUrl}
            placeholder="Buscar pelo nome..."
          />
        </FormField>

        {/* Preview do atleta */}
        {logForm.jogador && (
          <div className="col-span-2">
            <div className="flex items-center gap-3 bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
              {photoUrl
                ? <img src={photoUrl} alt={logForm.jogador} className="w-10 h-10 rounded-full object-cover object-top border border-gray-200" onError={e=>e.target.style.display='none'} />
                : <div className="w-10 h-10 rounded-full bg-red-600 flex items-center justify-center">
                    <span className="bc font-black text-white text-sm">{initials}</span>
                  </div>
              }
              <div className="flex-1">
                <p className="bc font-black text-gray-900 text-sm uppercase"><AtletaLink id={logForm.atleta_id}>{logForm.jogador}</AtletaLink></p>
                <div className="flex gap-3 mt-0.5">
                  {logForm.posicao && <span className="text-[9px] text-gray-500">⚽ {logForm.posicao}</span>}
                  {logForm.pe_dominante && <span className="text-[9px] text-gray-500">👟 Pé {logForm.pe_dominante}</span>}
                </div>
              </div>
              {/* Editar posição/pé manualmente se necessário */}
            </div>
          </div>
        )}

        <FormField label="Posição">
          <input value={logForm.posicao} onChange={e => setLogForm(f => ({ ...f, posicao: e.target.value }))} className="input-field" placeholder="Auto-preenchido pelo elenco" />
        </FormField>
        <FormField label="Pé Dominante">
          <select value={logForm.pe_dominante} onChange={e => setLogForm(f => ({ ...f, pe_dominante: e.target.value }))} className="input-field">
            <option value="">Selecione...</option>
            <option>Direito</option>
            <option>Esquerdo</option>
            <option>Ambidestro</option>
          </select>
        </FormField>

        {/* QUEIXA */}
        <SectionDivider label="Queixa / Atendimento" />
        <FormField label="Local da Queixa">
          <select value={logForm.local_queixa} onChange={e => setLogForm(f => ({ ...f, local_queixa: e.target.value }))} className="input-field">
            <option value="">Selecione...</option>
            {[...new Set([...PARTES_CORPO, ...(logForm.local_queixa ? [logForm.local_queixa] : [])])].map(p => <option key={p}>{p}</option>)}
          </select>
        </FormField>
        <FormField label="Membro Afetado">
          <select value={logForm.membro_afetado} onChange={e => setLogForm(f => ({ ...f, membro_afetado: e.target.value }))} className="input-field">
            <option value="">Selecione...</option>
            {[...new Set([...MEMBROS_AFETADOS, ...(logForm.membro_afetado ? [logForm.membro_afetado] : [])])].map(m => <option key={m}>{m}</option>)}
          </select>
        </FormField>
        <FormField label="HD (Hipótese Diagnóstica)" span>
          <input value={logForm.hd} onChange={e => setLogForm(f => ({ ...f, hd: e.target.value }))} className="input-field" placeholder="Ex: Sobrecarga muscular, Lesão grau 2..." />
        </FormField>

        {/* TIPO DE TRABALHO */}
        <SectionDivider label="Tipo de Trabalho Realizado" />
        <div className="col-span-2">
          <div className="flex flex-wrap gap-2">
            {TIPOS_TRABALHO.map(t => {
              const cfg = TIPO_TRABALHO_CFG[t]
              const selected = logForm.tipo_trabalho === t
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setLogForm(f => ({ ...f, tipo_trabalho: selected ? '' : t }))}
                  className={`tipo-badge ${cfg.color} ${selected ? 'ring-2 ring-offset-1 ring-current' : 'opacity-60 hover:opacity-100'}`}
                >
                  <span>{cfg.icon}</span>
                  <span>{t}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* OBSERVAÇÕES */}
        <FormField label="Observações" span>
          <textarea value={logForm.observacoes} onChange={e => setLogForm(f => ({ ...f, observacoes: e.target.value }))}
            className="input-field resize-none" rows={2} placeholder="Observações adicionais..." />
        </FormField>
      </FormGrid>
    </ModalForm>
  )
}

// ─── RELATÓRIO PRINT ─────────────────────────────────────────────────────────
// Fonte: dm_logs do dia + dm_cases ativos (para o resumo individual)
// Modelos de referência: Relatório_DM_-_Manhã.docx e Relatório_DM_-_Contra_turno.docx

const PRINT_STYLE = `
  @media print {
    @page { size: A4 portrait; margin: 1.8cm 1.6cm; }
    body * { visibility: hidden !important; }
    #relatorio-print, #relatorio-print * { visibility: visible !important; }
    #relatorio-print {
      position: absolute !important;
      top: 0 !important; left: 0 !important;
      width: 100% !important;
      font-family: Arial, sans-serif !important;
      color: #1a1a1a !important;
    }
    .rel-no-print { display: none !important; }
    .rel-table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 0; }
    .rel-table th { background: #063b5c !important; color: white !important; font-size: 8pt; font-weight: 900; padding: 5px 7px; border: 1px solid #aaa; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .rel-table td { border: 1px solid #ccc; padding: 4px 7px; font-size: 9pt; }
    .rel-section-header { background: #1a1a1a !important; color: white !important; font-weight: 900; font-size: 9pt; padding: 4px 8px; text-transform: uppercase; letter-spacing: 0.08em; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .rel-row-alt { background: #edf7f2 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .rel-resumo-nome { font-weight: 900; font-size: 10pt; text-decoration: underline; color: #063b5c; margin: 12pt 0 3pt; }
    .rel-resumo-linha { font-size: 9pt; margin: 2pt 0; }
    .rel-rodape { font-size: 8pt; font-style: italic; color: #555; margin-top: 18pt; text-align: center; }
  }
`

// Mapa: qual seção da tabela cada registro pertence
// Período "Manhã" → PRÉ TREINO + DM; Período "Tarde" ou "Integral" → ATENDIMENTOS
// Quando o relatório é "Manhã", divide em PRÉ TREINO / DM / PÓS TREINO
// Quando é "Tarde" ou "Integral", usa uma seção única ATENDIMENTOS

function RelatorioPrint({ logsDodia, cases, data, periodo, modelo }) {
  const campinas = new Date().toLocaleDateString('pt-BR',{day:'numeric',month:'long',year:'numeric'})
  const dataFormatada = data ? fmtDateLong(data) : campinas

  // Cria um mapa jogador→caso para o resumo individual
  const caseMap = {}
  cases.forEach(c => { caseMap[c.jogador?.toLowerCase().trim()] = c })
  function getCasePorNome(nome) {
    return caseMap[nome?.toLowerCase().trim()] || null
  }

  // Mapa jogador→log do dia (para puxar observações do registro diário no resumo)
  const logMap = {}
  logsDodia.forEach(l => { if (l.jogador) logMap[l.jogador.toLowerCase().trim()] = l })
  function getLogPorNome(nome) {
    return logMap[nome?.toLowerCase().trim()] || null
  }

  // Atletas em Tratamento nos casos — base do RESUMO INDIVIDUAL
  // Aparece no resumo TODOS os casos em Tratamento (independente de ter log do dia)
  const casosEmTratamento = cases.filter(c => c.status === 'Tratamento')
  const jogadoresNosLogs = new Set(logsDodia.map(l => l.jogador?.toLowerCase().trim()))
  // Resumo: todos os que estão em Tratamento
  const resumoAtletas = casosEmTratamento

  // Se não há logs do dia, gera linhas a partir dos casos em Tratamento para a tabela
  const tabelaRows = logsDodia.length > 0 ? logsDodia : casosEmTratamento.map(c => ({
    id: c.id,
    jogador: c.jogador,
    local_queixa: c.parte_corporal || '—',
    membro_afetado: c.membro || '—',
    hd: buildHD(c),
    tipo_trabalho: c.status,
  }))
  // modelo "manha": PRÉ TREINO / ATLETAS NO DM / PÓS TREINO
  // modelo "tarde" ou "integral": uma seção ATENDIMENTOS
  let secoes = []

  if (modelo === 'manha') {
    const preTreino = tabelaRows.filter(l => l.pre_pos === 'Pré Treino')
    const posTreino = tabelaRows.filter(l => l.pre_pos === 'Pós Treino')
    const noDM      = tabelaRows.filter(l => l.tipo_trabalho === 'Tratamento')
    if (preTreino.length) secoes.push({ label: 'PRÉ TREINO', rows: preTreino })
    if (posTreino.length) secoes.push({ label: 'PÓS TREINO', rows: posTreino })
    secoes.push({ label: 'ATLETAS NO DEPARTAMENTO MÉDICO', rows: noDM })
  } else {
    secoes.push({ label: 'ATENDIMENTOS', rows: tabelaRows })
  }

  // Atletas em Tratamento nos casos — base do RESUMO INDIVIDUAL
  // Mostra TODOS os casos em Tratamento (independente de ter log no dia)

  const S = { // inline styles
    page:    { fontFamily:'Arial, sans-serif', maxWidth:740, margin:'0 auto', padding:'24px 0', color:'#1a1a1a', fontSize:10 },
    header:  { textAlign:'center', borderBottom:'2.5px solid #063b5c', paddingBottom:14, marginBottom:20 },
    titulo:  { fontWeight:900, color:'#063b5c', fontSize:20, margin:0, letterSpacing:'0.01em' },
    subtit:  { fontWeight:700, color:'#444', fontSize:14, margin:'4px 0 0' },
    data:    { fontSize:10, color:'#555', marginTop:8 },
    chamada: { fontWeight:900, textAlign:'center', fontSize:11, letterSpacing:'0.08em', marginBottom:16, marginTop:4 },
    secHdr:  { background:'#1a1a1a', color:'white', fontWeight:900, fontSize:9, padding:'4px 8px', textTransform:'uppercase', letterSpacing:'0.08em' },
    th:      { background:'#063b5c', color:'white', fontWeight:900, fontSize:9, padding:'5px 7px', border:'1px solid #aaa', textAlign:'left' },
    td:      { border:'1px solid #ccc', padding:'4px 7px', fontSize:9 },
    tdBold:  { border:'1px solid #ccc', padding:'4px 7px', fontSize:9, fontWeight:700 },
    tdAlt:   { border:'1px solid #ccc', padding:'4px 7px', fontSize:9, background:'#edf7f2' },
    tdBoldAlt:{ border:'1px solid #ccc', padding:'4px 7px', fontSize:9, fontWeight:700, background:'#edf7f2' },
    resNome: { fontWeight:900, fontSize:11, textDecoration:'underline', color:'#063b5c', margin:'14px 0 3px' },
    resLinha:{ fontSize:9, margin:'2px 0' },
    rodape:  { fontSize:8, fontStyle:'italic', color:'#666', marginTop:28, textAlign:'center' },
    resumoTit:{ fontWeight:900, textAlign:'center', fontSize:12, margin:'24px 0 14px', borderTop:'1px solid #ddd', paddingTop:16 },
  }

  return (
    <>
      <style>{PRINT_STYLE}</style>
      <div id="relatorio-print" style={S.page}>

        {/* CABEÇALHO */}
        <div style={S.header}>
          <p style={S.titulo}>Clube Recreativo e Atlético Catalano</p>
          <p style={S.subtit}>Departamento de Fisioterapia</p>
          <p style={S.data}>Catalão, {dataFormatada}.</p>
        </div>

        {/* CHAMADA */}
        <p style={S.chamada}>
          ATLETAS QUE COMPARECERAM NO PERÍODO {periodo === 'Integral' ? 'INTEGRAL' : `DA ${periodo.toUpperCase()}`}.
        </p>

        {/* TABELA COM SEÇÕES */}
        {tabelaRows.length === 0 ? (
          <p style={{textAlign:'center',color:'#888',fontSize:10,padding:'20px 0'}}>
            Nenhum registro encontrado para esta data e período.
          </p>
        ) : (
          <table style={{width:'100%',borderCollapse:'collapse',marginBottom:8,fontSize:9}}>
            {secoes.map((sec, si) => {
              let rowIdx = 0
              return (
                <tbody key={sec.label}>
                  {/* Header da seção */}
                  <tr>
                    <td colSpan={6} style={S.secHdr} className="rel-section-header">{sec.label}</td>
                  </tr>
                  {/* Header de colunas */}
                  <tr>
                    {['NOME','LOCAL DA QUEIXA','MEMBRO','HD','TIPO DE TRABALHO','OBSERVAÇÕES'].map(h => (
                      <th key={h} style={S.th}>{h}</th>
                    ))}
                  </tr>
                  {/* Dados */}
                  {sec.rows.length === 0 ? (
                    <tr><td colSpan={6} style={{...S.td, color:'#888', fontStyle:'italic', textAlign:'center'}}>—</td></tr>
                  ) : sec.rows.map((l, i) => {
                    const alt = i % 2 === 1
                    return (
                      <tr key={l.id} className={alt ? 'rel-row-alt' : ''}>
                        <td style={alt ? S.tdBoldAlt : S.tdBold}><AtletaLink id={l.atleta_id}>{l.jogador || '—'}</AtletaLink></td>
                        <td style={alt ? S.tdAlt : S.td}>{l.local_queixa || '—'}</td>
                        <td style={alt ? S.tdAlt : S.td}>{l.membro_afetado || '—'}</td>
                        <td style={alt ? S.tdAlt : S.td}>{l.hd || '—'}</td>
                        <td style={alt ? S.tdAlt : S.td}>{l.tipo_trabalho || '—'}</td>
                        <td style={{...(alt ? S.tdAlt : S.td), fontStyle:'italic', color:'#555'}}>{l.observacoes || '—'}</td>
                      </tr>
                    )
                  })}
                  {/* Espaço entre seções */}
                  {si < secoes.length - 1 && (
                    <tr><td colSpan={6} style={{padding:'4px',border:'none'}} /></tr>
                  )}
                </tbody>
              )
            })}
          </table>
        )}

        {/* RESUMO DOS ATENDIMENTOS — só para quem está em Tratamento e apareceu no dia */}
        {resumoAtletas.length > 0 && (
          <>
            <p style={S.resumoTit}>RESUMO DOS ATENDIMENTOS:</p>
            {resumoAtletas.map(c => (
              <div key={c.id}>
                <p style={S.resNome} className="rel-resumo-nome"><AtletaLink id={c.atleta_id}>{c.jogador}</AtletaLink></p>
                <p style={S.resLinha} className="rel-resumo-linha">
                  <strong>HD:</strong> {buildHD(c)}.
                </p>
                {c.data_lesao && (
                  <p style={S.resLinha} className="rel-resumo-linha">
                    <strong>Data da lesão:</strong> {fmtDatePtBr(c.data_lesao)}.
                  </p>
                )}
                {c.data_exame && (
                  <p style={S.resLinha} className="rel-resumo-linha">
                    <strong>Data do exame:</strong> {fmtDatePtBr(c.data_exame)}.
                  </p>
                )}
                {c.data_cirurgia && (
                  <p style={S.resLinha} className="rel-resumo-linha">
                    <strong>Data da cirurgia:</strong> {fmtDatePtBr(c.data_cirurgia)}.
                  </p>
                )}
                {c.previsao_retorno && (
                  <p style={{...S.resLinha, color:'#c0392b', fontWeight:600}} className="rel-resumo-linha">
                    <strong>Data de RTT:</strong> {fmtDatePtBr(c.previsao_retorno)} (De acordo com a evolução do atleta).
                  </p>
                )}
                <p style={S.resLinha} className="rel-resumo-linha">
                  {c.sintomatico
                    ? `Atleta sintomático.${c.observacoes ? ' ' + c.observacoes : ''}`
                    : `Atleta assintomático.${c.observacoes ? ' ' + c.observacoes : ''}`}
                </p>
                {c.conduta && (
                  <p style={S.resLinha} className="rel-resumo-linha">
                    <strong>Conduta:</strong> {c.conduta}.
                  </p>
                )}
                {(() => { const logDia = getLogPorNome(c.jogador); return logDia?.observacoes ? (
                  <p style={{...S.resLinha, fontStyle:'italic', color:'#444'}} className="rel-resumo-linha">
                    <strong>Obs. do dia:</strong> {logDia.observacoes}.
                  </p>
                ) : null })()}
              </div>
            ))}
          </>
        )}

        <p style={S.rodape} className="rel-rodape">*Demais atletas não procuraram o DM.</p>
      </div>
    </>
  )
}

// ─── LOGS TABLE ───────────────────────────────────────────────────────────────
function LogsTable({ logs, cases, getPhotoUrl, onDelete, onEdit, onNewLog, onRegistrar, loading, podeEditar }) {
  const [filterDate, setFilterDate] = useState('')
  const [filterTipo, setFilterTipo] = useState('')
  const [filterPeriodo, setFilterPeriodo] = useState('')
  const [groupByDate, setGroupByDate] = useState(true)
  const [selectedLog, setSelectedLog] = useState(null)

  const filtered = logs.filter(l => {
    if (filterDate && (!l.data || !l.data.startsWith(filterDate))) return false
    if (filterTipo && l.tipo_trabalho !== filterTipo) return false
    if (filterPeriodo && l.periodo !== filterPeriodo) return false
    return true
  })

  // Agrupar por data
  const groups = {}
  filtered.forEach(l => {
    const key = l.data ? l.data.substring(0,10) : 'Sem data'
    if (!groups[key]) groups[key] = []
    groups[key].push(l)
  })
  const sortedDates = Object.keys(groups).sort((a,b) => b.localeCompare(a))

  // Resumo rápido por tipo
  const byTipo = {}
  filtered.forEach(l => {
    if (l.tipo_trabalho) byTipo[l.tipo_trabalho] = (byTipo[l.tipo_trabalho]||0) + 1
  })

  return (
    <div>
      {/* MODAL DE DETALHES DO REGISTRO */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setSelectedLog(null)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="bg-gray-900 px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {getPhotoUrl(selectedLog.atleta_id)
                  ? <img src={getPhotoUrl(selectedLog.atleta_id)} alt={selectedLog.jogador} className="w-10 h-10 rounded-full object-cover object-top border-2 border-white/20" onError={e=>e.target.style.display='none'} />
                  : <div className="w-10 h-10 rounded-full bg-red-600 flex items-center justify-center flex-shrink-0">
                      <span className="bc text-[10px] font-black text-white">{(selectedLog.jogador||'').split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase()}</span>
                    </div>
                }
                <div>
                  <p className="font-black text-white text-sm"><AtletaLink id={selectedLog.atleta_id}>{selectedLog.jogador||'—'}</AtletaLink></p>
                  <p className="text-[9px] text-gray-400">{selectedLog.posicao||''}{selectedLog.pe_dominante ? ` · Pé ${selectedLog.pe_dominante}` : ''}</p>
                </div>
              </div>
              <button onClick={() => setSelectedLog(null)} className="text-gray-400 hover:text-white transition-colors text-lg leading-none">✕</button>
            </div>
            {/* Corpo */}
            <div className="px-5 py-4 space-y-3 text-[11px]">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-gray-50 rounded-xl px-3 py-2.5">
                  <p className="text-[8px] font-black uppercase tracking-widest text-gray-400 mb-1">Data</p>
                  <p className="font-bold text-gray-800">{fmtDate(selectedLog.data)||'—'}</p>
                </div>
                <div className="bg-gray-50 rounded-xl px-3 py-2.5">
                  <p className="text-[8px] font-black uppercase tracking-widest text-gray-400 mb-1">Período</p>
                  <p className="font-bold text-gray-800">{selectedLog.periodo||'—'}</p>
                </div>
                <div className="bg-gray-50 rounded-xl px-3 py-2.5">
                  <p className="text-[8px] font-black uppercase tracking-widest text-gray-400 mb-1">Momento</p>
                  <p className="font-bold text-gray-800">{selectedLog.pre_pos||'—'}</p>
                </div>
                <div className="bg-gray-50 rounded-xl px-3 py-2.5">
                  <p className="text-[8px] font-black uppercase tracking-widest text-gray-400 mb-1">Local da Queixa</p>
                  <p className="font-bold text-gray-800">{selectedLog.local_queixa||'—'}</p>
                </div>
                <div className="bg-gray-50 rounded-xl px-3 py-2.5">
                  <p className="text-[8px] font-black uppercase tracking-widest text-gray-400 mb-1">Membro</p>
                  <p className="font-bold text-gray-800">{selectedLog.membro_afetado||'—'}</p>
                </div>
              </div>
              <div className="bg-gray-50 rounded-xl px-3 py-2.5">
                <p className="text-[8px] font-black uppercase tracking-widest text-gray-400 mb-1">HD</p>
                <p className="font-bold text-gray-800">{selectedLog.hd||'—'}</p>
              </div>
              {(() => { const cfg = TIPO_TRABALHO_CFG[selectedLog.tipo_trabalho]; return (
                <div className="bg-gray-50 rounded-xl px-3 py-2.5 flex items-center gap-2">
                  <p className="text-[8px] font-black uppercase tracking-widest text-gray-400 mr-1">Tipo</p>
                  {cfg ? <span className={`tipo-badge ${cfg.color}`}>{cfg.icon} {selectedLog.tipo_trabalho}</span> : <span className="text-gray-500">{selectedLog.tipo_trabalho||'—'}</span>}
                </div>
              )})()}
              {selectedLog.observacoes && (
                <div className="bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
                  <p className="text-[8px] font-black uppercase tracking-widest text-amber-500 mb-1">Observações</p>
                  <p className="text-gray-700 leading-relaxed">{selectedLog.observacoes}</p>
                </div>
              )}
            </div>
            {/* Footer */}
            <div className="px-5 pb-4 flex justify-end gap-2">
              {podeEditar && <button onClick={() => { onEdit(selectedLog); setSelectedLog(null) }}
                className="px-4 py-2 rounded-xl text-[9px] font-black uppercase text-sky-600 hover:bg-sky-50 border border-sky-200 transition-colors">
                Editar registro
              </button>}
              {podeEditar && <button onClick={() => { onDelete(selectedLog.id); setSelectedLog(null) }}
                className="px-4 py-2 rounded-xl text-[9px] font-black uppercase text-red-500 hover:bg-red-50 border border-red-200 transition-colors">
                Excluir registro
              </button>}
              <button onClick={() => setSelectedLog(null)}
                className="px-4 py-2 rounded-xl text-[9px] font-black uppercase bg-gray-800 text-white hover:bg-gray-900 transition-colors">
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOOLBAR */}
      <div className="flex flex-wrap items-end gap-3 mb-5">
        <div>
          <label className="block text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1">Data</label>
          <input type="date" value={filterDate} onChange={e => setFilterDate(e.target.value)}
            className="input-field" style={{width:150}} />
        </div>
        <div>
          <label className="block text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1">Tipo de Trabalho</label>
          <select value={filterTipo} onChange={e => setFilterTipo(e.target.value)} className="input-field" style={{width:170}}>
            <option value="">Todos</option>
            {TIPOS_TRABALHO.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1">Período</label>
          <select value={filterPeriodo} onChange={e => setFilterPeriodo(e.target.value)} className="input-field" style={{width:130}}>
            <option value="">Todos</option>
            {PERIODOS.map(p => <option key={p}>{p}</option>)}
          </select>
        </div>
        {(filterDate||filterTipo||filterPeriodo) && (
          <button onClick={()=>{setFilterDate('');setFilterTipo('');setFilterPeriodo('')}}
            className="px-3 py-2 rounded-xl text-[9px] font-black uppercase text-red-500 hover:bg-red-50 border border-red-200">
            Limpar filtros
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => setGroupByDate(g => !g)}
            className={`px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider border transition-all
              ${groupByDate ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'}`}>
            {groupByDate ? '📅 Por data' : '📋 Lista'}
          </button>
          {podeEditar && <button onClick={onNewLog}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-800 text-white text-[10px] font-black uppercase tracking-widest hover:bg-gray-900 shadow-sm">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4"><path d="M12 5v14M5 12h14"/></svg>
            Novo Registro
          </button>}
        </div>
      </div>

      {/* RESUMO */}
      {filtered.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-1.5">
            <span className="text-[9px] font-black uppercase text-gray-400">Total</span>
            <span className="bc text-base font-black text-gray-800">{filtered.length}</span>
          </div>
          {Object.entries(byTipo).map(([t,n]) => {
            const cfg = TIPO_TRABALHO_CFG[t] || { color:'bg-gray-100 text-gray-600', icon:'•' }
            return (
              <div key={t} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 border ${cfg.color}`}>
                <span className="text-[9px]">{cfg.icon}</span>
                <span className="text-[9px] font-black uppercase">{t}</span>
                <span className="bc text-sm font-black">{n}</span>
              </div>
            )
          })}
        </div>
      )}

      {loading && <div className="flex items-center justify-center py-20"><div className="w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>}

      {!loading && logs.length === 0 && cases.length > 0 && (
        <div className="mb-4 space-y-3">
          <div className="rounded-xl border border-[var(--gfc-border)] bg-white p-4">
            <p className="text-[14px] font-semibold">Nenhum atendimento diário lançado</p>
            <p className="mt-1 text-[12px] text-[var(--gfc-text-2)]">{podeEditar ? "Registre os atendimentos realizados a partir dos casos abaixo. Eles aparecerão na tabela e no relatório diário." : "Os atendimentos realizados aparecerão aqui quando forem lançados pela equipe do DM."}</p>
          </div>
          <CasosEmAcompanhamento casos={cases} getPhotoUrl={getPhotoUrl} onRegistrar={podeEditar ? onRegistrar : undefined} />
        </div>
      )}
      {!loading && filtered.length === 0 && (logs.length > 0 || cases.length === 0) && (
        <div className="bg-white border-2 border-dashed border-gray-200 rounded-2xl p-16 flex flex-col items-center">
          <p className="text-4xl mb-3">📋</p>
          <p className="bc text-xl font-black uppercase text-gray-400">
            {logs.length === 0 ? 'Nenhum registro' : 'Nenhum registro para esses filtros'}
          </p>
          {podeEditar && logs.length === 0 && (
            <button onClick={onNewLog} className="mt-4 px-5 py-2.5 rounded-xl bg-gray-800 text-white text-[10px] font-black uppercase tracking-widest hover:bg-gray-900">
              + Novo Registro
            </button>
          )}
        </div>
      )}

      {!loading && filtered.length > 0 && groupByDate && (
        <div className="space-y-5">
          {sortedDates.map(date => {
            const dayLogs = groups[date]
            // Sub-totais por tipo
            const dayTipo = {}
            dayLogs.forEach(l => { if (l.tipo_trabalho) dayTipo[l.tipo_trabalho] = (dayTipo[l.tipo_trabalho]||0)+1 })
            return (
              <div key={date}>
                {/* Header do dia */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="flex items-center gap-2 bg-gray-800 rounded-xl px-3 py-1.5">
                    <span className="text-[9px] font-black uppercase text-white/60">📅</span>
                    <span className="bc text-sm font-black text-white">{fmtDate(date)}</span>
                  </div>
                  <span className="text-[9px] font-black text-gray-400 uppercase">{dayLogs.length} atleta{dayLogs.length!==1?'s':''}</span>
                  <div className="flex gap-1.5">
                    {Object.entries(dayTipo).map(([t,n]) => {
                      const cfg = TIPO_TRABALHO_CFG[t] || { color:'bg-gray-100 text-gray-600', icon:'•' }
                      return (
                        <span key={t} className={`tipo-badge ${cfg.color}`}>{cfg.icon} {t} ({n})</span>
                      )
                    })}
                  </div>
                  <div className="flex-1 h-px bg-gray-200" />
                </div>

                {/* Tabela do dia */}
                <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                  <table className="w-full text-[10px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500 w-8">#</th>
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Atleta</th>
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Posição</th>
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Período</th>
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Local da Queixa</th>
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Membro</th>
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">HD</th>
                        <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Tipo de Trabalho</th>
                        {podeEditar && <th className="px-4 py-2.5" />}
                      </tr>
                    </thead>
                    <tbody>
                      {dayLogs.map((log, i) => {
                        const photo = getPhotoUrl(log.atleta_id)
                        const initials = (log.jogador||'').split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase()
                        const tipoCfg = TIPO_TRABALHO_CFG[log.tipo_trabalho]
                        const hasObs = !!log.observacoes
                        return (
                          <tr key={log.id} onClick={() => setSelectedLog(log)}
                            className={`log-row border-b border-gray-50 cursor-pointer hover:bg-green-50/50 transition-colors ${i%2?'bg-gray-50/50':''}`}>
                            <td className="px-4 py-2.5 text-gray-400 font-bold">{i+1}</td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                {photo
                                  ? <img src={photo} alt={log.jogador} className="w-7 h-7 rounded-full object-cover object-top border border-gray-100 flex-shrink-0" onError={e=>e.target.style.display='none'} />
                                  : <div className="w-7 h-7 rounded-full bg-red-600 flex items-center justify-center flex-shrink-0">
                                      <span className="bc text-[9px] font-black text-white">{initials}</span>
                                    </div>
                                }
                                <div>
                                  <p className="font-bold text-gray-800 whitespace-nowrap"><AtletaLink id={log.atleta_id} onClick={e => e.stopPropagation()}>{log.jogador||'—'}</AtletaLink></p>
                                  <div className="flex items-center gap-1">
                                    {log.pe_dominante && <p className="text-[8px] text-gray-400">Pé {log.pe_dominante}</p>}
                                    {hasObs && <span className="text-[7px] bg-amber-100 text-amber-600 font-black px-1 py-0.5 rounded">OBS</span>}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{log.posicao||'—'}</td>
                            <td className="px-4 py-2.5">
                              <div className="flex flex-col items-start gap-1">
                                {log.periodo && <span className="bg-gray-100 text-gray-600 text-[8px] font-black px-2 py-0.5 rounded-full uppercase">{log.periodo}</span>}
                                {log.pre_pos && <span className={`text-[8px] font-black px-2 py-0.5 rounded-full uppercase border ${(PRE_POS_CFG[log.pre_pos]||{}).color||'bg-gray-100 text-gray-600'}`}>{log.pre_pos}</span>}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-gray-600">{log.local_queixa||'—'}</td>
                            <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{log.membro_afetado||'—'}</td>
                            <td className="px-4 py-2.5 text-gray-700 font-medium max-w-[160px]">
                              <span className="truncate block">{log.hd||'—'}</span>
                            </td>
                            <td className="px-4 py-2.5">
                              {tipoCfg
                                ? <span className={`tipo-badge ${tipoCfg.color}`}>{tipoCfg.icon} {log.tipo_trabalho}</span>
                                : <span className="text-gray-400">—</span>
                              }
                            </td>
                            {podeEditar && <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <button onClick={e => { e.stopPropagation(); onEdit(log) }} className="text-gray-300 hover:text-sky-500 transition-colors text-sm" title="Editar">✎</button>
                                <button data-escrita onClick={e => { e.stopPropagation(); onDelete(log.id) }} className="text-gray-300 hover:text-red-500 transition-colors text-sm" title="Excluir">✕</button>
                              </div>
                            </td>}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {!loading && filtered.length > 0 && !groupByDate && (
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
          <table className="w-full text-[10px]">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Data</th>
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Atleta</th>
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Posição</th>
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Período</th>
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Local da Queixa</th>
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Membro</th>
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">HD</th>
                <th className="px-4 py-2.5 text-left font-black uppercase tracking-widest text-gray-500">Tipo de Trabalho</th>
                {podeEditar && <th className="px-4 py-2.5" />}
              </tr>
            </thead>
            <tbody>
              {filtered.map((log,i) => {
                const photo = getPhotoUrl(log.atleta_id)
                const initials = (log.jogador||'').split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase()
                const tipoCfg = TIPO_TRABALHO_CFG[log.tipo_trabalho]
                const hasObs = !!log.observacoes
                return (
                  <tr key={log.id} onClick={() => setSelectedLog(log)}
                    className={`log-row border-b border-gray-50 cursor-pointer hover:bg-green-50/50 transition-colors ${i%2?'bg-gray-50/50':''}`}>
                    <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap font-medium">{fmtDate(log.data)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        {photo
                          ? <img src={photo} alt={log.jogador} className="w-7 h-7 rounded-full object-cover object-top border border-gray-100 flex-shrink-0" onError={e=>e.target.style.display='none'} />
                          : <div className="w-7 h-7 rounded-full bg-red-600 flex items-center justify-center flex-shrink-0"><span className="bc text-[9px] font-black text-white">{initials}</span></div>
                        }
                        <div>
                          <span className="font-bold text-gray-800 whitespace-nowrap block"><AtletaLink id={log.atleta_id} onClick={e => e.stopPropagation()}>{log.jogador||'—'}</AtletaLink></span>
                          {hasObs && <span className="text-[7px] bg-amber-100 text-amber-600 font-black px-1 py-0.5 rounded">OBS</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{log.posicao||'—'}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        {log.periodo && <span className="bg-gray-100 text-gray-600 text-[8px] font-black px-2 py-0.5 rounded-full uppercase">{log.periodo}</span>}
                        {log.pre_pos && <span className={`text-[8px] font-black px-2 py-0.5 rounded-full uppercase border ${(PRE_POS_CFG[log.pre_pos]||{}).color||'bg-gray-100 text-gray-600'}`}>{log.pre_pos}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-gray-600">{log.local_queixa||'—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{log.membro_afetado||'—'}</td>
                    <td className="px-4 py-2.5 text-gray-700 font-medium max-w-[160px]"><span className="truncate block">{log.hd||'—'}</span></td>
                    <td className="px-4 py-2.5">
                      {tipoCfg ? <span className={`tipo-badge ${tipoCfg.color}`}>{tipoCfg.icon} {log.tipo_trabalho}</span> : <span className="text-gray-400">—</span>}
                    </td>
                    {podeEditar && <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <button onClick={e => { e.stopPropagation(); onEdit(log) }} className="text-gray-300 hover:text-sky-500 transition-colors text-sm" title="Editar">✎</button>
                        <button data-escrita onClick={e => { e.stopPropagation(); onDelete(log.id) }} className="text-gray-300 hover:text-red-500 transition-colors text-sm" title="Excluir">✕</button>
                      </div>
                    </td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── ABA GRÁFICOS ─────────────────────────────────────────────────────────────
function TabGraficos({ logs, cases }) {
  const [mesSel, setMesSel] = useState('todos')
  const [anoSel, setAnoSel] = useState('todos')

  const TIPOS = ['Tratamento', 'Recovery', 'Manutenção', 'Preventivo / Ativação', 'Avaliação']
  const TIPO_COLORS = {
    'Tratamento':            '#DC2626',
    'Recovery':              '#F59E0B',
    'Manutenção':            '#0EA5E9',
    'Preventivo / Ativação': '#0a7bb8',
    'Avaliação':             '#7C8B83',
    'Outros':                '#C8D3CC',
  }
  const MESES_NOMES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez']
  const MESES_LONGOS = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']

  const allLogs = (logs || []).filter(l => l.data)
  const allCases = cases || []
  const dia = l => String(l.data).slice(0, 10)

  const mesesDisp = [...new Set(allLogs.map(l => dia(l).slice(0, 7)))].sort()
  const anosDisp = [...new Set(mesesDisp.map(m => m.slice(0, 4)))].sort()

  const logsFiltered = allLogs.filter(l => {
    const d = dia(l)
    if (anoSel !== 'todos' && !d.startsWith(anoSel)) return false
    if (mesSel !== 'todos' && d.slice(0, 7) !== mesSel) return false
    return true
  })

  const periodoLabel = mesSel !== 'todos'
    ? `${MESES_LONGOS[parseInt(mesSel.split('-')[1]) - 1]} de ${mesSel.split('-')[0]}`
    : anoSel !== 'todos' ? anoSel : 'Todo o período'

  const tipoOf = l => (TIPOS.includes(l.tipo_trabalho) ? l.tipo_trabalho : 'Outros')
  const tiposPresentes = [...TIPOS, 'Outros'].filter(t => logsFiltered.some(l => tipoOf(l) === t))

  // Agrupa contando por tipo
  const agrupar = keyFn => {
    const out = {}
    logsFiltered.forEach(l => {
      const k = keyFn(l)
      if (!k) return
      out[k] = out[k] || {}
      const t = tipoOf(l)
      out[k][t] = (out[k][t] || 0) + 1
    })
    return out
  }
  const soma = obj => Object.values(obj).reduce((s, v) => s + v, 0)

  // Linha do tempo: por dia quando o período cabe em um mês, por mês nos demais casos
  const mesesNoFiltro = [...new Set(logsFiltered.map(l => dia(l).slice(0, 7)))]
  const porDia = mesesNoFiltro.length <= 1
  const serie = agrupar(l => (porDia ? dia(l) : dia(l).slice(0, 7)))
  const serieKeys = Object.keys(serie).sort()
  const serieLabel = k => {
    if (porDia) { const [, m, d] = k.split('-'); return `${d}/${m}` }
    const [y, m] = k.split('-'); return `${MESES_NOMES[parseInt(m) - 1]}/${y.slice(2)}`
  }

  const byQueixa = Object.entries(agrupar(l => (l.local_queixa || '').trim() || null)).sort((a, b) => soma(b[1]) - soma(a[1])).slice(0, 12)
  const byPosicao = Object.entries(agrupar(l => (l.posicao || '').trim() || null)).sort((a, b) => soma(b[1]) - soma(a[1]))
  const chaveAtleta = l => l.atleta_id ? `atleta:${l.atleta_id}` : `nome:${l.jogador.trim()}`
  const atletasNoRelatorio = new Map(logsFiltered.filter(l => l.jogador?.trim()).map(l => [chaveAtleta(l), l]))
  const byAtleta = Object.entries(agrupar(l => l.jogador?.trim() ? chaveAtleta(l) : null)).sort((a, b) => soma(b[1]) - soma(a[1]))

  const tipoCount = {}
  logsFiltered.forEach(l => { const t = tipoOf(l); tipoCount[t] = (tipoCount[t] || 0) + 1 })
  const diasComAtendimento = new Set(logsFiltered.map(dia)).size
  const mediaDia = diasComAtendimento ? (logsFiltered.length / diasComAtendimento).toFixed(1) : '0'
  const emTratamento = allCases.filter(c => c.status === 'Tratamento').length

  function Legenda() {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {tiposPresentes.map(t => (
          <span key={t} className="flex items-center gap-1.5 text-[12px] text-[var(--gfc-text-2)]">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: TIPO_COLORS[t] }} />{t}
          </span>
        ))}
      </div>
    )
  }

  function Painel({ titulo, detalhe, children, className = '' }) {
    return (
      <section className={`rounded-xl border border-[var(--gfc-border)] bg-white shadow-[var(--shadow-box)] ${className}`} style={{ breakInside: 'avoid' }}>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gfc-border)] px-5 py-3.5">
          <h3 className="text-[15px] font-semibold text-[#0A1912]">{titulo}</h3>
          {detalhe && <span className="text-[12px] text-[var(--gfc-text-2)]">{detalhe}</span>}
        </header>
        <div className="p-5">{children}</div>
      </section>
    )
  }

  // Barras horizontais empilhadas
  function Barras({ dados, labelWidth = 150, atletas }) {
    const max = Math.max(...dados.map(([, d]) => soma(d)), 1)
    return (
      <div className="space-y-2">
        {dados.map(([chave, d]) => {
          const total = soma(d)
          const atleta = atletas?.get(chave)
          const nome = atleta?.jogador || chave
          return (
            <div key={chave} className="flex items-center gap-3">
              <span className="truncate text-right text-[13px] text-[#15211B]" style={{ width: labelWidth, flexShrink: 0 }} title={nome}><AtletaLink id={atleta?.atleta_id}>{nome}</AtletaLink></span>
              <div className="flex h-6 flex-1 overflow-hidden rounded-md bg-[#F1F4F2]">
                <div className="flex h-full" style={{ width: `${(total / max) * 100}%` }}>
                  {tiposPresentes.map(t => d[t] ? (
                    <div key={t} title={`${t}: ${d[t]}`} className="flex h-full items-center justify-center text-[11px] font-semibold text-white"
                      style={{ width: `${(d[t] / total) * 100}%`, background: TIPO_COLORS[t] }}>
                      {(d[t] / max) > 0.08 ? d[t] : ''}
                    </div>
                  ) : null)}
                </div>
              </div>
              <span className="w-8 flex-shrink-0 text-right text-[13px] font-semibold tabular-nums text-[#0A1912]">{total}</span>
            </div>
          )
        })}
      </div>
    )
  }

  // Colunas empilhadas da linha do tempo (SVG responsivo)
  function Colunas() {
    const totais = serieKeys.map(k => soma(serie[k]))
    const maxRaw = Math.max(...totais, 1)
    const passo = maxRaw <= 5 ? 1 : maxRaw <= 10 ? 2 : maxRaw <= 25 ? 5 : maxRaw <= 50 ? 10 : 20
    const max = Math.ceil(maxRaw / passo) * passo
    const ticks = Array.from({ length: max / passo + 1 }, (_, i) => i * passo)
    const W = 1000, H = 260, L = 36, R = 8, T = 18, B = 30
    const cw = W - L - R, ch = H - T - B
    const slot = cw / Math.max(serieKeys.length, 1)
    const bw = Math.min(46, slot * 0.62)
    const mostrarRotulo = i => serieKeys.length <= 16 || i % Math.ceil(serieKeys.length / 16) === 0
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Atendimentos ao longo do período">
        {ticks.map(v => {
          const y = T + ch - (v / max) * ch
          return (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y} y2={y} stroke={v === 0 ? '#C8D3CC' : '#EEF2EF'} />
              <text x={L - 8} y={y + 4} fontSize="11" fill="#7C8B83" textAnchor="end">{v}</text>
            </g>
          )
        })}
        {serieKeys.map((k, i) => {
          const cx = L + slot * i + slot / 2
          let acc = 0
          return (
            <g key={k}>
              {tiposPresentes.map(t => {
                const v = serie[k][t] || 0
                if (!v) return null
                const h = (v / max) * ch
                const y = T + ch - acc - h
                acc += h
                return <rect key={t} x={cx - bw / 2} y={y} width={bw} height={h} fill={TIPO_COLORS[t]}><title>{`${serieLabel(k)} · ${t}: ${v}`}</title></rect>
              })}
              <text x={cx} y={T + ch - acc - 6} fontSize="11" fontWeight="600" fill="#15211B" textAnchor="middle">{totais[i]}</text>
              {mostrarRotulo(i) && <text x={cx} y={H - 10} fontSize="11" fill="#7C8B83" textAnchor="middle">{serieLabel(k)}</text>}
            </g>
          )
        })}
      </svg>
    )
  }

  const PRINT_STYLE_GRAF = `@media print {
    body>*{visibility:hidden!important}
    #rel-graficos,#rel-graficos *{visibility:visible!important}
    #rel-graficos{position:absolute!important;top:0!important;left:0!important;width:100%!important}
    .no-print{display:none!important}
    .print-only{display:block!important}
  }`

  const kpis = [
    { label: 'Atendimentos', value: logsFiltered.length },
    { label: 'Atletas atendidos', value: byAtleta.length },
    { label: 'Dias com atendimento', value: diasComAtendimento },
    { label: 'Média por dia', value: mediaDia },
    { label: 'Casos em tratamento hoje', value: emTratamento, tone: emTratamento ? 'text-red-700' : '' },
  ]

  return (
    <div className="dm-font fade-in space-y-5">
      <style>{PRINT_STYLE_GRAF}</style>

      {/* Filtros */}
      <div className="no-print flex flex-wrap items-end gap-3 rounded-xl border border-[var(--gfc-border)] bg-white px-4 py-3 shadow-[var(--shadow-box)]">
        <label className="text-[12px] text-[var(--gfc-text-2)]">
          <span className="mb-1 block">Ano</span>
          <select value={anoSel} onChange={e => { setAnoSel(e.target.value); setMesSel('todos') }}
            className="w-28 rounded-lg border border-[var(--gfc-border)] bg-white px-3 py-1.5 text-[13px] text-[#15211B] focus:border-green-600 focus:outline-none">
            <option value="todos">Todos</option>
            {anosDisp.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="text-[12px] text-[var(--gfc-text-2)]">
          <span className="mb-1 block">Mês</span>
          <select value={mesSel} onChange={e => setMesSel(e.target.value)}
            className="w-44 rounded-lg border border-[var(--gfc-border)] bg-white px-3 py-1.5 text-[13px] text-[#15211B] focus:border-green-600 focus:outline-none">
            <option value="todos">Todos os meses</option>
            {mesesDisp.filter(m => anoSel === 'todos' || m.startsWith(anoSel)).map(m => {
              const [y, mo] = m.split('-')
              return <option key={m} value={m}>{MESES_LONGOS[parseInt(mo) - 1]} {y}</option>
            })}
          </select>
        </label>
        {(mesSel !== 'todos' || anoSel !== 'todos') && (
          <button onClick={() => { setMesSel('todos'); setAnoSel('todos') }}
            className="rounded-lg px-3 py-1.5 text-[13px] text-[var(--gfc-text-2)] hover:bg-[#EEF2EF] hover:text-[#15211B]">Limpar</button>
        )}
        <span className="ml-auto self-center text-[13px] text-[var(--gfc-text-2)]">{periodoLabel}</span>
        <button onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gfc-border)] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#15211B] shadow-[var(--shadow-box)] hover:border-green-300 hover:text-green-700">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4"><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" /></svg>
          Exportar PDF
        </button>
      </div>

      <div id="rel-graficos" className="space-y-5">
        {/* Cabeçalho só na impressão */}
        <div className="print-only hidden border-b-2 border-[#0a7bb8] pb-3">
          <p style={{ fontSize: 18, fontWeight: 700, color: '#0A1912', margin: 0 }}>Clube Recreativo e Atlético Catalano · Departamento médico</p>
          <p style={{ fontSize: 12, color: '#66756D', margin: '2px 0 0' }}>Relatório de atendimentos · {periodoLabel}</p>
        </div>

        {logsFiltered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD6CF] bg-white px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-[#0A1912]">Nenhum atendimento no período</p>
            <p className="mt-1 text-sm text-[var(--gfc-text-2)]">Os gráficos usam os registros diários do DM.</p>
          </div>
        ) : (
          <>
            {/* Indicadores */}
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {kpis.map(k => (
                <div key={k.label} className="rounded-xl border border-[var(--gfc-border)] bg-white px-4 py-3.5 shadow-[var(--shadow-box)]">
                  <p className="text-[12px] text-[var(--gfc-text-2)]">{k.label}</p>
                  <p className={`mt-1 text-[26px] font-bold leading-none tabular-nums text-[#0A1912] ${k.tone || ''}`}>{k.value}</p>
                </div>
              ))}
            </div>

            {/* Distribuição por tipo de trabalho */}
            <Painel titulo="Tipo de trabalho" detalhe={`${logsFiltered.length} atendimentos`}>
              <div className="flex h-3 overflow-hidden rounded-full bg-[#F1F4F2]">
                {tiposPresentes.map(t => (
                  <div key={t} style={{ width: `${(tipoCount[t] / logsFiltered.length) * 100}%`, background: TIPO_COLORS[t] }} title={`${t}: ${tipoCount[t]}`} />
                ))}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                {tiposPresentes.map(t => (
                  <div key={t} className="flex items-center gap-2.5">
                    <span className="h-8 w-1 rounded-full" style={{ background: TIPO_COLORS[t] }} />
                    <div>
                      <p className="text-[12px] text-[var(--gfc-text-2)]">{t}</p>
                      <p className="text-[15px] font-semibold tabular-nums text-[#0A1912]">
                        {tipoCount[t]} <span className="text-[12px] font-normal text-[var(--gfc-text-2)]">({Math.round((tipoCount[t] / logsFiltered.length) * 100)}%)</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Painel>

            {/* Linha do tempo */}
            <Painel titulo={porDia ? 'Atendimentos por dia' : 'Atendimentos por mês'} detalhe={<Legenda />}>
              <Colunas />
            </Painel>

            <div className="grid gap-5 xl:grid-cols-2">
              {byQueixa.length > 0 && (
                <Painel titulo="Local da queixa" detalhe={byQueixa.length === 12 ? '12 mais frequentes' : null}>
                  <Barras dados={byQueixa} labelWidth={130} />
                </Painel>
              )}
              {byPosicao.length > 0 && (
                <Painel titulo="Posição">
                  <Barras dados={byPosicao} labelWidth={130} />
                </Painel>
              )}
            </div>

            {byAtleta.length > 0 && (
              <Painel titulo="Atendimentos por atleta" detalhe={<Legenda />}>
                <Barras dados={byAtleta} labelWidth={180} atletas={atletasNoRelatorio} />
              </Painel>
            )}
          </>
        )}
      </div>
    </div>
  )
}


// ─── PÁGINA PRINCIPAL ─────────────────────────────────────────────────────────
export default function DmPage({ podeEditar, temporadas, temporadaAtual }) {
  const [tab,          setTab]          = useState(0)
  const [cases,        setCases]        = useState([])
  const [logs,         setLogs]         = useState([])
  const [players,      setPlayers]      = useState([])
  const atletasPorId = useMemo(() => new Map(players.map(p => [p.id, p])), [players])
  const getPhotoUrl = atletaId => urlFotoAtleta(atletasPorId.get(atletaId)?.foto_id)
  const [loading,      setLoading]      = useState(true)
  const [erroCarga,    setErroCarga]    = useState('')
  const [showCaseForm, setShowCaseForm] = useState(false)
  const [showLogForm,  setShowLogForm]  = useState(false)
  const [caseForm,     setCaseForm]     = useState(emptyCase())
  const [logForm,      setLogForm]      = useState(emptyLog())
  const [editId,       setEditId]       = useState(null)
  const [editLogId,    setEditLogId]    = useState(null)
  const [saving,       setSaving]       = useState(false)
  const [filterStatus, setFilterStatus] = useState('Todos')
  const [photoModal,   setPhotoModal]   = useState(null)
  const [relData,      setRelData]      = useState('')
  const [relPeriodo,   setRelPeriodo]   = useState('Tarde')
  const [relFilter,    setRelFilter]    = useState('Todos')
  const [relModelo,    setRelModelo]    = useState('tarde')

  // ── MAPA DE DOR E FICHA DA FISIO ──────────────────────────────────────────
  const fichaApi = useMemo(() => ({
    listar: () => fetch('/api/dm/ficha', { cache: 'no-store' }).then(jsonOuErro),
    criar: (tipo, corpo) => fetch('/api/dm/ficha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, ...corpo }) }).then(jsonOuErro),
    acao: (tipo, id, acao) => fetch('/api/dm/ficha', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, id, acao }) }).then(jsonOuErro),
  }), [])
  const carregarQuestionario = useCallback(() => fetch('/api/dm/ficha?questionario=1', { cache: 'no-store' }).then(jsonOuErro).then(d => d.questionario || []), [])
  const hojeIso = useMemo(() => hojeBR().iso, [])
  const [pendenciasClinicas, setPendenciasClinicas] = useState(0)
  useEffect(() => { let vivo = true; fichaApi.listar().then(d => { if (vivo) setPendenciasClinicas((d.ocorrencias || []).filter(o => !o.liberado_em).length) }).catch(() => {}); return () => { vivo = false } }, [fichaApi, tab])

  // ── CARGA ──────────────────────────────────────────────────────────────────
  async function loadAll() {
    setLoading(true)
    setErroCarga('')
    try {
      const [dmRes, squadRes] = await Promise.all([
        fetch('/api/dm'),
        fetch('/api/squad'),
      ])
      if (!dmRes.ok || !squadRes.ok) throw new Error('Não foi possível carregar os dados do DM.')
      const dmData    = await dmRes.json()
      const squadData = await squadRes.json()
      setCases(dmData.cases || [])
      setLogs(dmData.logs   || [])
      setPlayers(squadData.players || [])
    } catch (err) {
      setErroCarga('Não foi possível carregar os dados do DM. Tente novamente.')
      console.error('[DM] Erro ao carregar:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadAll() }, [])

  useEffect(() => {
    const hoje = hojeBR().iso
    setCaseForm(f => ({ ...f, data_entrada: f.data_entrada || hoje }))
    setLogForm(f  => ({ ...f, data: f.data || hoje }))
    setRelData(hoje)
  }, [])

  // ── SALVAR CASO ────────────────────────────────────────────────────────────
  async function saveCase() {
    if (!podeEditar) return
    if (!caseForm.jogador.trim()) return
    setSaving(true)
    try {
      const url    = editId ? `/api/dm/${editId}` : '/api/dm'
      const method = editId ? 'PUT' : 'POST'
      const res    = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body: JSON.stringify({type:'case',...caseForm}) })
      const data   = await res.json()
      if (!res.ok) throw new Error(data.error)
      if (method === 'PUT') setCases(prev => prev.map(c => c.id===editId ? data.case : c))
      else setCases(prev => [data.case,...prev])
      setShowCaseForm(false); setEditId(null); setCaseForm(emptyCase())
    } catch (e) { alert('Erro ao salvar: '+e.message) }
    finally { setSaving(false) }
  }

  function novoAtendimento(caso) {
    if (!podeEditar) return
    const atleta = caso ? atletasPorId.get(caso.atleta_id) : undefined
    setEditLogId(null)
    setLogForm({
      ...emptyLog(), data: hojeBR().iso,
      atleta_id: caso?.atleta_id ?? null,
      jogador: caso?.jogador ?? '',
      posicao: atleta?.posicao ?? '',
      pe_dominante: atleta?.pe_dominante ?? '',
      local_queixa: caso?.parte_corporal ?? '',
      membro_afetado: caso?.membro ?? '',
      hd: caso ? buildHD(caso) === '—' ? '' : buildHD(caso) : '',
      tipo_trabalho: TIPOS_TRABALHO.includes(caso?.status) ? caso.status : '',
    })
    setShowLogForm(true)
  }

  // ── SALVAR LOG ─────────────────────────────────────────────────────────────
  async function saveLog() {
    if (!podeEditar) return
    if (!logForm.jogador?.trim() || !logForm.data) { alert('Informe o atleta e a data do atendimento.'); return }
    setSaving(true)
    try {
      const url    = editLogId ? `/api/dm/${editLogId}` : '/api/dm'
      const method = editLogId ? 'PUT' : 'POST'
      const res    = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body: JSON.stringify({type:'log',...logForm}) })
      const data   = await res.json()
      if (!res.ok) throw new Error(data.error)
      if (method === 'PUT') setLogs(prev => prev.map(l => Number(l.id)===Number(editLogId) ? data.log : l))
      else setLogs(prev => [data.log,...prev])
      setShowLogForm(false); setLogForm(emptyLog()); setEditLogId(null); setTab(2)
    } catch (e) { alert('Erro ao salvar: '+e.message) }
    finally { setSaving(false) }
  }

  function editLog(l) {
    if (!podeEditar) return
    setLogForm({
      data: l.data ? l.data.substring(0,10) : '',
      jogador: l.jogador||'', atleta_id: l.atleta_id||null, posicao: l.posicao||'', pe_dominante: l.pe_dominante||'',
      categoria: l.categoria||'Profissional', periodo: l.periodo||getPeriodoPorHora(),
      local_queixa: l.local_queixa||'', membro_afetado: l.membro_afetado||'',
      hd: l.hd||'', tipo_trabalho: l.tipo_trabalho||'', pre_pos: l.pre_pos||'',
      observacoes: l.observacoes||'',
    })
    setEditLogId(l.id)
    setShowLogForm(true)
  }

  async function deleteCase(id, opts = {}) {
    if (!podeEditar) return
    try {
      const q = new URLSearchParams({ type: 'case', ...(opts.modo ? { modo: opts.modo } : {}), ...(opts.alta ? { alta: opts.alta } : {}) })
      const res = await fetch(`/api/dm/${id}?${q}`,{method:'DELETE'})
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setCases(prev => prev.filter(c => Number(c.id)!==Number(id)))
    } catch (e) { alert('Erro ao deletar: '+e.message) }
  }

  async function deleteLog(id) {
    if (!podeEditar) return
    try {
      const res = await fetch(`/api/dm/${id}?type=log`,{method:'DELETE'})
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setLogs(prev => prev.filter(l => Number(l.id)!==Number(id)))
    } catch (e) { alert('Erro ao deletar: '+e.message) }
  }

  function editCase(c) {
    if (!podeEditar) return
    setCaseForm({
      jogador: c.jogador||'', atleta_id: c.atleta_id||null, disponibilidade: c.disponibilidade||'', parte_corporal: c.parte_corporal||'', tipo_lesao: c.tipo_lesao||'',
      diagnostico: c.diagnostico||'', hd_texto: c.hd_texto||'', estagio: c.estagio||'',
      status: c.status||'Tratamento', membro: c.membro||'',
      sintomatico: c.sintomatico!==undefined ? c.sintomatico : true, conduta: c.conduta||'',
      data_entrada: c.data_entrada ? c.data_entrada.substring(0,10) : '',
      data_lesao: c.data_lesao ? c.data_lesao.substring(0,10) : '',
      data_exame: c.data_exame ? c.data_exame.substring(0,10) : '',
      data_cirurgia: c.data_cirurgia ? c.data_cirurgia.substring(0,10) : '',
      previsao_retorno: c.previsao_retorno ? c.previsao_retorno.substring(0,10) : '',
      observacoes: c.observacoes||'',
    })
    setEditId(c.id)
    setShowCaseForm(true)
  }

  // Handler para selecionar atleta no form de caso
  function handleCasePlayerSelect(p) {
    setCaseForm(f => ({ ...f, jogador: p.nome, atleta_id: p.id }))
  }

  const statusCount = STATUS_OPTIONS.reduce((acc,s) => {
    acc[s] = cases.filter(c => c.status===s).length; return acc
  }, {})
  const filteredCases = filterStatus==='Todos' ? cases : cases.filter(c => c.status===filterStatus)
  const casesParaRelatorio = relFilter==="Todos" ? cases : cases.filter(c => c.status===relFilter)
  // Logs do dia selecionado, filtrados por periodo
  const logsParaRelatorio = logs.filter(l => {
    if (!l.data) return false
    const logDate = l.data.substring(0,10)
    if (logDate !== relData) return false
    if (relPeriodo !== "Integral" && l.periodo && l.periodo !== relPeriodo) return false
    return true
  })

  return (
    <div className={podeEditar ? 'gfc' : 'gfc gfc-consulta'}>
      <style>{STYLE}</style>
      <Page wide className="dm-font">
        <PageHeader title="Departamento médico" subtitle={podeEditar ? undefined : "Somente consulta"}
          actions={podeEditar ? <Button icon="mais" onClick={() => { setCaseForm({...emptyCase(), data_entrada: hojeBR().iso}); setEditId(null); setShowCaseForm(true) }}>Novo caso</Button> : null}>
          <a className="btn btn-ghost" href="/saude/disponibilidade#fisioterapia">Boletim da Fisioterapia</a>
          <div className="dm-resumo grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat icon="dm" label="Total no DM" value={cases.length} tone="slate" />
            <Stat icon="alerta" label="Tratamento" value={statusCount['Tratamento'] || 0} tone="red" />
            <Stat icon="atualizar" label="Recovery" value={statusCount['Recovery'] || 0} tone="amber" />
            <Stat icon="pulso" label="Manutenção" value={statusCount['Manutenção'] || 0} tone="blue" />
          </div>
          <Tabs items={TABS.map((t, i) => ({ id: i, label: t }))} value={tab} onChange={setTab} />
        </PageHeader>
          {pendenciasClinicas > 0 && tab !== 6 && (
            <button type="button" onClick={() => setTab(6)} className="mb-4 w-full rounded-xl border-2 border-red-200 bg-red-50 p-3 text-left text-sm text-red-800">
              <b>{pendenciasClinicas} atleta(s) com dor durante teste aguardando liberação clínica.</b> Abrir Mapa de Dor e Ficha →
            </button>
          )}

          {erroCarga && <div className="alert alert-error" role="alert">{erroCarga} <button onClick={loadAll} className="btn btn-ghost btn-sm">Tentar novamente</button></div>}

          {/* ── RELATÓRIO DIÁRIO ── */}
          {tab===0 && (
            <>
              <div className="flex flex-wrap gap-1.5 mb-4">
                {['Todos',...STATUS_OPTIONS].map(s => {
                  const cfg = s!=='Todos' ? STATUS_CFG[s] : null
                  const count = s==='Todos' ? cases.length : statusCount[s]||0
                  return (
                    <button key={s} onClick={() => setFilterStatus(s)}
                      className={`rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors
                        ${filterStatus===s ? 'border-[#0A1912] bg-[#0A1912] text-white' : 'border-[var(--gfc-border)] bg-white text-[#41524A] hover:border-green-300 hover:text-green-700'}`}>
                      {s} <span className="ml-0.5 opacity-60">{count}</span>
                    </button>
                  )
                })}
              </div>

              {loading && <div className="flex items-center justify-center py-20"><div className="w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>}

              {!loading && !erroCarga && filteredCases.length===0 && (
                <EmptyState icon="dm" title={filterStatus==='Todos' ? 'Nenhum atleta no DM' : `Nenhum atleta em ${filterStatus}`} />
              )}

              {!loading && filteredCases.length>0 && (
                <div className="space-y-6">
                  {(filterStatus==='Todos' ? STATUS_OPTIONS : [filterStatus]).map(status => {
                    const group = filteredCases.filter(c => c.status===status)
                    if (!group.length) return null
                    const cfg = STATUS_CFG[status]
                    return (
                      <div key={status}>
                        <div className="flex items-center gap-2 mb-3">
                          <span className={`h-2 w-2 rounded-full ${cfg.dot}`} />
                          <p className="text-[15px] font-semibold text-[#0A1912]">{status}</p>
                          <span className={`text-[8px] font-black px-2 py-0.5 rounded-full ${cfg.badge}`}>{group.length}</span>
                          <div className="flex-1 h-px bg-gray-200 ml-1" />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                          {group.map(c => (
                            <CaseCard key={c.id} c={c} getPhotoUrl={getPhotoUrl}
                              onEdit={editCase} onDelete={deleteCase} onRegistrar={novoAtendimento} podeEditar={podeEditar}
                              onPhotoClick={podeEditar && atletasPorId.has(c.atleta_id) ? setPhotoModal : undefined} />
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {/* ── REGISTROS DM ── */}
          {tab===2 && (
            <LogsTable
              logs={logs}
              cases={cases}
              onRegistrar={novoAtendimento}
              podeEditar={podeEditar}
              getPhotoUrl={getPhotoUrl}
              onDelete={deleteLog}
              onEdit={editLog}
              onNewLog={() => novoAtendimento()}
              loading={loading || !!erroCarga}
            />
          )}

          {/* ── GERAR RELATÓRIO ── */}
          {tab===3 && (
            <>
              {/* CONTROLES */}
              <div className="bg-white border border-gray-200 rounded-2xl p-5 mb-5 shadow-sm">
                <div className="flex flex-wrap gap-4 items-end">
                  {/* Data */}
                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1.5">Data do Relatório</label>
                    <input type="date" value={relData} onChange={e => setRelData(e.target.value)} className="input-field" style={{width:160}} />
                  </div>

                  {/* Período */}
                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1.5">Período</label>
                    <select value={relPeriodo} onChange={e => {
                      setRelPeriodo(e.target.value)
                      setRelModelo(e.target.value === 'Manhã' ? 'manha' : 'tarde')
                    }} className="input-field" style={{width:130}}>
                      {PERIODOS_REL.map(p => <option key={p}>{p}</option>)}
                    </select>
                  </div>

                  {/* Modelo */}
                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1.5">Modelo</label>
                    <div className="flex gap-1.5">
                      {[
                        { key:'manha', label:'☀️ Manhã', desc:'PRÉ / DM / PÓS' },
                        { key:'tarde', label:'🌙 Tarde', desc:'Atendimentos' },
                      ].map(m => (
                        <button key={m.key} onClick={() => setRelModelo(m.key)}
                          className={`px-3 py-2 rounded-xl border text-[9px] font-black transition-all text-left
                            ${relModelo===m.key ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'}`}>
                          <div>{m.label}</div>
                          <div className={`text-[7px] mt-0.5 ${relModelo===m.key ? 'text-gray-300' : 'text-gray-400'}`}>{m.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Botão imprimir */}
                  <div className="ml-auto self-end">
                    <button onClick={() => window.print()}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-green-700 text-white text-[10px] font-black uppercase tracking-widest hover:bg-green-800 shadow-sm transition-colors">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
                        <polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/>
                        <rect x="6" y="14" width="12" height="8"/>
                      </svg>
                      Salvar PDF
                    </button>
                  </div>
                </div>

                {/* Dica */}
                <p className="text-[8px] text-gray-400 mt-3 flex items-center gap-1.5">
                  <span>💡</span>
                  <span>
                    O relatório usa os <strong>Registros DM</strong> da data selecionada como tabela de atendimentos.
                    Quando não há registros no dia, exibe automaticamente os <strong>Atletas em Tratamento</strong> ativos.
                    O Resumo Individual sempre mostra todos os <strong>Casos DM ativos</strong> em Tratamento.
                  </span>
                </p>
              </div>

              {/* PREVIEW HEADER */}
              <div className="flex items-center gap-3 mb-3">
                <span className="text-[9px] font-black uppercase tracking-widest text-gray-400">Preview</span>
                <span className="bg-gray-800 text-white text-[8px] font-black px-2 py-0.5 rounded-full">
                  {logsParaRelatorio.length} log{logsParaRelatorio.length!==1?'s':''}
                </span>
                {cases.filter(c => c.status==='Tratamento').length > 0 && (
                  <span className="bg-red-100 text-red-700 text-[8px] font-black px-2 py-0.5 rounded-full">
                    {cases.filter(c => c.status==='Tratamento').length} em tratamento
                  </span>
                )}
                <div className="flex-1 h-px bg-gray-200" />
                {!relData && (
                  <span className="text-[8px] text-amber-600 font-bold">⚠ Selecione uma data</span>
                )}
              </div>

              {/* PREVIEW DO RELATÓRIO */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                <RelatorioPrint
                  logsDodia={logsParaRelatorio}
                  cases={cases}
                  data={relData}
                  periodo={relPeriodo}
                  modelo={relModelo}
                />
              </div>
            </>
          )}

          {/* ── GRÁFICOS ── */}
          {tab===4 && (
            <TabGraficos logs={logs} cases={cases} />
          )}

          {/* ── STATUS RECUPERAÇÃO ── */}
          {tab===1 && (
            <TabHistorico getPhotoUrl={getPhotoUrl} players={players} podeEditar={podeEditar} temporadas={temporadas} temporadaAtual={temporadaAtual} />
          )}

          {tab===5 && (
            <TabStatusRecuperacao players={players} getPhotoUrl={getPhotoUrl} podeEditar={podeEditar} />
          )}

          {tab===6 && (
            <TabMapaDor players={players} dmLogs={logs} dmCasos={cases} carregarQuestionario={carregarQuestionario} api={fichaApi} podeEditar={podeEditar} hoje={hojeIso} />
          )}
      </Page>

      {/* ── MODAL CASO ── */}
      {podeEditar && showCaseForm && (
        <ModalForm title={editId ? 'Editar Caso DM' : 'Novo Caso DM'} onClose={() => { setShowCaseForm(false); setEditId(null) }} onSave={saveCase} saving={saving}>
          <FormGrid>
            <SectionDivider label="Identificação" />
            <FormField label="Jogador *" span>
              <PlayerSearchInput
                value={caseForm.jogador}
                onChange={name => setCaseForm(f => ({ ...f, jogador: name, atleta_id: null }))}
                onSelect={handleCasePlayerSelect}
                players={players}
                getPhotoUrl={getPhotoUrl}
                placeholder="Buscar pelo nome..."
              />
            </FormField>
            <FormField label="Status">
              <select value={caseForm.status} onChange={e => setCaseForm(p => ({ ...p, status: e.target.value }))} className="input-field">
                {STATUS_OPTIONS.map(s => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            {/* Etapa 10: o que a comissão vê. Só a situação e a previsão de retorno saem do DM. */}
            <FormField label="Disponibilidade para a comissão">
              <select value={caseForm.disponibilidade} onChange={e => setCaseForm(p => ({ ...p, disponibilidade: e.target.value }))} className="input-field">
                <option value="">Automática (pelo status e estágio)</option>
                <option value="indisponivel">Indisponível</option>
                <option value="restrito">Treina com restrição</option>
                <option value="disponivel">Disponível</option>
              </select>
            </FormField>

            <SectionDivider label="Diagnóstico" />
            <FormField label="HD (Hipótese Diagnóstica)" span>
              <input value={caseForm.hd_texto} onChange={e => setCaseForm(p => ({ ...p, hd_texto: e.target.value }))} className="input-field" placeholder="Ex: Lesão grau 2 do Reto femoral direito" />
              <p className="text-[8px] text-gray-400 mt-1">Se preenchido, substitui o campo diagnóstico no relatório.</p>
            </FormField>
            <FormField label="Diagnóstico (lista)">
              <select value={caseForm.diagnostico} onChange={e => setCaseForm(p => ({ ...p, diagnostico: e.target.value }))} className="input-field">
                <option value="">Selecione...</option>
                {DIAGNOSTICOS.map(s => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Parte do Corpo">
              <select value={caseForm.parte_corporal} onChange={e => setCaseForm(p => ({ ...p, parte_corporal: e.target.value }))} className="input-field">
                <option value="">Selecione...</option>
                {PARTES_CORPO.map(s => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Tipo de Lesão">
              <select value={caseForm.tipo_lesao} onChange={e => setCaseForm(p => ({ ...p, tipo_lesao: e.target.value }))} className="input-field">
                <option value="">Selecione...</option>
                {TIPOS_LESAO.map(s => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Membro">
              <select value={caseForm.membro} onChange={e => setCaseForm(p => ({ ...p, membro: e.target.value }))} className="input-field">
                <option value="">Selecione...</option>
                {MEMBROS.map(s => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Estágio">
              <select value={caseForm.estagio} onChange={e => setCaseForm(p => ({ ...p, estagio: e.target.value }))} className="input-field">
                <option value="">Selecione...</option>
                {ESTAGIOS.map(s => <option key={s}>{s}</option>)}
              </select>
            </FormField>

            <SectionDivider label="Quadro Clínico" />
            <FormField label="Sintomático" span>
              <div className="flex gap-3">
                {[true,false].map(v => (
                  <button key={String(v)} onClick={() => setCaseForm(p => ({ ...p, sintomatico: v }))}
                    className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all
                      ${caseForm.sintomatico===v ? v ? 'bg-red-600 text-white border-red-600' : 'bg-green-600 text-white border-green-600' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
                    {v ? 'Sintomático' : 'Assintomático'}
                  </button>
                ))}
              </div>
            </FormField>
            <FormField label="Conduta" span>
              <textarea value={caseForm.conduta} onChange={e => setCaseForm(p => ({ ...p, conduta: e.target.value }))} className="input-field resize-none" rows={2} placeholder="Ex: SIS, Laser, bicicleta e fortalecimento de CORE" />
            </FormField>
            <FormField label="Observações" span>
              <textarea value={caseForm.observacoes} onChange={e => setCaseForm(p => ({ ...p, observacoes: e.target.value }))} className="input-field resize-none" rows={2} placeholder="Observações clínicas adicionais..." />
            </FormField>

            <SectionDivider label="Datas" />
            <FormField label="Data da Lesão"><input type="date" value={caseForm.data_lesao} onChange={e => setCaseForm(p => ({ ...p, data_lesao: e.target.value }))} className="input-field" /></FormField>
            <FormField label="Data do Exame"><input type="date" value={caseForm.data_exame} onChange={e => setCaseForm(p => ({ ...p, data_exame: e.target.value }))} className="input-field" /></FormField>
            <FormField label="Data da Cirurgia"><input type="date" value={caseForm.data_cirurgia} onChange={e => setCaseForm(p => ({ ...p, data_cirurgia: e.target.value }))} className="input-field" /></FormField>
            <FormField label="Previsão RTT"><input type="date" value={caseForm.previsao_retorno} onChange={e => setCaseForm(p => ({ ...p, previsao_retorno: e.target.value }))} className="input-field" /></FormField>
            <FormField label="Data de Entrada no DM"><input type="date" value={caseForm.data_entrada} onChange={e => setCaseForm(p => ({ ...p, data_entrada: e.target.value }))} className="input-field" /></FormField>
          </FormGrid>
        </ModalForm>
      )}

      {/* ── MODAL LOG ── */}
      {podeEditar && showLogForm && (
        <LogFormModal
          logForm={logForm}
          setLogForm={setLogForm}
          players={players}
          getPhotoUrl={getPhotoUrl}
          onClose={() => { setShowLogForm(false); setEditLogId(null); setLogForm(emptyLog()) }}
          onSave={saveLog}
          saving={saving}
          isEditing={!!editLogId}
        />
      )}

      {/* ── MODAL FOTO ── */}
      {podeEditar && <PhotoSelectorModal
        atleta={atletasPorId.get(photoModal)}
        aoVincular={(id, foto_id) => setPlayers(lista => lista.map(p => p.id === id ? { ...p, foto_id } : p))}
        onClose={() => setPhotoModal(null)}
      />}
    </div>
  )
}
