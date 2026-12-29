import { database } from "../../../db";
type Props = { params: Promise<{ id: string }> };
// IDs are random and change with every upload, so browsers can keep a copy.
export async function GET(_: Request, { params }: Props) {
  const row = await database().get(
    "SELECT data FROM posters WHERE id=$1",
    (await params).id,
  );
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(row.data, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
