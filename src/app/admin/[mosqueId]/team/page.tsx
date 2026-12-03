import Link from "next/link";
import { z } from "zod";
import { requireTeamManager } from "@/server/auth";
import { TeamForm } from "@/features/administration/components/team-form";
export const dynamic = "force-dynamic";
export default async function MosqueTeam({ params }: { params: Promise<{ mosqueId: string }> }) {
  const { mosqueId } = await params;
  const { db } = await requireTeamManager(mosqueId);
  const [mosqueResult, nominationsResult, membersResult, auditResult] = await Promise.all([
    db.from("mosques").select("name,timezone").eq("id", mosqueId).single(),
    db.from("mosque_moderator_nominations").select("id,name,email,accepted_by,contact,can_edit_times,can_publish_times,revision").eq("mosque_id", mosqueId).order("slot"),
    db.from("mosque_members").select("user_id,role,status").eq("mosque_id", mosqueId).eq("status", "active"),
    db.from("mosque_team_audit").select("id,action,nominee_email,created_at").eq("mosque_id", mosqueId).order("created_at", { ascending: false }).limit(30),
  ]);
  if (mosqueResult.error || nominationsResult.error || membersResult.error || auditResult.error) throw new Error("The mosque team could not be loaded. Please try again.");
  const mosque = z.object({ name: z.string(), timezone: z.string() }).parse(mosqueResult.data);
  const nominations = z.array(z.object({ id: z.uuid(), name: z.string(), email: z.string(), accepted_by: z.string().nullable(), contact: z.string(), can_edit_times: z.boolean(), can_publish_times: z.boolean(), revision: z.number().int() })).parse(nominationsResult.data);
  const members = z.array(z.object({ user_id: z.uuid(), role: z.string(), status: z.string() })).parse(membersResult.data);
  const audit = z.array(z.object({ id: z.uuid(), action: z.string(), nominee_email: z.string(), created_at: z.string() })).parse(auditResult.data);
  const associates = members.filter(m => m.role === "moderator");
  const occupied = associates.length + nominations.filter(n => !n.accepted_by).length;
  return <main id="main" className="directory-shell">
    <Link href={`/admin/${mosqueId}`}>← Timetable</Link>
    <h1>{mosque.name}: associates</h1>
    <p>Up to three associates can edit and publish prayer times with your permission. Only the imam or reviewed administrator can edit mosque details, delete the mosque or manage associates.</p>
    <p>{occupied} of 3 places occupied, including pending nominations. Associates use their own confirmed email accounts, including Google sign-in.</p>
    {nominations.map(n => <section className="notice" key={n.id}>
      <h2>{n.name}</h2><p>{n.email} · {n.accepted_by ? (associates.some(m => m.user_id === n.accepted_by) ? "Active associate" : "Accepted; membership changed") : "Awaiting acceptance"}</p>
      <TeamForm key={n.id} mosqueId={mosqueId} associate={n} />
      <p>To change the sign-in email, remove this nomination and nominate the correct address. Contact details above do not change account identity.</p>
      <TeamForm mosqueId={mosqueId} removal={{ id: n.id, intent: "remove", label: `Remove ${n.name}` }} />
    </section>)}
    {associates.filter(m => !nominations.some(n => n.accepted_by === m.user_id)).map(m => <section key={m.user_id} className="notice">
      <h2>Existing associate</h2><p>Account reference: {m.user_id}</p>
      <TeamForm mosqueId={mosqueId} removal={{ id: m.user_id, intent: "revoke", label: "Revoke existing associate" }} />
    </section>)}
    {occupied < 3 && nominations.length < 3 && <TeamForm mosqueId={mosqueId} />}
    <p>Share the sign-in address with your nominee. After confirming their email, they can accept from My mosques. This nomination does not send an email.</p>
    <Link href="/auth/login">Mosque sign-in</Link>
    <h2>Team history</h2>
    {!audit.length && <p>No team changes recorded yet.</p>}
    <ul>{audit.map(a => <li key={a.id}>{a.action} · {a.nominee_email} · {new Date(a.created_at).toLocaleString("en", { timeZone: mosque.timezone })}</li>)}</ul>
  </main>;
}
