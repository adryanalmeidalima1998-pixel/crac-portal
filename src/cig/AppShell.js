import '@/gfc/reset.css'
import '@/gfc/gfc.css'

// O menu e o cabeçalho vêm do layout do portal: aqui só a área de conteúdo.
export default function AppShell({ children }) {
  return <div className="gfc cig-area">{children}</div>
}
