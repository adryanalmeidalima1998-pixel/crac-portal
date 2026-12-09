import { CollectionsPage, type CollectionParams } from "@/scouting/pages/collections";

export default async function ListasPreferenciais({ searchParams }: { searchParams: Promise<CollectionParams> }) {
  return <CollectionsPage kind="lista" sp={await searchParams} />;
}
