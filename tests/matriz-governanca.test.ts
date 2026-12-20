import { it, expect } from "vitest";
import { writeFileSync } from "node:fs";
import { matrizAcesso, matrizAcoes, type Perfil } from "@/lib/permissoes";
import { PERFIS } from "@/server/auth";
import { modelos } from "@/server/governanca/modelos";
import { inclui, sensivel, campos, opcoes } from "@/server/governanca/motor";
it("matriz por perfil, transição e processo", () => {
  const cab = [
    "Perfil",
    "Recurso",
    "Escopo",
    "Ação",
    "Restrição",
    "Homologação",
  ];
  const linhas = [cab];
  for (const perfil of Object.keys(PERFIS) as Perfil[]) {
    if(["vice","tesouraria","auxiliar","supervisor","pagamentos"].includes(perfil))linhas.push([perfil,"Rotina",PERFIS[perfil],"Protocolos conforme a função","Sem acesso geral aos módulos","Pendente"]);
    if(perfil==="fisioterapia")linhas.push([perfil,"Fisioterapia","Equipes vinculadas","Registrar e consultar atendimentos próprios","Sem prontuário ou relatório de terceiros","Pendente"]);
    if(["admin","presidencia","financeiro"].includes(perfil))linhas.push([perfil,"Goiano 2027","CRAC",perfil==="financeiro"?"Revisar folha e totais":"Revisar referência e projeções","Sem reserva ou baixa","Pendente"]);
    for (const [area, nivel] of Object.entries(matrizAcesso()[perfil]))
      linhas.push([
        perfil,
        area,
        "Área",
        nivel!,
        "Validar registro e entidade",
        "Pendente",
      ]);
    for (const [recurso, acoes] of Object.entries(matrizAcoes()))
      for (const acao of acoes[perfil] || [])
        linhas.push([
          perfil,
          recurso,
          "Recurso",
          acao,
          "Sujeito às verificações do módulo",
          "Pendente",
        ]);
    for (const m of Object.values(modelos)) {
      const leitura = inclui(m.leitura, perfil);
      if (leitura)
        linhas.push([
          perfil,
          m.nome,
          "Entidade",
          "Ler protocolos",
          "Entidades vinculadas ou escopo de administrador",
          "Pendente",
        ]);
      for (const p of m.passos.filter((x) => inclui(x.perfis, perfil))) {
        if (!leitura && p.de)
          expect(m.passos.some((x) => !x.de && inclui(x.perfis, perfil))).toBe(
            true,
          );
        linhas.push([
          perfil,
          m.nome,
          p.de || "Novo",
          p.nome,
          [
            leitura ? "Entidade" : "Próprio",
            p.indep ? "Independente" : "",
            sensivel(m, p) ? "Senha e TOTP" : "",
          ]
            .filter(Boolean)
            .join(" · "),
          "Pendente",
        ]);
      }
    }
  }
  expect(Object.keys(PERFIS)).toHaveLength(20);
  for (const [k, m] of Object.entries(modelos)) {
    expect(new Set(m.passos.map((p) => p.nome)).size, k).toBe(m.passos.length);
    for (const p of m.passos) {
      for (const x of p.perfis.split(","))
        expect(Object.hasOwn(PERFIS, x), x).toBe(true);
      const fs = campos(p.campos);
      expect(new Set(fs.map((x) => x.n)).size, p.nome).toBe(fs.length);
      for (const f of fs)
        expect(
          Object.hasOwn(opcoes, f.t) ||
            f.t.startsWith("=") ||
            [
              "text",
              "date",
              "number",
              "file",
              "datetime-local",
              "area",
              "url",
              "csv",
            ].includes(f.t),
          f.t,
        ).toBe(true);
    }
  }
  for (const perfil of [
    "cozinha",
    "executivo",
    "comercial",
    "comissao",
    "saude",
    "fisiologia",
  ]) {
    expect(inclui(modelos.composicao.leitura, perfil)).toBe(false);
    expect(
      modelos.composicao.passos.some((x) => inclui(x.perfis, perfil)),
    ).toBe(false);
  }
  if (process.env.GERAR_MATRIZ === "1")
    writeFileSync(
      "docs/homologacao/perfis.csv",
      "\ufeff" +
        linhas
          .map((row) =>
            row.map((x) => '"' + x.replaceAll('"', '""') + '"').join(";"),
          )
          .join("\r\n"),
    );
});
