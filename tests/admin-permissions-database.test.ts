import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFile, readdir } from "node:fs/promises";
import { beforeAll, afterAll, expect, it } from "vitest";
const db = new PGlite({extensions:{postgis,btree_gist,pg_trgm}});
const mosque="82000000-0000-4000-8000-000000000001";
const owner="82000000-0000-4000-8000-000000000002";
const associates=[3,4,5].map(n=>`82000000-0000-4000-8000-00000000000${n}`);
const stranger="82000000-0000-4000-8000-000000000006";
async function asUser<T>(user:string|null,fn:()=>Promise<T>):Promise<T>{
  await db.exec(user?"set role authenticated":"set role anon");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??""]);
  try{return await fn();}finally{await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub','',false)");}
}
beforeAll(async()=>{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`);
  for(const file of (await readdir("supabase/migrations")).filter(f=>f.endsWith(".sql")).sort())await db.exec(await readFile(`supabase/migrations/${file}`,"utf8"));
  for(const id of [owner,...associates,stranger])await db.query("insert into auth.users values($1,$2,now())",[id,`${id}@example.test`]);
  await db.query("insert into public.mosques(id,slug,name,address_line,city,country_code,latitude,longitude,timezone,verification_status,verified_at) values($1,'imam-acceptance','Imam acceptance','Test street','Test','PK',10,20,'Asia/Karachi','verified',now())",[mosque]);
  await db.query("insert into public.mosque_members(mosque_id,user_id,role) values($1,$2,'owner')",[mosque,owner]);
});
afterAll(()=>db.close());
it("allows three associates to publish, lets only the imam edit identity/rights, and preserves history on deletion",async()=>{
  const nominations:string[]=[];
  await asUser(owner,async()=>{
    for(const id of associates) nominations.push((await db.query<{id:string}>("select public.nominate_mosque_associate($1,'Associate',$2) as id",[mosque,`${id}@example.test`])).rows[0]!.id);
    await expect(db.query("select public.nominate_mosque_associate($1,'Fourth','fourth@example.test')",[mosque])).rejects.toThrow("Three associate limit");
  });
  for(let i=0;i<3;i++)await asUser(associates[i]!,async()=>{await db.query("select public.accept_moderator_nomination($1)",[nominations[i]]);});
  const entries=["fajr","dhuhr","asr","maghrib","isha"].map(prayer=>({prayer,localTime:"12:00"}));
  const save=()=>db.query<{id:string}>("select public.save_schedule_draft($1,'2030-01-01',null,$2,'[{\"position\":1,\"localTime\":\"13:30\",\"label\":null}]','[]') as id",[mosque,entries]);
  let published="";
  await asUser(associates[0]!,async()=>{
    published=(await save()).rows[0]!.id;
    await db.query("select public.publish_schedule($1,1)",[published]);
    expect((await db.query("select * from public.schedule_change_log where mosque_id=$1",[mosque])).rows).toHaveLength(1);
    await expect(db.query("select public.nominate_mosque_associate($1,'Bad','bad@example.test')",[mosque])).rejects.toThrow();
    await expect(db.query("select public.update_mosque_entity($1,1,'{}')",[mosque])).rejects.toThrow("Imam authority");
    await expect(db.query("select public.delete_mosque_entity($1,1,'Imam acceptance')",[mosque])).rejects.toThrow("Imam authority");
  });
  await asUser(stranger,async()=>{
    await expect(save()).rejects.toThrow("Active mosque membership");
    await expect(db.query("select public.publish_schedule($1,2)",[published])).rejects.toThrow("Active mosque membership");
  });
  const details={name:"Updated mosque",heading:"Community Jamaat",sect:"Hanafi",subSect:"",addressLine:"New street",locality:"Test locality",city:"Test city"};
  await asUser(owner,async()=>{
    await db.query("select public.update_mosque_entity($1,1,$2)",[mosque,details]);
    await expect(db.query("select public.update_mosque_entity($1,1,$2)",[mosque,details])).rejects.toThrow("reload");
    await db.query("select public.update_mosque_associate($1,$2,1,$3)",[mosque,nominations[0],{name:"Edited associate",contact:"Private phone",canEdit:true,canPublish:false}]);
    await expect(db.query("select public.update_mosque_associate($1,$2,1,$3)",[mosque,nominations[0],{name:"Stale",contact:"",canEdit:true,canPublish:true}])).rejects.toThrow("reload");
    await expect(db.query("select public.update_mosque_associate($1,$2,2,$3)",[mosque,nominations[0],{name:"Invalid",contact:"",canEdit:false,canPublish:true}])).rejects.toThrow();
  });
  await asUser(associates[0]!,async()=>{
    const draft=(await save()).rows[0]!.id;
    await expect(db.query("select public.publish_schedule($1,1)",[draft])).rejects.toThrow("Active mosque membership");
    await expect(db.query("select public.update_mosque_associate($1,$2,2,$3)",[mosque,nominations[0],{name:"Self promote",contact:"",canEdit:true,canPublish:true}])).rejects.toThrow("Imam authority");
  });
  await asUser(owner,async()=>{
    await db.query("select public.update_mosque_associate($1,$2,2,$3)",[mosque,nominations[0],{name:"Disabled",contact:"",canEdit:false,canPublish:false}]);
  });
  await asUser(associates[0]!,async()=>{await expect(save()).rejects.toThrow("Active mosque membership");});
  await asUser(null,async()=>{
    expect((await db.query("select id,name,display_heading,sect from public.mosques where id=$1",[mosque])).rows).toEqual([{id:mosque,name:details.name,display_heading:details.heading,sect:details.sect}]);
    expect((await db.query("select id from public.jamaat_schedules where mosque_id=$1 and status='draft'",[mosque])).rows).toHaveLength(0);
    await expect(db.query("select * from public.mosque_team_audit")).rejects.toThrow("permission denied");
  });
  await asUser(owner,async()=>{
    await expect(db.query("select public.delete_mosque_entity($1,2,'wrong name')",[mosque])).rejects.toThrow("exact mosque name");
    await db.query("select public.ensure_mosque_qr($1)",[mosque]);
    await db.query("select public.delete_mosque_entity($1,2,'Updated mosque')",[mosque]);
    await expect(save()).rejects.toThrow("Active mosque membership");
  });
  await asUser(null,async()=>{
    expect((await db.query("select * from public.mosques where id=$1",[mosque])).rows).toHaveLength(0);
    expect((await db.query("select * from public.search_mosques('Updated mosque')")).rows).toHaveLength(0);
  });
  expect((await db.query("select * from public.schedule_change_log where mosque_id=$1",[mosque])).rows).toHaveLength(1);
  expect((await db.query("select * from public.mosque_entity_audit where mosque_id=$1",[mosque])).rows).toHaveLength(2);
  expect((await db.query("select * from public.mosque_members where mosque_id=$1 and status='active'",[mosque])).rows).toHaveLength(0);
  expect((await db.query("select * from public.mosque_qr_codes where mosque_id=$1 and status='active'",[mosque])).rows).toHaveLength(0);
});
