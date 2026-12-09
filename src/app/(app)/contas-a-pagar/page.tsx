import { Vencimentos } from "@/components/vencimentos";

export const metadata = { title: "Contas a pagar" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <Vencimentos tipo="despesa" sp={await searchParams} />;
}
