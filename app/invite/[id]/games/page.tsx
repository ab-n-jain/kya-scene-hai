import { publicEvent } from "../../../storage";
import Play from "../../../undercover/Play";
import Games from "../../../Games";
import { notFound } from "next/navigation";
type Props = { params: Promise<{ id: string }> };
export const metadata = { title: "Party games | Scene" };
export default async function Page({ params }: Props) {
  const party = await publicEvent((await params).id);
  if (!party || party === "cancelled") notFound();
  if (party.undercover) return <Play party={party} />;
  return <Games party={party} />;
}
