"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

export function AtualizarBoletim() {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  useEffect(() => {
    function ler() {
      if (!document.hidden && !document.querySelector("[data-edicao-boletim][open]")) iniciar(() => router.refresh());
    }
    const timer = window.setInterval(ler, 65000);
    document.addEventListener("visibilitychange", ler);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ler);
    };
  }, [router]);
  return <button className="btn btn-ghost btn-sm" type="button" disabled={ocupado}
    onClick={() => iniciar(() => router.refresh())}>{ocupado ? "Consultando…" : "Consultar boletim"}</button>;
}
