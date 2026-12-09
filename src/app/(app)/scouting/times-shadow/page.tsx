import { CollectionsPage, type CollectionParams } from "@/scouting/pages/collections";

export default async function TimesShadow({ searchParams }: { searchParams: Promise<CollectionParams> }) {
  return <CollectionsPage kind="shadow" sp={await searchParams} />;
}
