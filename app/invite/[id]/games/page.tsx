import { publicEvent } from "../../../storage";
import Past from "../../../undercover/Past";
import Play from "../../../undercover/Play";
import Games from "../../../Games";
import { notFound } from "next/navigation";
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ results?: string | string[] }>;
};
export const metadata = { title: "Party games | Scene" };
export default async function Page({ params, searchParams }: Props) {
  const party = await publicEvent((await params).id);
  if (!party || party === "cancelled") notFound();
  const { results } = await searchParams;
  if (party.undercover && typeof results === "string")
    return <Past party={party.id} title={party.title} game={results} />;
  if (party.undercover) return <Play party={party} />;
  return <Games party={party} />;
}
