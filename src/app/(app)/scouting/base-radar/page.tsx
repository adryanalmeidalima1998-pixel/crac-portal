import { redirect } from "next/navigation";
export default async function BaseRadar({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
  const {area,...rest}=await searchParams;
  const query=new URLSearchParams(Object.entries(rest).filter((p):p is [string,string]=>typeof p[1]==="string"));
  redirect("/scouting/base-radar/"+(/^[a-z]+$/.test(area??"")?area:"competicoes")+"?"+query);
}
