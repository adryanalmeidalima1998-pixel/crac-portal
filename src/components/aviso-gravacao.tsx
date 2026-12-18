import { gravacaoLiberada } from "@/server/finance/titulos";

/** Avisa quando a gravação de títulos está desligada (produção sem integração definida). */
export function AvisoGravacao() {
  if (gravacaoLiberada()) return null;
  return (
    <p className="alert alert-info aviso-producao" role="status">
      <strong>Somente consulta.</strong> Inclusão, baixa e cancelamento aguardam a definição do canal financeiro oficial.
    </p>
  );
}
