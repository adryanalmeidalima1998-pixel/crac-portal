import type { Usuario } from "@/server/auth";
import { viagemDoJogo } from "@/server/futebol/operacao";
import { operarJogo } from "@/server/actions/operacao-jogo";
import { RotinaForm } from "./rotina-form";
export async function ViagemPartida({ u, id }: { u: Usuario; id: string }) {
  const dados = await viagemDoJogo(u, id);
  if (!dados) return null;
  const { viagem: v, atletas, parceiros } = dados;
  function fornecedor(k: string, label: string) {
    return (
      <label>
        {label}
        <select name={k} defaultValue={v?.[k] ?? ""}>
          <option value="">A definir</option>
          {parceiros.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function campo(k: string, label: string, type = "text") {
    return (
      <label>
        {label}
        <input
          type={type}
          name={k}
          maxLength={2000}
          defaultValue={v?.[k] ?? ""}
        />
      </label>
    );
  }
  return (
    <details className="card" style={{ padding: 14, marginBlock: 12 }}>
      <summary>
        <strong>Delegação, transporte, hotel e Federação</strong>
      </summary>
      <RotinaForm
        action={operarJogo.bind(null, id, "viagem")}
        botao="Salvar ficha da partida"
      >
        <input name="versao" type="hidden" value={v?.versao ?? 0} />
        {fornecedor("fornecedor", "Empresa de transporte")}
        {campo("motorista", "Motorista")}
        {campo("embarque", "Ponto de embarque")}
        {campo("saida", "Saída", "datetime-local")}
        {campo("retorno", "Retorno", "datetime-local")}
        {campo("itinerario", "Itinerário e paradas")}
        {fornecedor("hotel", "Hotel")}
        {campo("entrada", "Check-in", "date")}
        {campo("checkout", "Check-out", "date")}
        <label>
          Distribuição dos quartos
          <textarea
            name="quartos"
            maxLength={2000}
            defaultValue={v?.quartos ?? ""}
          />
        </label>
        <fieldset>
          <legend>Atletas da delegação</legend>
          {atletas.map((a) => (
            <label key={a.id}>
              <input
                type="checkbox"
                name="passageiros"
                value={a.id}
                defaultChecked={v?.passageiros?.includes(a.id)}
              />
              {a.nome}
            </label>
          ))}
        </fieldset>
        <label>
          Comissão e demais passageiros
          <textarea
            name="comissao"
            maxLength={2000}
            defaultValue={v?.comissao ?? ""}
          />
        </label>
        {campo("delegado", "Delegado da partida")}
        {campo("protocolo", "Documento ou protocolo da Federação")}
      </RotinaForm>
    </details>
  );
}
