"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, ChevronDown, Home, Menu, Search, X, Users, CalendarRange } from "lucide-react";
import { ICONES } from "./icones";
import { LinkInstalarApp } from "./instalar-app";
import { moduloDaRota, type Modulo } from "@/lib/modulos";

type Usuario = { nome: string; perfil: string };
type Resultado = { tipo: string; titulo: string; detalhe?: string; href: string };

/** Casca do portal: cabeçalho (seletor de módulo, busca, pendências) e menu do módulo aberto. */
export function Casca({ modulos, usuario, pendencias, children, elencoDireto=false }: {
  modulos: Modulo[]; usuario: Usuario; pendencias: number; children: React.ReactNode; elencoDireto?: boolean;
}) {
  const path = usePathname();
  const atual = path === "/" ? null : moduloDaRota(modulos, path);
  const [menuAberto, setMenuAberto] = useState(false);
  const [seletor, setSeletor] = useState(false);
  const [busca, setBusca] = useState(false);
  useEffect(() => { setMenuAberto(false); setSeletor(false); }, [path]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setBusca(true); }
      if (e.key === "Escape") { setBusca(false); setSeletor(false); setMenuAberto(false); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  return (
    <div className="erp">
      <header className="topbar no-print">
        <button className="topbar-icon only-mobile" onClick={() => { setSeletor(false); setMenuAberto((v) => !v); }} aria-label={menuAberto ? "Fechar menu" : "Abrir menu"} aria-controls="menu-modulo" aria-expanded={menuAberto}>
          {menuAberto ? <X /> : <Menu />}
        </button>
        <Link href="/" className="topbar-brand" aria-label="Início">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/crac-escudo-256.png" alt="" />
          <span>CRAC <small>Portal de gestão</small></span>
        </Link>
        <div className="modsel">
          <button className="modsel-btn" onClick={() => { setMenuAberto(false); setSeletor((v) => !v); }} aria-haspopup="menu" aria-expanded={seletor}>
            <span>{atual ? atual.nome : "Início"}</span> <ChevronDown aria-hidden />
          </button>
          {seletor && (
            <div className="modsel-menu" role="menu">
              <Link href="/" role="menuitem" className={!atual ? "ativo" : undefined}><Home aria-hidden /> Início</Link>
              {elencoDireto&&<Link href="/futebol/profissional" role="menuitem"><Users aria-hidden/> Elenco profissional</Link>}
              {modulos.map((m) => {
                const Ico = ICONES[m.icone];
                return (
                  <Link key={m.id} href={m.inicio} role="menuitem" className={atual?.id === m.id ? "ativo" : undefined}>
                    <Ico aria-hidden /> {m.nome} {m.implantacao && <small>em implantação</small>}
                  </Link>
                );
              })}
              <LinkInstalarApp aoAbrir={() => setSeletor(false)} />
            </div>
          )}
        </div>
        <button className="busca-btn" onClick={() => { setMenuAberto(false); setSeletor(false); setBusca(true); }} aria-label="Buscar tela, título, parceiro ou atleta">
          <Search aria-hidden /> <span>Buscar tela, título, parceiro ou atleta</span> <kbd>Ctrl K</kbd>
        </button>
        <Link href="/#pendencias" className="topbar-icon sino" aria-label={`${pendencias} pendências`}>
          <Bell aria-hidden />
          {pendencias > 0 && <span className="sino-n">{pendencias > 99 ? "99+" : pendencias}</span>}
        </Link>
        <div className="topbar-user">
          <strong>{usuario.nome}</strong>
          <span>{usuario.perfil}</span>
        </div>
        <Link href="/trocar-senha" className="btn btn-ghost btn-sm hide-mobile">Senha</Link>
        <form action="/api/auth/sair" method="post"><button className="btn btn-ghost btn-sm">Sair</button></form>
      </header>
      <div className="erp-body">
        {menuAberto && <button type="button" className="menu-fundo-mobile no-print" tabIndex={-1} aria-label="Fechar menu lateral" onClick={() => setMenuAberto(false)} />}
        <aside id="menu-modulo" className={`sidebar ${menuAberto ? "aberto" : ""}`} aria-label="Menu do módulo" onClick={(e) => { if (e.target instanceof Element && e.target.closest("a[href]")) setMenuAberto(false); }}>
          <MenuModulo atual={atual} modulos={modulos} path={path} elencoDireto={elencoDireto} />
        </aside>
        <main className="main">{children}</main>
      </div>
      {busca && <Busca modulos={modulos} fechar={() => setBusca(false)} />}
    </div>
  );
}

function MenuModulo({ atual, modulos, path, elencoDireto }: { atual: Modulo | null; modulos: Modulo[]; path: string; elencoDireto:boolean }) {
  if (!atual)
    return (
      <nav className="nav">
        <div className="nav-label">Módulos</div>
        <Link href="/futebol/programacao" style={{background:"var(--accent-soft)",color:"var(--accent-strong)"}}><CalendarRange aria-hidden/> Programação semanal</Link>
        {elencoDireto&&<Link href="/futebol/profissional" style={{background:"var(--accent-soft)",color:"var(--accent-strong)"}}><Users aria-hidden/> Elenco profissional</Link>}
        {modulos.filter(m=>m.id!=="programacao").map((m) => {
          const Ico = ICONES[m.icone];
          return <Link key={m.id} href={m.inicio}><Ico aria-hidden /> {m.nome}</Link>;
        })}
      </nav>
    );
  const Ico = ICONES[atual.icone];
  return (
    <nav className="nav">
      <div className="nav-modulo"><Ico aria-hidden /> {atual.nome}</div>
      {!["futebol","programacao"].includes(atual.id)&&<Link href="/futebol/programacao"><CalendarRange aria-hidden/> Programação semanal</Link>}
      {atual.grupos.map((g) => (
        <div key={g.label}>
          {atual.grupos.length > 1 && <div className="nav-label">{g.label}</div>}
          {g.telas.map((t) => {
            const I = ICONES[t.icone];
            const alvo = t.href.split("?")[0];
            const ativo = t.exato ? path === alvo : path === alvo || path.startsWith(alvo + "/");
            if (t.breve)
              return <a key={t.href} className="soon" aria-disabled="true"><I aria-hidden /> {t.label} <small>em breve</small></a>;
            return <Link key={t.href} href={t.href} aria-current={ativo ? "page" : undefined}><I aria-hidden /> {t.label}</Link>;
          })}
        </div>
      ))}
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
    () => modulos.flatMap((m) => m.grupos.flatMap((g) => g.telas.filter((t) => !t.breve).map((t) => ({ tipo: "Tela", titulo: t.label, detalhe: m.nome, href: t.href })))),
    [modulos],
  );
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const locais = q.trim() ? telas.filter((t) => norm(`${t.titulo} ${t.detalhe}`).includes(norm(q.trim()))).slice(0, 8) : telas.slice(0, 8);
  useEffect(() => {
    const termo = q.trim();
    if (termo.length < 2) { setRemotos([]); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/busca?q=${encodeURIComponent(termo)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { resultados: [] }))
        .then((d) => setRemotos(d.resultados ?? []))
        .catch(() => {});
    }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);
  const todos = [...locais, ...remotos];
  const ir = (r: Resultado) => { fechar(); router.push(r.href); };
  return (
    <div className="busca-fundo" onClick={fechar} role="presentation">
      <div className="busca-caixa" role="dialog" aria-modal="true" aria-label="Busca" onClick={(e) => e.stopPropagation()}>
        <div className="busca-input">
          <Search aria-hidden />
          <input
            ref={ref} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} placeholder="Digite o nome da tela, nº do título, parceiro ou atleta"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, todos.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === "Enter" && todos[sel]) ir(todos[sel]);
            }}
          />
          <button className="topbar-icon" onClick={fechar} aria-label="Fechar busca"><X /></button>
        </div>
        <ul className="busca-lista">
          {todos.length === 0 && <li className="muted small" style={{ padding: 12 }}>Nada encontrado.</li>}
          {todos.map((r, i) => (
            <li key={`${r.tipo}-${r.href}-${i}`}>
              <button className={i === sel ? "sel" : undefined} onMouseEnter={() => setSel(i)} onClick={() => ir(r)}>
                <span className="busca-tipo">{r.tipo}</span> <strong>{r.titulo}</strong> {r.detalhe && <span className="muted small">{r.detalhe}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
