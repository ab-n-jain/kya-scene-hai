import { publicEvent } from "../../storage";
import Invite from "../../Invite";
import { notFound } from "next/navigation";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const party = await publicEvent((await params).id);
  return {
    title:
      (party && party !== "cancelled" ? party.title : "Invitation") +
      " | Scene",
    description: "View your invitation and RSVP.",
  };
}
export default async function Page({ params }: Props) {
  const party = await publicEvent((await params).id);
  if (!party) notFound();
  if (party === "cancelled")
    return (
      <main>
        <h1>This party has been cancelled.</h1>
      </main>
    );
  return <Invite party={party} />;
}
