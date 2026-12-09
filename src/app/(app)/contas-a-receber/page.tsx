import { Vencimentos } from "@/components/vencimentos";

export const metadata = { title: "Contas a receber" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <Vencimentos tipo="receita" sp={await searchParams} />;
}
