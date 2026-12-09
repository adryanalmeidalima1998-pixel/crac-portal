import { BaseRadarTabs } from "@/scouting/base-radar/tabs";

export default function BaseRadarLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <BaseRadarTabs />
      {children}
    </>
  );
}
