"use client";
import { useState } from "react";
import { preparar } from "@/server/actions/usuarios";
import { useRouter } from "next/navigation";
import { lote } from "@/lib/lote-acessos";
import type { Perfil } from "@/lib/permissoes";
export function LoteAcessos({ perfis }: { perfis: Record<Perfil, string> }) {
  const router = useRouter();
  const [pessoas, P] = useState<
    { nome: string; email: string; perfil: Perfil }[]
  >([]);
  const [msg, M] = useState(""),
    [busy, B] = useState(false);
  return (
    <details className="nova-pessoa">
      <summary>Preparar contas em lote</summary>
      <div className="card stack">
        <p>
          As contas ficam desativadas e sem entidade. Confira o endereço e o
          perfil antes de reativar. Vincule a entidade e as equipes antes de
          gerar uma senha individual.
        </p>
        <label>
          Arquivo de acessos (.json)
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              P([]);
              M("");
              if (!f) return;
              try {
                if (f.size > 20000) throw Error();
                P(lote.parse(JSON.parse(await f.text())));
              } catch {
                M(
                  "Arquivo inválido. Confira nomes, e-mails individuais e funções.",
                );
              }
              e.target.value = "";
            }}
          />
        </label>
        {pessoas.map((x) => (
          <div key={x.email}>
            {x.nome} · {perfis[x.perfil]} · {x.email}
          </div>
        ))}
        {pessoas.length > 0 && (
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              B(true);
              try {
                M(await preparar(pessoas));
                P([]);
                router.refresh();
              } catch {
                M("Não foi possível preparar o lote.");
              } finally {
                B(false);
              }
            }}
          >
            Preparar contas desativadas
          </button>
        )}
        <p role="status">{msg}</p>
      </div>
    </details>
  );
}
