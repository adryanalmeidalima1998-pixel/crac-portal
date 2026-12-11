import Link from "next/link";
import { PageHead } from "@/components/ui";
import { GaleriaFotos } from "@/gfc/photos/GaleriaFotos";
import { exigirArea } from "@/server/auth";
import { listarFotos } from "@/server/saude/fotos";

export const metadata = { title: "Fotos do elenco" };

export default async function FotosElenco() {
  await exigirArea("elenco", "editar");
  return (
    <div className="stack">
      <PageHead titulo="Fotos do elenco">
        <Link className="btn btn-ghost" href="/elenco">Abrir cadastro do elenco</Link>
      </PageHead>
      <GaleriaFotos iniciais={await listarFotos()} />
    </div>
  );
}
