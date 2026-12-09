// Ícones de traço do sistema (24x24, herdam a cor do texto).
const PATHS = {
  home: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  treino: <><circle cx="12" cy="12" r="9" /><path d="M12 7l3.5 2.5-1.3 4h-4.4l-1.3-4z" /><path d="M12 3v4M20.5 9.5l-5 0M17 19l-2.8-5.5M7 19l2.8-5.5M3.5 9.5h5" /></>,
  penaltis: <><path d="M3 18V7h18v11" /><path d="M3 11h18M9 7v11M15 7v11" /><circle cx="12" cy="20.5" r="1" /></>,
  luva: <><path d="M7 11V5.5a1.5 1.5 0 013 0V10" /><path d="M10 9.5V4.5a1.5 1.5 0 013 0V10" /><path d="M13 10V5.5a1.5 1.5 0 013 0V12" /><path d="M16 9.5a1.5 1.5 0 013 0V14a7 7 0 01-7 7h-1a6 6 0 01-6-6v-2.5a1.5 1.5 0 013 0V14" /></>,
  calendario: <><rect x="3" y="4.5" width="18" height="16.5" rx="2" /><path d="M16 2.5v4M8 2.5v4M3 10h18" /><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" /></>,
  pulso: <><path d="M3 12h4l2.5-6 5 12 2.5-6h4" /></>,
  gps: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  bemestar: <><path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0112 7.6a4.3 4.3 0 017.5 2.7c0 5.8-7.5 10.2-7.5 10.2z" /><path d="M7.5 12.5h2.2l1.3-2 2 4 1.3-2h2.2" /></>,
  banco: <><ellipse cx="12" cy="5.5" rx="8" ry="2.8" /><path d="M4 5.5v13c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8v-13" /><path d="M4 12c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8" /></>,
  dm: <><rect x="3.5" y="6" width="17" height="14" rx="2.5" /><path d="M9 6V4.5A1.5 1.5 0 0110.5 3h3A1.5 1.5 0 0115 4.5V6" /><path d="M12 10v6M9 13h6" /></>,
  elenco: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20v-1.5A4.5 4.5 0 017 14h4a4.5 4.5 0 014.5 4.5V20" /><circle cx="17.5" cy="8.5" r="2.5" /><path d="M18 14a4 4 0 013.5 4v2" /></>,
  foto: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="9.5" r="1.8" /><path d="M21 16l-5-5-9 9" /></>,
  grafico: <><path d="M3.5 3.5v17h17" /><path d="M7.5 15l3.5-4 3 2.5 5-6.5" /></>,
  trocar: <><path d="M7 4L3.5 7.5 7 11" /><path d="M3.5 7.5h13" /><path d="M17 13l3.5 3.5L17 20" /><path d="M20.5 16.5h-13" /></>,
  sair: <><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  recolher: <><path d="M11 17l-5-5 5-5" /><path d="M18 17l-5-5 5-5" /></>,
  expandir: <><path d="M13 17l5-5-5-5" /><path d="M6 17l5-5-5-5" /></>,
  fechar: <><path d="M18 6L6 18M6 6l12 12" /></>,
  menu: <><path d="M3 6h18M3 12h18M3 18h18" /></>,
  seta: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  cadeado: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 018 0v4" /></>,
  usuario: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-1a6 6 0 016-6h4a6 6 0 016 6v1" /></>,
  olho: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>,
  olhoFechado: <><path d="M3 3l18 18" /><path d="M10.6 5.1A10.8 10.8 0 0112 5c6.4 0 10 7 10 7a17.6 17.6 0 01-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 005.4-1.6" /><path d="M9.9 9.9a3 3 0 004.2 4.2" /></>,
  upload: <><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></>,
  download: <><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></>,
  mais: <><path d="M12 5v14M5 12h14" /></>,
  impressora: <><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" /></>,
  atualizar: <><path d="M21 12a9 9 0 11-3-6.7L21 8" /><path d="M21 3v5h-5" /></>,
  documento: <><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></>,
  alerta: <><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4M12 17.5h.01" /></>,
}

export default function Icon({ name, size = 20, className = '', strokeWidth = 1.8 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {PATHS[name] || PATHS.home}
    </svg>
  )
}
