import Link from "next/link";
import { z } from "zod";
import { requireTeamManager } from "@/server/auth";
import { MosqueSettingsForm } from "@/features/administration/components/mosque-settings-form";
export const dynamic="force-dynamic";
export default async function MosqueSettings({params}:{params:Promise<{mosqueId:string}>}) {
  const {mosqueId}=await params;
  const {db}=await requireTeamManager(mosqueId);
  const {data,error}=await db.from("mosques").select("name,display_heading,sect,sub_sect,address_line,locality,city,timezone,entity_revision").eq("id",mosqueId).is("deleted_at",null).single();
  if(error)throw new Error("Mosque details could not be loaded.");
  const m=z.object({name:z.string(),display_heading:z.string(),sect:z.string(),sub_sect:z.string(),address_line:z.string(),locality:z.string(),city:z.string(),timezone:z.string(),entity_revision:z.number().int()}).parse(data);
  const values={name:m.name,heading:m.display_heading,sect:m.sect,subSect:m.sub_sect,addressLine:m.address_line,locality:m.locality,city:m.city};
  return <main id="main" className="directory-shell"><Link href={`/admin/${mosqueId}`}>← Timetable</Link><h1>Manage {m.name}</h1>
    <p>Only the imam or reviewed administrator can change these details. Sect and heading are optional; values entered here are displayed publicly. The mosque ID and existing favourites remain unchanged.</p>
    <p>Timetables use {m.timezone}. Location and timezone corrections require an administrator review to avoid moving a mosque or shifting published times accidentally.</p>
    <MosqueSettingsForm key="details" mosqueId={mosqueId} revision={m.entity_revision} values={values} />
    <details><summary>Delete this mosque</summary><MosqueSettingsForm mosqueId={mosqueId} revision={m.entity_revision} values={values} deletion /></details>
  </main>;
}
