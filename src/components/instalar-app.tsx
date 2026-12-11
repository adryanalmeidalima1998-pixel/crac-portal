"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, X } from "lucide-react";
import { createContext, useContext, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";

type ResultadoInstalacao = "accepted" | "dismissed";
type EventoInstalacao = Event & { prompt: () => Promise<{ outcome: ResultadoInstalacao }> };
type Plataforma = "ios" | "android" | "mac" | "windows";

function plataformaAtual(): Plataforma {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) return "ios";
  const origem = (navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData;
  if (/Android/i.test(userAgent) || origem?.platform === "Android") return "android";
  if (/Macintosh/i.test(userAgent)) return "mac";
  return "windows";
}

const Instalacao = createContext({
  instalado: false,
  temPrompt: false,
  instalar: async (): Promise<ResultadoInstalacao | null> => null,
});

export function PortalInstalavel({ children }: { children: ReactNode }) {
  const evento = useRef<EventoInstalacao | null>(null);
  const [temPrompt, setTemPrompt] = useState(false);
  const [instalado, setInstalado] = useState(false);

  useEffect(() => {
    const modoApp = window.matchMedia("(display-mode: standalone), (display-mode: window-controls-overlay)");
    const atualizarModo = () => setInstalado(modoApp.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    const guardarPrompt = (e: Event) => {
      e.preventDefault();
      evento.current = e as EventoInstalacao;
      setTemPrompt(true);
    };
    const confirmar = () => {
      evento.current = null;
      setTemPrompt(false);
      setInstalado(true);
    };

    atualizarModo();
    modoApp.addEventListener?.("change", atualizarModo);
    window.addEventListener("beforeinstallprompt", guardarPrompt);
    window.addEventListener("appinstalled", confirmar);
    if (window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((erro) => {
        console.warn("Não foi possível registrar o aplicativo do Portal CRAC.", erro);
      });
    }
    return () => {
      modoApp.removeEventListener?.("change", atualizarModo);
      window.removeEventListener("beforeinstallprompt", guardarPrompt);
      window.removeEventListener("appinstalled", confirmar);
    };
  }, []);

  async function instalar() {
    const pedido = evento.current;
    if (!pedido) return null;
    evento.current = null;
    setTemPrompt(false);
    try {
      const { outcome } = await pedido.prompt();
      if (outcome === "accepted") setInstalado(true);
      return outcome;
    } catch {
      return null;
    }
  }

  return <Instalacao.Provider value={{ instalado, temPrompt, instalar }}>{children}</Instalacao.Provider>;
}

export function LinkInstalarApp({ aoAbrir }: { aoAbrir?: () => void }) {
  const { instalado, temPrompt, instalar } = useContext(Instalacao);
  const router = useRouter();
  if (instalado) return null;

  function abrir(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    aoAbrir?.();
    if (temPrompt) {
      e.preventDefault();
      void instalar().then((resultado) => { if (resultado == null) router.push("/instalar"); });
    }
  }

  return (
    <Link href="/instalar" className="modsel-instalar" role="menuitem" onClick={abrir}>
      <Download aria-hidden /> Instalar aplicativo
    </Link>
  );
}

export function InstalarNoLogin() {
  const { instalado } = useContext(Instalacao);
  const dialogo = useRef<HTMLDialogElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const tituloId = useId();

  function abrir() {
    if (typeof dialogo.current?.showModal === "function") dialogo.current.showModal();
    else window.location.assign("/instalar");
  }

  function fechar() {
    dialogo.current?.close();
  }

  return (
    <>
      {!instalado && <button type="button" ref={botao} className="btn btn-ghost auth-instalar" aria-haspopup="dialog" onClick={abrir}>
        <Download aria-hidden /> Instalar aplicativo
      </button>}
      <dialog ref={dialogo} className="pwa-modal" aria-labelledby={tituloId} onClose={() => botao.current?.focus({ preventScroll: true })}>
        <div className="auth-card pwa-guia">
          <header className="pwa-titulo">
            <img src="/app-icons/crac-192.png" alt="" width={44} height={44} />
            <h2 id={tituloId}>Instalar o Portal CRAC</h2>
            <button type="button" className="btn btn-ghost pwa-fechar" aria-label="Fechar instruções" onClick={fechar}>
              <X aria-hidden />
            </button>
          </header>
          <GuiaInstalacaoApp aoFechar={fechar} />
        </div>
      </dialog>
    </>
  );
}

const GUIAS: Record<Plataforma, { dispositivo: string; passos: ReactNode[]; dica?: string }> = {
  ios: {
    dispositivo: "iPhone ou iPad",
    passos: [
      <>Abra esta página no <strong>Safari</strong> e toque em <strong>Compartilhar</strong>. O botão pode estar no menu da página.</>,
      <>Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.</>,
      <>Se aparecer <strong>Abrir como App da Web</strong>, deixe a opção ativada e toque em <strong>Adicionar</strong>.</>,
    ],
    dica: "Se a opção estiver oculta no Safari, procure em Editar Ações. Se você abriu pelo WhatsApp, copie o link e abra-o diretamente no Safari.",
  },
  android: {
    dispositivo: "Celular ou tablet Android",
    passos: [
      <>Abra esta página no <strong>Chrome</strong>.</>,
      <>Toque no menu de três pontos e procure <strong>Instalar e criar atalho</strong> ou <strong>Adicionar à tela inicial</strong>.</>,
      <>Escolha <strong>Instalar</strong> e confirme. O ícone do CRAC aparece junto aos seus aplicativos.</>,
    ],
    dica: "Se você abriu pelo WhatsApp ou por outro aplicativo, copie o link e abra-o no Chrome.",
  },
  mac: {
    dispositivo: "MacBook ou Mac",
    passos: [
      <>Abra esta página no <strong>Safari</strong> com macOS Sonoma 14 ou posterior.</>,
      <>Vá ao menu <strong>Arquivo</strong> e escolha <strong>Adicionar ao Dock</strong>. Confirme em <strong>Adicionar</strong>.</>,
    ],
    dica: "No Chrome ou no Edge, use o ícone de instalação na barra de endereços. No Chrome, a opção também fica no menu Transmitir, salvar e compartilhar.",
  },
  windows: {
    dispositivo: "Windows",
    passos: [
      <>Abra esta página no <strong>Chrome</strong> ou no <strong>Microsoft Edge</strong>.</>,
      <>Clique no <strong>ícone de instalação</strong> na barra de endereços e confirme.</>,
    ],
    dica: "No Chrome, também é possível abrir o menu Transmitir, salvar e compartilhar e escolher Instalar esta página como um app. No Edge, procure a opção em Aplicativos.",
  },
};

export function GuiaInstalacaoApp({ aoFechar }: { aoFechar?: () => void }) {
  const { instalado, temPrompt, instalar } = useContext(Instalacao);
  const [detectada, setDetectada] = useState<Plataforma | null>(null);
  const [escolhida, setEscolhida] = useState<Plataforma | null>(null);
  const [copia, setCopia] = useState<"ok" | "manual" | null>(null);
  const [link, setLink] = useState("");
  const plataforma = escolhida ?? detectada;
  const guia = plataforma ? GUIAS[plataforma] : null;

  useEffect(() => {
    setDetectada(plataformaAtual());
    setLink(new URL("/instalar", window.location.origin).href);
  }, []);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setCopia("ok");
    } catch {
      setCopia("manual");
    }
  }

  return (
    <>
      {instalado ? (
        <p className="pwa-status" role="status"><Check aria-hidden /> O Portal CRAC está disponível como aplicativo.</p>
      ) : (
        <>
          <label className="pwa-dispositivo">Instalar em
            <select value={plataforma ?? ""} onChange={(e) => setEscolhida(e.target.value as Plataforma)}>
              <option value="" disabled>Escolha o dispositivo</option>
              {Object.entries(GUIAS).map(([chave, d]) => <option key={chave} value={chave}>{d.dispositivo}</option>)}
            </select>
          </label>
          {temPrompt && plataforma === detectada && (
            <button type="button" className="btn" onClick={() => void instalar()}><Download aria-hidden /> Instalar agora</button>
          )}
          {guia && <>
            <ol className="pwa-passos">
              {guia.passos.map((passo, i) => <li key={i}><span>{passo}</span></li>)}
            </ol>
            {guia.dica && <p className="pwa-dica">{guia.dica}</p>}
          </>}
        </>
      )}
      <div className="pwa-acoes">
        {aoFechar ? <button type="button" className="btn" onClick={aoFechar}>Entendi</button>
          : <Link href="/" className="btn">Voltar ao portal</Link>}
        {link && <button type="button" className="btn btn-ghost" onClick={() => void copiar()}>
          {copia === "ok" ? <Check aria-hidden /> : <Copy aria-hidden />} {copia === "ok" ? "Link copiado" : "Copiar link"}
        </button>}
      </div>
      {copia === "manual" && <label role="status">Selecione e copie o link
        <input type="url" value={link} readOnly onFocus={(e) => e.currentTarget.select()} />
      </label>}
    </>
  );
}
