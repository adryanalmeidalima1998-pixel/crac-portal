import { gravacaoLiberada } from "@/server/finance/titulos";

/** Avisa quando a gravação de títulos está desligada (produção sem integração definida). */
export function AvisoGravacao() {
  if (gravacaoLiberada()) return null;
  return (
    <p className="alert alert-info aviso-producao" role="status">
      Consulta liberada. A inclusão, a baixa e o cancelamento de títulos ficam desligados em produção até o clube definir como o portal
      convive com o sistema financeiro oficial (pendência em Configurações).
    </p>
  );
}
