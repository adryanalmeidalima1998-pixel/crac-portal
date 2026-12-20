"use client";
import Link from "next/link";
import { useState } from "react";
import { centavos, moedaCent as br, apurar, type Plano } from "@/lib/previsao";
import s from "./plano.module.css";

export function Captacao({ plano }: { plano: Plano }) {
  const [fonte, F] = useState(""),
    [extra, X] = useState("0");
  const a = apurar(plano);
  const cobertura = centavos(fonte),
    adicional = centavos(extra);
  const custo = adicional === null ? null : a.total + adicional;
  const valido = custo !== null && Number.isSafeInteger(custo) && custo >= 0;
  const calculado =
    valido && cobertura !== null && Number.isSafeInteger(cobertura);
  return (
    <section>
      <h2>Simular meta de captação</h2>
      <p>
        O cálculo usa os meses do formulário. Some apenas despesas ainda fora da
        projeção e informe recursos confirmados para o mesmo período e objeto.
        Deixe de fora permutas, propostas e cotas disponíveis.
      </p>
      <div className={s.grade}>
        <label>
          Custos adicionais do período (R$)
          <input
            value={extra}
            inputMode="decimal"
            onChange={(e) => X(e.target.value)}
          />
        </label>
        <label>
          Cobertura confirmada (R$)
          <input
            value={fonte}
            placeholder="A informar"
            inputMode="decimal"
            onChange={(e) => F(e.target.value)}
          />
        </label>
      </div>
      <div className={s.grade} aria-live="polite">
        <div>
          Custo do cenário<h2>{valido ? br(custo) : "—"}</h2>
        </div>
        <div>
          Acima da previsão
          <h2>{valido ? br(Math.max(0, custo - plano.referencia)) : "—"}</h2>
        </div>
        <div>
          Falta captar em dinheiro
          <h2>{calculado ? br(Math.max(0, custo - cobertura)) : "Pendente"}</h2>
        </div>
      </div>
      <p>
        {a.margem === null ? "Cálculo parcial com os custos informados. " : ""}
        Simulação local, sem lançamento financeiro.
      </p>
      <Link href="/comercial/propriedades">
        Consultar propriedades, vendas e permutas
      </Link>
    </section>
  );
}
