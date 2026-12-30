import Control from "../../../undercover/Control";
type Props = { params: Promise<{ id: string }> };
export const metadata = { title: "Run Undercover | Scene" };
export default async function Page({ params }: Props) {
  return <Control party={(await params).id} />;
}
