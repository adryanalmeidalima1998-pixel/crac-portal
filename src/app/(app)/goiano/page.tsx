import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { revisoes } from "@/server/previsao";
import Editor from "./editor";
export default async function Goiano() {
  const u = await exigirLogin(),
    lista = await revisoes(u);
  if (!lista.length) notFound();
  return (
    <Editor
      key={lista[0].versao}
      lista={lista}
      limites={u.perfil !== "financeiro"}
    />
  );
}
