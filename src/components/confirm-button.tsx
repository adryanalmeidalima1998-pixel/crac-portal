"use client";
/** Botão de envio que pede confirmação antes (ações que apagam dados). */
export function ConfirmButton({ mensagem, children, className = "btn btn-danger btn-sm" }: { mensagem: string; children: React.ReactNode; className?: string }) {
  return (
    <button className={className} onClick={(e) => { if (!window.confirm(mensagem)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
