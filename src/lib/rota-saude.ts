import { permite, podeArea, type Perfil } from "./permissoes";

/**
 * Entrada única para links antigos /saude.
 * Resolve a primeira tela realmente permitida ao perfil, sem abrir acesso
 * a prontuários ou a outras informações que o usuário não pode consultar.
 */
export function rotaInicialSaude(perfil: Perfil): string | null {
  if(perfil==="fisioterapia")return "/fisioterapia";
  if (podeArea(perfil, "dm")) return "/dm";
  if (podeArea(perfil, "fisiologia") && permite(perfil, "sau.saude", "disponibilidade")) {
    return "/saude/disponibilidade";
  }
  if (podeArea(perfil, "fisiologia") && permite(perfil, "sau.saude", "fisiologia")) {
    return "/fisiologia";
  }
  if (podeArea(perfil, "nutricao") && permite(perfil, "nut.nutricao", "ver")) {
    return "/nutricao";
  }
  return null;
}
