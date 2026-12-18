import { cent, exigir, hoje } from "./base";
import { passo as p, opcoes, type Modelo } from "./motor";
const adm = "administrativo",
  pre = "presidencia",
  fin = "financeiro";
opcoes.bem =
  "SELECT id,codigo||' · '||descricao nome FROM pat_bens WHERE entidade_id=$1 AND situacao<>'baixado'";
opcoes.imovel = "SELECT id,nome FROM pat_imoveis WHERE entidade_id=$1";
opcoes.pedido =
  "SELECT id,numero nome FROM cmp_pedidos WHERE entidade_id=$1 AND status IN ('aprovado','enviado')";
export const guarda: Modelo = {
  grupo: 14,
  nome: "Guarda e inventário",
  leitura: "administrativo,presidencia,admin",
  rota: "/patrimonio/bens",
  texto:
    "Registre somente bens permanentes já identificados. Informe a situação e os acessórios nas vistorias. Equipamentos institucionais exigem sessão individual, devolução e política de privacidade.",
  passos: [
    p(
      "",
      "entregue",
      "Registrar cessão",
      adm,
      "bem:Bem permanente:bem|vinculo:Custodiante:vinculo|objeto:Estado e acessórios|titular:Propriedade:=clube,terceiro|pedido:Pedido de aquisição:pedido:?|origem:Nota, cessão ou doação|validade:Devolução ou revisão:date|politica:Política de uso profissional|termo:Termo aprovado e assinado:file|foto:Foto da entrega:file",
    ),
    p(
      "entregue,inventariado",
      "inventariado",
      "Inventariar ou transferir local",
      adm,
      "local:Local verificado:imovel|parecer:Conservação e justificativa|vistoria:Foto:file",
    ),
    p(
      "entregue,inventariado",
      "perdido",
      "Registrar perda e revogar sessões",
      adm,
      "parecer:Ocorrência e procedimento",
    ),
    p(
      "entregue,inventariado,perdido",
      "devolvido",
      "Confirmar devolução",
      adm,
      "parecer:Estado de saída|retorno:Termo de devolução:file",
    ),
  ],
  async validar({ c, d, e, u, acao: a, id }) {
    const b = (
      await c.query(
        "SELECT * FROM pat_bens WHERE id=$1 AND entidade_id=$2 AND situacao<>'baixado' FOR UPDATE",
        [d.bem, e],
      )
    ).rows[0];
    const v = (
      await c.query(
        "SELECT a.usuario,v.inicio<=current_date AND (v.fim IS NULL OR v.fim>current_date) vigente FROM rh_vinculos v JOIN rh_admissoes a ON a.vinculo=v.id AND a.formalizada IS NOT NULL WHERE v.id=$1",
        [d.vinculo],
      )
    ).rows[0];
    exigir(
      b &&
        v &&
        (a !== "entregue" ||
          (v.vigente &&
            d.validade >= hoje() &&
            b.situacao !== "em_manutencao")),
      "Confira vínculo vigente e bem disponível.",
    );
    if (a === "perdido")
      await c.query("DELETE FROM sessoes WHERE usuario_id=$1", [v.usuario]);
    if (a === "inventariado" && b.imovel_id !== d.local) {
      await c.query(
        "INSERT INTO pat_bem_movimentos(bem_id,de_imovel_id,para_imovel_id,motivo,chave,usuario_id) VALUES($1,$2,$3,$4,gen_random_uuid(),$5)",
        [b.id, b.imovel_id, d.local, d.parecer, u.id],
      );
      await c.query("UPDATE pat_bens SET imovel_id=$2 WHERE id=$1", [
        b.id,
        d.local,
      ]);
    }
    if (["entregue", "devolvido"].includes(a))
      await c.query(
        "UPDATE pat_bens SET responsavel_id=$2,situacao=$3,atualizado_em=now() WHERE id=$1",
        [
          b.id,
          a === "entregue" ? v.usuario : null,
          a === "entregue" ? "em_uso" : "guardado",
        ],
      );
    d.etiqueta = id;
  },
};
export function depreciar(
  custo: number,
  residual: number,
  vida: number,
  meses: number,
) {
  exigir(
    custo >= residual &&
      residual >= 0 &&
      vida > 0 &&
      Number.isInteger(vida) &&
      meses >= 0 &&
      Number.isInteger(meses),
    "Política de depreciação inválida.",
  );
  const acumulada = Math.round(
    ((custo - residual) * Math.min(vida, meses)) / vida,
  );
  return { acumulada, liquido: custo - acumulada };
}
export const depreciacao: Modelo = {
  grupo: 14,
  nome: "Imobilizado por exercício",
  leitura: "presidencia,financeiro",
  rota: "/patrimonio",
  texto:
    "Estimativa separada do valor contábil. Método linear apenas com aprovação por classe. Bens sem documento aguardam conciliação.",
  passos: [
    p(
      "",
      "conferência",
      "Apresentar política contábil",
      fin,
      "bem:Bem:bem|centro:Centro:centro|exercicio:Exercício:number|inicio:Disponível para uso:date|vida:Vida útil em meses:number|residual:Residual:number|meses:Meses depreciáveis reconhecidos:number|metodo:Método aprovado:=linear|objeto:Classe e fundamento|ato:Política e custo comprovado:file|mercado:Avaliação gerencial:number:?|fonte:Origem e data da avaliação:text:?",
    ),
    p(
      "conferência",
      "fechado",
      "Aprovar demonstrativo",
      pre,
      "parecer:Decisão",
      true,
    ),
  ],
  async validar({ c, d, acao }) {
    const b = (
      await c.query("SELECT * FROM pat_bens WHERE id=$1 FOR SHARE", [d.bem])
    ).rows[0];
    exigir(
      b.valor_aquisicao !== null &&
        d.inicio <= hoje() &&
        d.inicio.slice(0, 4) <= d.exercicio &&
        (!d.mercado || d.fonte),
      "Falta custo comprovado ou fonte e data.",
    );
    if (acao === "fechado") {
      const r = depreciar(
        cent(b.valor_aquisicao),
        cent(d.residual),
        +d.vida,
        +d.meses,
      );
      d.custo = b.valor_aquisicao;
      d.acumulada = (r.acumulada / 100).toFixed(2);
      d.liquido = (r.liquido / 100).toFixed(2);
      d.local = b.imovel_id || "pendente";
      d.categoria = b.categoria;
    }
  },
};
