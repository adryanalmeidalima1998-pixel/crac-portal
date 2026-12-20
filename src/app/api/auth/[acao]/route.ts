import { entrar, sair, trocarSenha, sessaoDoPortal as usuarioAtual } from "@/server/auth";

function redirecionar(destino: string) {
  return new Response(null, { status: 303, headers: { Location: destino, "Cache-Control": "no-store" } });
}

function campo(form: FormData, nome: string) {
  const valor = form.get(nome);
  return typeof valor === "string" ? valor : "";
}

export async function POST(request: Request, { params }: { params: Promise<{ acao: string }> }) {
  const { acao } = await params;
  if (acao !== "entrar" && acao !== "senha" && acao !== "sair") return new Response(null, { status: 404 });

  // A verificação da origem vale também para o login, antes de criar uma sessão.
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocolo = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? url.protocol.slice(0, -1);
  if (request.headers.get("origin") !== `${protocolo}://${host}`) {
    return new Response("Envie o formulário pelo portal.", { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const pagina = acao === "senha" ? "/trocar-senha" : "/login";
  try {
    if (acao === "sair") {
      await sair();
      return redirecionar("/login");
    }
    const form = await request.formData().catch(() => null);
    if (!form) return redirecionar(`${pagina}?erro=formulario`);

    if (acao === "entrar") {
      const email = campo(form, "email").trim();
      const senha = campo(form, "senha");
      if (!email || !senha) return redirecionar("/login?erro=campos");
      if (!(await entrar(email, senha))) return redirecionar("/login?erro=credenciais");
      return redirecionar("/");
    }

    const u = await usuarioAtual();
    if (!u) return redirecionar("/login");
    const atual = campo(form, "atual");
    const nova = campo(form, "nova");
    if (nova.length < 8) return redirecionar("/trocar-senha?erro=curta");
    if (nova !== campo(form, "confirmacao")) return redirecionar("/trocar-senha?erro=confirmacao");
    if (!(await trocarSenha(u, atual, nova))) return redirecionar("/trocar-senha?erro=senha_atual");
    return redirecionar("/");
  } catch (erro) {
    console.error("[autenticacao]", acao, erro instanceof Error ? erro.name : "Erro");
    if (acao === "sair") return new Response("Não foi possível sair. Tente novamente.", { status: 503, headers: { "Cache-Control": "no-store" } });
    return redirecionar(`${pagina}?erro=indisponivel`);
  }
}
