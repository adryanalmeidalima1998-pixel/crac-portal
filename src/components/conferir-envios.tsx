"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { conferirEnviosAction } from "@/server/actions/fisiologia";
import { DOMINIOS_CRAC } from "@/lib/fisiologia/formulario-crac";

export function AtualizarDia() {
  const router = useRouter();
  useEffect(() => {
    const atualizar = () => {
      if (document.visibilityState !== "visible" || document.querySelector("[data-ficha-manual][open], form[data-acao] button:disabled, [data-conferencia]")) return;
      if (document.activeElement?.matches("input,select,textarea")) return;
      router.refresh();
    };
    const timer = window.setInterval(atualizar, 45000);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [router]);
  return null;
}

type Resultado = Awaited<ReturnType<typeof conferirEnviosAction>>;
export function ConferirEnvios({ id, dia, momento, hora, valores }: {
  id: number; dia: string; momento: "pre" | "pos"; hora: string;
  valores: (number | null)[];
}) {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [pendente, iniciar] = useTransition();
  const envios = resultado?.envios;
  const atual = envios?.[0];
  const coincide = atual && atual.hora === hora &&
    (atual.notas ?? [atual.pse, atual.minutos]).every((v, i) => valores[i] === v);
  function abrir() {
    if (resultado) { setResultado(null); return; }
    iniciar(async () => {
      try { setResultado(await conferirEnviosAction(id, dia, momento)); }
      catch { setResultado({ erro: "Falha ao consultar a origem. Tente novamente." }); }
    });
  }
  return <div className="small" data-conferencia={resultado || pendente ? "aberta" : undefined}>
    <button type="button" className="btn btn-sm btn-ghost" disabled={pendente} aria-expanded={!!resultado} onClick={abrir}>
      {pendente ? "Conferindo…" : resultado ? "Fechar conferência" : "Conferir envios"}
    </button>
    {resultado && <div role="status" style={{marginTop:8,display:"grid",gap:8,fontVariantNumeric:"tabular-nums"}}>
      {resultado.erro && <p>{resultado.erro}</p>}
      {envios && !envios.length && <p>Não encontrei esse envio na planilha atual. Confira a data e o nome no formulário.</p>}
      {atual && <p>{coincide ? "O cartão corresponde ao último envio publicado." : "A planilha e o cartão divergem. Atualize as respostas e confira o horário."}</p>}
      {envios && envios.length > 1 && <p>Vale a última resposta do mesmo dia e momento. Se foi um teste, peça ao atleta que envie as respostas reais novamente.</p>}
      {envios?.map((r, i) => <div key={i} style={{borderTop:"1px solid #dae4ed",paddingTop:6}}>
        <strong>{r.hora} · {i === 0 ? "Último envio" : "Anterior"}</strong>
        {r.notas ? <>
          <div>{r.nota == null ? "Pré incompleto" : "Prontidão de " + Math.round(r.nota * 100) + "%"}</div>
          {r.notas.map((v,j) => <div key={j}>{DOMINIOS_CRAC[j][1]} · {v == null ? "—" : v+"/5"}</div>)}
        </> : <div>PSE {r.pse ?? "—"} · {r.minutos ?? "—"} min</div>}
      </div>)}
    </div>}
  </div>;
}
