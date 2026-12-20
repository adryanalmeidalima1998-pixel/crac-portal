"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ChevronDown, LayoutGrid } from "lucide-react";
import type { Modulo } from "@/lib/modulos";
import { ICONES } from "./icones";
import s from "./areas.module.css";

const secoes = [
  [
    "Gestão",
    ["financeiro", "compras", "estoque", "patrimonio", "juridico", "rh"],
  ],
  ["Futebol", ["futebol", "operacao", "programacao", "saude", "scouting"]],
  ["Receitas", ["comercial", "marketing", "crac-tv", "store"]],
  ["Clube", ["aprovacoes", "inteligencia", "configuracoes"]],
] as const;
export function Areas({
  modulos,
  atual,
  fecharMenu,
}: {
  modulos: Modulo[];
  atual: Modulo | null;
  fecharMenu: () => void;
}) {
  const painel = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const el = painel.current!;
    const sair = (ev: Event) => {
      if (!el.contains(ev.target as Node)) el.open = false;
    };
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && el.open) {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("focusin", sair);
    document.addEventListener("pointerdown", sair);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("focusin", sair);
      document.removeEventListener("pointerdown", sair);
      document.removeEventListener("keydown", tecla);
    };
  }, []);
  const atalhos = [
    ["/goiano", "Orçamento do Goiano"],
    ["/financeiro/orcamento", "Por centro de custo"],
    ["/financeiro/parceiros?papel=fornecedor", "Fornecedores"],
    ["/comercial/propriedades", "Propriedades e TV"],
    ["/usuarios", "Usuários"],
  ].filter(([href]) =>
    modulos.some((m) =>
      m.grupos.some((g) => g.telas.some((t) => !t.breve && t.href === href)),
    ),
  );
  return (
    <details ref={painel} className={s.areas}>
      <summary onClick={fecharMenu} aria-label="Áreas do portal">
        <LayoutGrid size={17} />
        Áreas
        <ChevronDown size={14} />
      </summary>
      <nav
        className={s.painel}
        aria-label="Todas as áreas"
        onClick={(e) => {
          if ((e.target as Element).closest("a")) painel.current!.open = false;
        }}
      >
        {atalhos.length > 0 && (
          <div className={s.atalhos}>
            {atalhos.map(([href, label]) => (
              <Link key={href} href={href}>
                {label}
              </Link>
            ))}
          </div>
        )}
        <div className={s.grade}>
          {secoes.map(([titulo, ids]) => {
            const links = ids.flatMap((id) =>
              modulos.filter((m) => m.id === id),
            );
            return (
              links.length > 0 && (
                <div key={titulo}>
                  <strong>{titulo}</strong>
                  {links.map((m) => {
                    const I = ICONES[m.icone];
                    return (
                      <Link
                        key={m.id}
                        prefetch={false}
                        href={m.inicio}
                        aria-current={
                          atual?.id === m.id ? "location" : undefined
                        }
                      >
                        <I size={17} />
                        {m.nome}
                      </Link>
                    );
                  })}
                </div>
              )
            );
          })}
        </div>
      </nav>
    </details>
  );
}
