"use client";
export function Imprimir({ texto = "Salvar em PDF / imprimir" }: { texto?: string }) {
  return <button className="btn" onClick={() => window.print()}>{texto}</button>;
}
