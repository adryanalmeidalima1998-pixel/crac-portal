import { redirect } from "next/navigation";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";

export default async function Nutricao() {
  const u = await exigirArea("nutricao");
  redirect(permite(u.perfil, "nut.nutricao", "cardapio") ? "/nutricao/cardapios" : "/nutricao/cozinha");
}
