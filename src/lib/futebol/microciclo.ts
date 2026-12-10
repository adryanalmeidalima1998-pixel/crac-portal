/**
 * Microciclo: valências, focos de goleiro, categorias de exercício, fases do jogo, datas da semana e rótulo MD.
 * Adaptado do Guarani (guarani-corpo-tecnico/lib/microciclo.js): mesma lógica, tipada para o CRAC.
 */
type Foco = { grupo?: string; label: string; cor: string; texto: string; fundo: string; desc: string };
export const VALENCIAS: Record<string, Foco> = {
  forca: { grupo: 'Físicas', label: 'Força', cor: '#0b2545', texto: '#fff', fundo: '#e6ecf4', desc: 'Ações de alta tensão, duelos e fortalecimento em espaço reduzido.' },
  potencia: { grupo: 'Físicas', label: 'Potência', cor: '#13315c', texto: '#fff', fundo: '#e7edf6', desc: 'Saltos, arrancadas, mudanças de direção e ações intensas.' },
  resistencia: { grupo: 'Físicas', label: 'Resistência', cor: '#1b9ad6', texto: '#fff', fundo: '#e3f2fb', desc: 'Maior volume e espaço, intensidade mantida por mais tempo.' },
  velocidade: { grupo: 'Físicas', label: 'Velocidade', cor: '#facc15', texto: '#1f1a00', fundo: '#fef9db', desc: 'Estímulos curtos e máximos, com recuperação completa.' },
  agilidade: { grupo: 'Físicas', label: 'Agilidade', cor: '#f59e0b', texto: '#1f1400', fundo: '#fef3e0', desc: 'Aceleração, desaceleração, cortes e reação.' },
  prevencao: { grupo: 'Físicas', label: 'Prevenção', cor: '#e11d48', texto: '#fff', fundo: '#fde8ed', desc: 'Estabilidade, equilíbrio muscular e regiões vulneráveis.' },
  tecnico: { grupo: 'Com bola', label: 'Técnico', cor: '#7c3aed', texto: '#fff', fundo: '#f0e9fd', desc: 'Passe, domínio, condução, finalização e fundamentos.' },
  tatico: { grupo: 'Com bola', label: 'Tático', cor: '#1e3a8a', texto: '#fff', fundo: '#e8edf8', desc: 'Organização, posicionamento, pressão, transições e bolas paradas.' },
  integrado: { grupo: 'Com bola', label: 'Integrado / jogo', cor: '#0f766e', texto: '#fff', fundo: '#e2f2f0', desc: 'Jogos reduzidos e atividades que combinam técnica, tática e físico.' },
  ativacao: { grupo: 'Com bola', label: 'Ativação pré-jogo', cor: '#0ea5e9', texto: '#fff', fundo: '#e0f2fe', desc: 'Sessão curta de véspera, com baixo volume e alta qualidade.' },
  recuperacao: { grupo: 'Recuperação', label: 'Recuperação', cor: '#cbd5d0', texto: '#2f3a34', fundo: '#f4f7f5', desc: 'Regenerativo, mobilidade leve e estratégias pós-jogo.' },
  folga: { grupo: 'Recuperação', label: 'Folga', cor: '#e5e7eb', texto: '#4b5563', fundo: '#f9fafb', desc: 'Dia sem atividade.' },
}

export const FOCOS_GOLEIRO: Record<string, Foco> = {
  defesa: { label: 'Defesa do gol', cor: '#1d4ed8', texto: '#fff', fundo: '#e7eefc', desc: 'Técnica de defesa, quedas e encaixe.' },
  saidas: { label: 'Saídas e cruzamentos', cor: '#0369a1', texto: '#fff', fundo: '#e0f0fa', desc: 'Domínio da área, saídas altas e baixas.' },
  pes: { label: 'Jogo com os pés', cor: '#0891b2', texto: '#fff', fundo: '#e2f4f8', desc: 'Saída curta, reposição e distribuição longa.' },
  umxum: { label: '1x1 e posicionamento', cor: '#4338ca', texto: '#fff', fundo: '#ebeafd', desc: 'Fechamento de ângulo, bloqueios e leitura do atacante.' },
  reacao: { label: 'Reação e reflexo', cor: '#7c3aed', texto: '#fff', fundo: '#f0e9fd', desc: 'Estímulos curtos de reação e segundas bolas.' },
  potencia: { label: 'Potência e saltos', cor: '#3f7d4e', texto: '#fff', fundo: '#e8f2eb', desc: 'Impulsão, deslocamentos explosivos e força específica.' },
  integrado: { label: 'Integrado com a linha', cor: '#0f766e', texto: '#fff', fundo: '#e2f2f0', desc: 'Participação no treino coletivo e finalizações.' },
  recuperacao: { label: 'Recuperação', cor: '#cbd5d0', texto: '#2f3a34', fundo: '#f4f7f5', desc: 'Regenerativo e mobilidade.' },
}

export const CATEGORIAS: Record<"campo" | "goleiros", string[]> = {
  campo: ['Aquecimento', 'Rondo / posse', 'Jogo reduzido', 'Jogo posicional', 'Setorial', 'Finalização', 'Coletivo', 'Bola parada', 'Físico-técnico', 'Físico', 'Recuperação'],
  goleiros: ['Aquecimento', 'Técnica de defesa', 'Quedas', 'Saídas e cruzamentos', 'Jogo com os pés', '1x1', 'Reação', 'Potência', 'Integrado com a linha', 'Recuperação'],
}

export const FASES = ['Organização ofensiva', 'Organização defensiva', 'Transição ofensiva', 'Transição defensiva', 'Bola parada ofensiva', 'Bola parada defensiva']

export const opcoesFoco = (tipo: string) => (tipo === 'goleiros' ? FOCOS_GOLEIRO : VALENCIAS)
export const focoDe = (tipo: string, chave: string | null | undefined): Foco | null => (chave ? opcoesFoco(tipo)[chave] : null) || null

// ─── Datas ───────────────────────────────────────────────────────────────────
export const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
export const addDias = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const segundaDe = (iso: string) => addDias(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7))
export const hojeLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
export const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')

/** Rótulo MD do dia em relação aos jogos: MD no dia do jogo, MD-n antes (até 6), MD+n depois (até 3). */
export function rotuloMD(dia: string, datasJogos: string[]): string {
  if (!datasJogos?.length) return ''
  if (datasJogos.includes(dia)) return 'MD'
  const t = new Date(dia + 'T12:00:00Z').getTime()
  const dif = (d: string) => Math.round((new Date(d + 'T12:00:00Z').getTime() - t) / 86400000)
  const proximos = datasJogos.map(dif).filter(x => x > 0).sort((a, b) => a - b)
  const anteriores = datasJogos.map(dif).filter(x => x < 0).sort((a, b) => b - a)
  if (proximos.length && proximos[0] <= 6) {
    if (anteriores.length && -anteriores[0] <= 2 && -anteriores[0] < proximos[0]) return `MD+${-anteriores[0]}`
    return `MD-${proximos[0]}`
  }
  if (anteriores.length && -anteriores[0] <= 3) return `MD+${-anteriores[0]}`
  return ''
}
