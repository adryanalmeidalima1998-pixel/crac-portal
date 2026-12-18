import {pauta,piloto} from "./pauta";
import { minutas } from "./minutas";
import { integracao } from "./integracoes";
import { mandato } from "./mandatos";
import { selecao } from "./selecao";
import { sugestao, entrevista } from "./decisoes";
import { imprensa } from "./imprensa";
import { direito, pacote, permuta, loja } from "./comercial";
import { insumos } from "./insumos";
import { delegacao } from "./jogo";
import { guarda, depreciacao } from "./bens";
import { assinatura, biblioteca } from "./assinatura";
import { composicao } from "./folha";
import { admissao, presenca } from "./pessoal";
import { cenario, envelope, proposta } from "./elenco";
import { regularidade, prestacao, parcela } from "./prestacao";
import { reembolso, urgencia } from "./reembolso";
import type { Modelo } from "./motor";
export const modelos: Record<string, Modelo> = {
  pauta,piloto,
  minutas,
  integracao,
  mandato,
  selecao,
  sugestao,
  entrevista,
  imprensa,
  direito,
  pacote,
  permuta,
  loja,
  insumos,
  delegacao,
  guarda,
  depreciacao,
  assinatura,
  biblioteca,
  composicao,
  admissao,
  presenca,
  cenario,
  envelope,
  proposta,
  reembolso,
  urgencia,
  regularidade,
  prestacao,
  parcela,
};
