import racesJson from "@/data/races.json";
import type { Race } from "@/lib/types";
import Explorer from "@/components/Explorer";

const races = racesJson as Race[];

export default function Page() {
  const today = new Date().toISOString().slice(0, 10);
  return <Explorer races={races} today={today} />;
}
