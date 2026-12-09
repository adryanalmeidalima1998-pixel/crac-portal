import { requireTenantUser } from "@/scouting/context";
import "@/scouting/scouting.css";
import "@/scouting/workspace-switch.css";

/** Área de scouting: só existe para quem tem acesso (os demais recebem 404). */
export default async function ScoutingLayout({ children }: { children: React.ReactNode }) {
  await requireTenantUser("read");
  return <div className="scout-area royal-scout-shell">{children}</div>;
}
