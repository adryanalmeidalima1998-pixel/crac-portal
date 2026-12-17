export type Zona = { key: string; label: string; view: 'front' | 'back'; x: number; y: number; central: boolean; words: string[] }
export type Lado = 'D' | 'E' | 'B' | null
export type Relato = { data: string | Date; texto: string | string[]; membro?: string | null; intensidade?: number | null; origem?: string }
export type Ponto = { zona: string; lado: 'D' | 'E' | null; rotulo: string; contagem: number; intensidade: number | null; ultimo: string; origens: Record<string, number> }
export type Agregado = { pontos: Ponto[]; naoMapeados: { rotulo: string; contagem: number; ultimo: string; origens: Record<string, number> }[]; relatos: number; diasComDor: number; porDia: Record<string, number> }
export const ZONAS: Zona[]
export function zona(key: string): Zona | null
export function norm(s: unknown): string
export function ladoDe(texto: string, membro?: string | null): Lado
export function regiaoDe(texto: string, membro?: string | null): { zona: string; lado: Lado } | null
export function trechos(texto: string | string[]): string[]
export function agregarDor(relatos: Relato[], opcoes: { hoje: string; dias?: number }): Agregado
export function rotuloDe(zona: string, lado: Lado): string
export function posicao(zona: string, lado: Lado): { view: 'front' | 'back'; x: number; y: number; semLado?: boolean } | null
export const CORPO_PATH: string
export const CABECA_PATH: string
export function corDoPonto(p: Ponto): string
