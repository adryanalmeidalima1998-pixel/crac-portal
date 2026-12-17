export class ErroClinico extends Error { status: number; constructor(msg: string, status?: number) }
export const TESTES: string[]
export const RESTRICOES: string[]
export const AVISO_PRIVACIDADE: string
export type Restricao = { atleta: string; atleta_id: number | null; restricao: string; regiao: string | null; inicio: string; fim: string | null; observacao: string | null }
export type Ocorrencia = { atleta: string; atleta_id: number | null; teste: string; data: string; interrompeu: boolean; regiao: string; intensidade: number | null; observacao: string | null }
export function validarRestricao(b?: Record<string, unknown>): Restricao
export function validarOcorrencia(b?: Record<string, unknown>): Ocorrencia
export function restricaoAtiva(r: Record<string, unknown>, hoje: string): boolean
export function ocorrenciaPendente(o: Record<string, unknown>): boolean
export function alertasClinicos(a?: Record<string, unknown>): Array<Record<string, unknown>>
export function relatosDoAtleta(atleta: string, fontes?: Record<string, unknown>): Array<Record<string, unknown>>
