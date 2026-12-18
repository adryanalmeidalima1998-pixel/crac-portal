"use client";
import { useState } from "react";
import type { Pendencia } from "@/server/pendencias";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  Search,
  X,
} from "lucide-react";
import s from "./inicio.module.css";

const tipos = [
  { id: "alerta", nome: "Ação necessária" },
  { id: "atencao", nome: "Atenção" },
  { id: "info", nome: "Informativos" },
] as const;
const limpar = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
// O contador resume grupos de pendências. A quantidade dentro de cada grupo
// é informada pelo serviço do módulo, inclusive nos casos com valores.
function detalhe(p: Pendencia) {
  const texto = p.detalhe;
  const n = texto.match(/^(\d+) /)?.[1];
  if (!n) return texto;
  const unico = Number(n) === 1;
  const concordancia = texto
    .replace(
      /^(\d+) (item|ordem)\(ns\)/,
      (_, q, s) => q + " " + (unico ? s : s.slice(0, -1) + "ns"),
    )
    .replace(
      /^(\d+) (parcela|pedido|contrato|documento|tarefa|rascunho|oportunidade|contrapartida)\(s\)/,
      (_, q, s) => q + " " + s + (unico ? "" : "s"),
    )
    .replace(
      /^(\d+) dispensação\(ões\) pendente\(s\)/,
      (_, q) =>
        q + (unico ? " dispensação pendente" : " dispensações pendentes"),
    );
  return unico
    ? concordancia
        .replace("1 item reservados", "1 item reservado")
        .replace("1 pedido aprovados", "1 pedido aprovado")
        .replace("1 oportunidade abertas", "1 oportunidade aberta")
        .replace(
          "1 contrapartida não entregues",
          "1 contrapartida não entregue",
        )
    : concordancia;
}
const limite = 4;
export function FilaInicio({ alertas }: { alertas: Pendencia[] }) {
  const [nivel, filtrar] = useState<Pendencia["nivel"] | null>(null);
  const [busca, consultar] = useState("");
  const [pag, ir] = useState(0);
  const termos = limpar(busca).split(/\s+/);
  const atuais = alertas.filter((p) =>
    termos.every((t) =>
      limpar([p.modulo, p.titulo, detalhe(p)].join(" ")).includes(t),
    ),
  );
  const contagens = tipos.map((t) => ({
    ...t,
    n: atuais.filter((p) => p.nivel === t.id).length,
  }));
  const lista = atuais.filter((p) => !nivel || p.nivel === nivel);
  const paginas = Math.ceil(lista.length / limite);
  const indice = Math.max(0, Math.min(pag, paginas - 1));
  return (
    <section id="pendencias" className={s.fila} aria-labelledby="t-pendencias">
      <div className={s.topoFila}>
        <h2 id="t-pendencias">
          Pendências por assunto <span>{alertas.length}</span>
        </h2>
        {alertas.length > 0 && (
          <div className={s.pesquisa}>
            <Search size={16} aria-hidden />
            <input
              aria-label="Filtrar pendências"
              placeholder="Filtrar pendências"
              value={busca}
              onChange={(e) => {
                consultar(e.target.value);
                ir(0);
              }}
            />
            {busca && (
              <button
                aria-label="Limpar filtro"
                onClick={() => {
                  consultar("");
                  ir(0);
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>
        )}
      </div>
      {alertas.length > 0 && (
        <>
          <div
            className={s.resumoFila}
            role="group"
            aria-label="Filtrar por prioridade"
          >
            {contagens.map(({ id, nome, n }) => (
              <button
                key={id}
                type="button"
                data-nivel={id}
                aria-pressed={nivel === id}
                disabled={!n && nivel !== id}
                onClick={() => {
                  filtrar(id === nivel ? null : id);
                  ir(0);
                }}
              >
                <span>
                  <i />
                  {nome}
                </span>
                <b>{n}</b>
              </button>
            ))}
          </div>
          <div className={s.distribuicao} aria-hidden>
            {contagens.map(({ id, n }) =>
              n > 0 ? (
                <div
                  key={id}
                  data-nivel={id}
                  style={{ flex: n, opacity: nivel && nivel !== id ? 0.22 : 1 }}
                />
              ) : null,
            )}
          </div>
        </>
      )}
      <div className={s.blocoFila}>
        {lista.slice(indice * limite, (indice + 1) * limite).map((p) => (
          <Link
            className={s.tarefa}
            key={p.id}
            href={p.href}
            data-nivel={p.nivel}
          >
            <i
              aria-label={tipos.find((t) => t.id === p.nivel)?.nome}
              role="img"
            />
            <span>
              <strong>{p.titulo}</strong>
              <small>{detalhe(p)}</small>
            </span>
            <em>{p.modulo}</em>
            <ArrowUpRight size={17} aria-hidden />
          </Link>
        ))}
        {!lista.length && (
          <p className={s.vazio}>
            {!alertas.length
              ? "Você está em dia. Nenhuma pendência para o seu perfil."
              : "Nenhuma pendência encontrada com esses filtros."}
          </p>
        )}
      </div>
      <div className={s.rodapeFila}>
        {nivel || busca ? (
          <button
            className={s.reset}
            onClick={() => {
              filtrar(null);
              consultar("");
              ir(0);
            }}
          >
            Remover filtros <X size={14} />
          </button>
        ) : (
          <span />
        )}
        <span aria-live="polite">
          {lista.length > 0 && (
            <>
              {indice * limite + 1}–
              {Math.min(lista.length, (indice + 1) * limite)} de {lista.length}
            </>
          )}
        </span>
        {paginas > 1 && (
          <>
            <button
              disabled={!indice}
              aria-label="Pendências anteriores"
              onClick={() => ir(indice - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              disabled={indice + 1 === paginas}
              aria-label="Próximas pendências"
              onClick={() => ir(indice + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </>
        )}
      </div>
    </section>
  );
}
