"use client";
/** Select que envia o formulário GET ao mudar (filtros sem botão). */
export function AutoSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}

export function PrintButton({ label = "Gerar PDF" }: { label?: string }) {
  return <button type="button" className="btn btn-ghost" onClick={() => window.print()}>{label}</button>;
}
