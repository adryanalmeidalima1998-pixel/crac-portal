import { SearchView } from "@/scouting/pages/search";

export default async function JovensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SearchView sp={await searchParams} preset="jovens" />;
}
