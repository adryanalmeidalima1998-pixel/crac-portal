import { TitulosLista } from "@/components/titulos-lista";

export const metadata = { title: "Contas a pagar" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <TitulosLista tipo="pagar" sp={await searchParams} />;
}
