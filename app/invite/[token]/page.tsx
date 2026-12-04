import Home from "../../page";

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ stage?: string; add?: string }>;
}) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const initialStage = sp.stage === "order" || sp.add === "1" ? "order" : "story";
  return <Home initialInviteToken={token} initialStage={initialStage} />;
}
