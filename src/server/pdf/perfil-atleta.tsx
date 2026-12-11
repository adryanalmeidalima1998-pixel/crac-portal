import { Text, View } from "@react-pdf/renderer";
import { Documento, Pagina, Titulo, Secao, Kpis, BarrasH, s } from "./kit";
import type { ficha } from "../perfil-atleta";
import { data } from "@/lib/format";
export function PerfilAtletaPdf({
  r,
  gerado,
}: {
  r: NonNullable<Awaited<ReturnType<typeof ficha>>>;
  gerado: string;
}) {
  const destaque = r.secoes
    .flatMap((sec) => sec.campos)
    .filter(([k]) =>
      [
        "Minutos registrados",
        "Jogos disputados",
        "Remuneração por minuto",
        "Sessões com GPS",
      ].includes(k),
    );
  return (
    <Documento titulo={r.a.nome + " · Perfil do atleta"}>
      <Pagina relatorio="Perfil do atleta" periodo={r.mes} gerado={gerado}>
        <Titulo
          kicker={[
            r.a.equipe,
            r.a.posicao,
            r.a.numero != null ? "Camisa " + r.a.numero : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          {r.a.nome}
        </Titulo>
        {destaque.length > 0 && (
          <Kpis
            itens={destaque.map(([rotulo, valor]) => ({ rotulo, valor }))}
          />
        )}
        {r.graficos.flatMap((g) =>
          Array.from({ length: Math.ceil(g.pontos.length / 8) }, (_, i) => (
            <Secao key={g.titulo + i} titulo={g.titulo} nota={g.unidade}>
              <BarrasH
                itens={g.pontos.slice(i * 8, i * 8 + 8)}
                max={Math.max(1, ...g.pontos.map((p) => p.valor))}
                formato={(v) => v.toLocaleString("pt-BR")}
                larguraRotulo={38}
              />
            </Secao>
          )),
        )}
        {r.secoes.map((sec) => (
          <View key={sec.titulo} style={{ marginBottom: 12 }}>
            <Text style={s.h2} minPresenceAhead={24}>
              {sec.titulo}
            </Text>
            {sec.campos.length ? (
              sec.campos.map(([k, v], i) => (
                <View
                  key={i}
                  wrap={false}
                  style={{
                    flexDirection: "row",
                    paddingVertical: 4,
                    borderBottomWidth: 0.4,
                    borderColor: "#dae3e8",
                  }}
                >
                  <Text style={{ width: "53%", fontSize: 9 }}>{k}</Text>
                  <Text style={{ width: "47%", fontSize: 9 }}>{v}</Text>
                </View>
              ))
            ) : (
              <Text style={{ fontSize: 9 }}>Sem registros no período.</Text>
            )}
          </View>
        ))}
        {r.jogos.length > 0 && (
          <View>
            <Text style={s.h2}>Partida a partida</Text>
            {r.jogos.map((j) => (
              <Text key={j.id} style={{ fontSize: 9, marginVertical: 3 }}>
                {data(j.dia)} · {j.adversario} · {j.situacao ?? "A conferir"}
                {j.minutos !== null
                  ? ` · ${j.minutos} min · ${j.gols} gol(s) · ${j.assistencias} assistência(s)`
                  : ""}
              </Text>
            ))}
          </View>
        )}
      </Pagina>
    </Documento>
  );
}
