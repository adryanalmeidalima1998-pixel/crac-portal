"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  PanelLeft,
  Layers3,
  MessageSquareText,
  LogOut,
  KeyRound,
  BookOpen,
  Bell,
  ChevronDown,
  Home,
  Menu,
  Search,
  X,
  Users,
  CalendarRange,
} from "lucide-react";
import { Areas } from "./areas";
import { ICONES } from "./icones";
import { LinkInstalarApp } from "./instalar-app";
import { moduloDaRota, type Modulo } from "@/lib/modulos";

type Usuario = { nome: string; perfil: string };
type Resultado = {
  tipo: string;
  titulo: string;
  detalhe?: string;
  href: string;
};

/** Casca do portal: cabeçalho (seletor de módulo, busca, pendências) e menu do módulo aberto. */
export function Casca({
  modulos,
  usuario,
  pendencias,
  assistente,
  children,
  elencoDireto = false,
}: {
  modulos: Modulo[];
  usuario: Usuario;
  pendencias: number;
  assistente?: React.ReactNode;
  children: React.ReactNode;
  elencoDireto?: boolean;
}) {
  const restrito=modulos.length===1&&modulos[0].id==="fisioterapia";
  const path = usePathname();
  const atual = path === "/" ? null : moduloDaRota(modulos, path);
  const [menuAberto, setMenuAberto] = useState(false);

  const [busca, setBusca] = useState(false);
  useEffect(() => {
    setMenuAberto(false);
  }, [path]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBusca(true);
      }
      if (e.key === "Escape") {
        setBusca(false);
        setMenuAberto(false);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const [estreito, compactar] = useState(false);
  const perfil = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const fora = (e: Event) => {
      if (perfil.current && !perfil.current.contains(e.target as Node))
        perfil.current.open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && perfil.current?.open) {
        perfil.current.open = false;
        perfil.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("focusin", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("focusin", fora);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  const rotulo =
    path === "/processos" ? "Processos" : (atual?.nome ?? "Visão geral");
  return (
    <div className={"erp portal" + (estreito ? " recolhido" : "")}>
      <a href="#conteudo" className="pular">
        Ir para o conteúdo
      </a>
      <header className="topbar no-print">
        <button
          className="topbar-icon only-mobile"
          onClick={() => setMenuAberto((v) => !v)}
          aria-label={menuAberto ? "Fechar menu" : "Abrir menu"}
          aria-controls="menu-modulo"
          aria-expanded={menuAberto}
        >
          {menuAberto ? <X /> : <Menu />}
        </button>
        <Link href="/" className="topbar-brand" aria-label="Início">
          <img src="/brand/crac-escudo-256.png" alt="" />
          <span>
            CRAC<small>Portal de gestão</small>
          </span>
        </Link>
        <button
          type="button"
          className="topbar-icon encolher"
          aria-expanded={!estreito}
          aria-label={estreito ? "Expandir menu" : "Recolher menu"}
          onClick={() => compactar((v) => !v)}
        >
          <PanelLeft />
        </button>
        {!restrito && <Areas modulos={modulos} atual={atual} fecharMenu={()=>setMenuAberto(false)}/>}
        <span className="contexto">{rotulo}</span>
        {!restrito&&<><button
          className="busca-btn"
          onClick={() => {
            setMenuAberto(false);
            setBusca(true);
          }}
          aria-label="Buscar tela, título, parceiro ou atleta"
        >
          <Search aria-hidden />
          <span>Buscar no portal</span>
          <kbd>Ctrl K</kbd>
        </button>
        {assistente}
        <Link
          href="/#pendencias"
          className="topbar-icon sino"
          onClick={() => setMenuAberto(false)}
          aria-label={`${pendencias} itens nas notificações`}
          title="Itens nas notificações. Na página inicial, as pendências são agrupadas por assunto."
        >
          <Bell aria-hidden />
          {pendencias > 0 && (
            <span className="sino-n">
              {pendencias > 99 ? "99+" : pendencias}
            </span>
          )}
        </Link>
        </>}
        <details ref={perfil} className="identidade">
          <summary
            aria-label="Menu da conta"
            onClick={() => setMenuAberto(false)}
          >
            <b>
              {usuario.nome
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join("")
                .toUpperCase()}
            </b>
            <span>
              {usuario.nome}
              <small>{usuario.perfil}</small>
            </span>
            <ChevronDown size={14} />
          </summary>
          <div
            onClick={(e) => {
              if ((e.target as Element).closest("a") && perfil.current)
                perfil.current.open = false;
            }}
          >
            <strong>
              {usuario.nome}
              <small>{usuario.perfil}</small>
            </strong>
            <Link href="/primeiros-passos"><BookOpen/>Primeiros passos</Link>
            <Link href="/trocar-senha">
              <KeyRound />
              Alterar senha
            </Link>
            <LinkInstalarApp />
            <form action="/api/auth/sair" method="post">
              <button>
                <LogOut />
                Sair da conta
              </button>
            </form>
          </div>
        </details>
      </header>
      <div className="erp-body">
        {menuAberto && (
          <button
            type="button"
            className="menu-fundo-mobile no-print"
            tabIndex={-1}
            aria-label="Fechar menu lateral"
            onClick={() => setMenuAberto(false)}
          />
        )}
        <aside
          id="menu-modulo"
          className={`sidebar no-print ${menuAberto ? "aberto" : ""}`}
          aria-label="Menu do módulo"
          onClick={(e) => {
            if (e.target instanceof Element && e.target.closest("a[href]"))
              setMenuAberto(false);
          }}
        >
          <MenuModulo
            key={path}
            atual={atual}
            modulos={modulos}
            path={path}
            elencoDireto={elencoDireto}
          />
        </aside>
        <main className="main" id="conteudo" tabIndex={-1}>
          {children}
        </main>
      </div>
      {!restrito && busca && <Busca modulos={modulos} fechar={() => setBusca(false)} />}
    </div>
  );
}

function MenuModulo({
  atual,
  modulos,
  path,
  elencoDireto,
}: {
  atual: Modulo | null;
  modulos: Modulo[];
  path: string;
  elencoDireto: boolean;
}) {
  const [aberto, set] = useState(atual?.id ?? "");
  const [consulta, mudar] = useState("");
  useEffect(() => {
    const ler = () => mudar(window.location.search);
    ler();
    window.addEventListener("popstate", ler);
    return () => window.removeEventListener("popstate", ler);
  }, [path]);
  if(modulos.length===1&&modulos[0].id==="fisioterapia")return <nav className="nav"><Link href="/fisioterapia">Atendimentos</Link></nav>;
  const grupos = [
    ["Rotina", ["programacao", "aprovacoes", "operacao", "inteligencia"]],
    ["Futebol", ["futebol", "saude", "scouting"]],
    [
      "Gestão",
      [
        "financeiro",
        "compras",
        "estoque",
        "juridico",
        "comercial","marketing","crac-tv","store",
        "patrimonio",
        "rh",
        "configuracoes",
      ],
    ],
  ] as const;
  const ordenados = grupos.map(([titulo, ids]) => ({
    titulo,
    mods: ids
      .map((id) => modulos.find((m) => m.id === id))
      .filter((x): x is Modulo => !!x),
  }));
  const match = atual?.grupos
    .flatMap((g) => g.telas)
    .filter((t) => {
      const [p, q] = t.href.split("?");
      return (
        !t.breve &&
        (path === p || (!t.exato && path.startsWith(p + "/"))) &&
        (!q ||
          Array.from(new URLSearchParams(q)).every(
            ([k, v]) => new URLSearchParams(consulta).get(k) === v,
          ))
      );
    })
    .sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav className="nav" aria-label="Navegação principal">
      <Link href="/" aria-current={path === "/" ? "page" : undefined}>
        <Home />
        Início
      </Link>
      {["/financeiro","/goiano","/financeiro/parceiros?papel=fornecedor","/compras/requisicoes","/comercial/propriedades"].map((href,i)=>{
        const t=modulos.flatMap(m=>m.grupos.flatMap(g=>g.telas)).find(t=>t.href===href&&!t.breve);
        if(!t || (href==="/financeiro"&&atual?.id==="financeiro")) return null;
        const I=ICONES[t.icone];
        const ativo=href.includes("?") ? path===href.split("?")[0]&&new URLSearchParams(consulta).get("papel")==="fornecedor":path===href;
        return <Link key={href} href={href} aria-current={ativo?"page":undefined} onClick={()=>mudar(href.split("?")[1]??"")}><I/>{["Financeiro","Orçamento do Goiano","Fornecedores","Requisições","Propriedades e TV"][i]}</Link>;
      })}
      <Link
        href="/processos"
        aria-current={path === "/processos" ? "page" : undefined}
      >
        <Layers3 />
        Processos e autorizações
      </Link>
      {!modulos.some((m) => m.id === "programacao") && (
        <Link href="/futebol/programacao">
          <CalendarRange />
          Programação semanal
        </Link>
      )}
      {elencoDireto && (
        <Link href="/futebol/profissional">
          <Users />
          Elenco profissional
        </Link>
      )}
      {[
        ...(atual ? [{ titulo: "Área atual", mods: [atual] }] : []),
        ...(atual ? [] : ordenados),
      ].map(
        ({ titulo, mods }) =>
          mods.length > 0 && (
            <div key={titulo}>
              <div className="nav-label">{titulo}</div>
              {mods.map((m) => {
                const I = ICONES[m.icone];
                const ativo = m.id === atual?.id;
                const expandido = m.id === aberto,
                  sub = m.grupos
                    .flatMap((g) => g.telas)
                    .some((t) => t.href !== m.inicio);
                return (
                  <div key={m.id} className={"setor" + (ativo ? " foco" : "")}>
                    <div>
                      <Link
                        href={m.inicio}
                        aria-current={ativo ? "page" : undefined}
                        onClick={() => set(m.id)}
                      >
                        <I />
                        {m.nome}
                      </Link>
                      {sub && (
                        <button
                          type="button"
                          aria-label={`Páginas de ${m.nome}`}
                          aria-expanded={expandido}
                          onClick={() => set(expandido ? "" : m.id)}
                        >
                          <ChevronDown size={15} />
                        </button>
                      )}
                    </div>
                    {sub && expandido && (
                      <div className="secundario">
                        {m.grupos.map((g) => (
                          <details key={g.label} className="sub-grupo" open={m.grupos.length===1||g.telas.some(t=>t===match)}>
                            <summary>{g.label}</summary>
                            {g.telas.map((t) =>
                              t.breve ? (
                                <span key={t.href}>{t.label} · Em breve</span>
                              ) : (
                                <Link
                                  key={t.href}
                                  href={t.href}
                                  aria-current={
                                    match === t ? "page" : undefined
                                  }
                                  onClick={() =>
                                    mudar(t.href.split("?")[1] ?? "")
                                  }
                                >
                                  {t.label}
                                </Link>
                              ),
                            )}
                          </details>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ),
      )}
      <Link className="sugestoes" href="/processos?tipo=sugestao">
        <MessageSquareText />
        Sugestões internas
      </Link>
    </nav>
  );
}

/** Busca global: telas que o perfil acessa (na hora) e registros (no servidor, com o mesmo controle de acesso). */
function Busca({ modulos, fechar }: { modulos: Modulo[]; fechar: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [remotos, setRemotos] = useState<Resultado[]>([]);
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const telas = useMemo<Resultado[]>(
    () => [
      {
        tipo: "Tela",
        titulo: "Processos e autorizações",
        href: "/processos",
        detalhe: "Governança",
      },
      {
        tipo: "Tela",
        titulo: "Sugestões internas",
        href: "/processos?tipo=sugestao",
        detalhe: "Governança",
      },
      ...modulos.flatMap((m) =>
        m.grupos.flatMap((g) =>
          g.telas
            .filter((t) => !t.breve)
            .map((t) => ({
              tipo: "Tela",
              titulo: t.label,
              detalhe: m.nome,
              href: t.href,
            })),
        ),
      ),
    ],
    [modulos],
  );
  const norm = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const locais = q.trim()
    ? telas
        .filter((t) =>
          norm(`${t.titulo} ${t.detalhe}`).includes(norm(q.trim())),
        )
        .slice(0, 8)
    : telas.slice(0, 8);
  useEffect(() => {
    const termo = q.trim();
    if (termo.length < 2) {
      setRemotos([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/busca?q=${encodeURIComponent(termo)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { resultados: [] }))
        .then((d) => setRemotos(d.resultados ?? []))
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);
  const todos = [...locais, ...remotos];
  const ir = (r: Resultado) => {
    fechar();
    router.push(r.href);
  };
  return (
    <div className="busca-fundo" onClick={fechar} role="presentation">
      <div
        className="busca-caixa"
        role="dialog"
        aria-modal="true"
        aria-label="Busca"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="busca-input">
          <Search aria-hidden />
          <input
            ref={ref}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            placeholder="Digite o nome da tela, nº do título, parceiro ou atleta"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, todos.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              }
              if (e.key === "Enter" && todos[sel]) ir(todos[sel]);
            }}
          />
          <button
            className="topbar-icon"
            onClick={fechar}
            aria-label="Fechar busca"
          >
            <X />
          </button>
        </div>
        <ul className="busca-lista">
          {todos.length === 0 && (
            <li className="muted small" style={{ padding: 12 }}>
              Nada encontrado.
            </li>
          )}
          {todos.map((r, i) => (
            <li key={`${r.tipo}-${r.href}-${i}`}>
              <button
                className={i === sel ? "sel" : undefined}
                onMouseEnter={() => setSel(i)}
                onClick={() => ir(r)}
              >
                <span className="busca-tipo">{r.tipo}</span>{" "}
                <strong>{r.titulo}</strong>{" "}
                {r.detalhe && <span className="muted small">{r.detalhe}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
