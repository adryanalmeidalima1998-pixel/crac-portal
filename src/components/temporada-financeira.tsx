import Link from "next/link";

export function SeletorTemporada({ base, temporada }: {
  base: string;
  temporada: { ano: number; atual: number; anos: number[] };
}) {
  return (
    <nav aria-label="Temporada financeira" className="toolbar no-print" style={{ marginBottom: 14 }}>
      {temporada.anos.map((ano) => (
        <Link key={ano} href={`${base}?temporada=${ano}`} className="chip" aria-current={ano === temporada.ano ? "page" : undefined}>
          Temporada {ano}{ano < temporada.atual ? " · Histórico" : ""}
        </Link>
      ))}
    </nav>
  );
}
