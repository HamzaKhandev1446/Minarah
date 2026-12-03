import { beforeEach, expect, it, vi } from "vitest";
const { requireTeamManager, rpc, revalidatePath } = vi.hoisted(()=>({requireTeamManager:vi.fn(),rpc:vi.fn(),revalidatePath:vi.fn()}));
vi.mock("@/server/auth",()=>({requireTeamManager}));
vi.mock("next/cache",()=>({revalidatePath}));
import { manageTeam } from "@/app/admin/[mosqueId]/team/actions";
const mosqueId="81000000-0000-4000-8000-000000000005";
const id="81000000-0000-4000-8000-000000000002";
const initial={message:"",reloadRequired:false};
const form=(values:Record<string,string|undefined>)=>{ const f=new FormData();for(const [k,v] of Object.entries(values))if(v!==undefined)f.set(k,v);return f; };
beforeEach(()=>{vi.resetAllMocks();requireTeamManager.mockResolvedValue({db:{rpc}});rpc.mockResolvedValue({error:null});});
it("validates team intent and removal confirmation before authorization/write",async()=>{
  for(const values of [{intent:"remove",mosqueId,id},{intent:"promote",mosqueId,id},{intent:"nominate",mosqueId,name:"A",email:"invalid"}]){
    await manageTeam(initial,form(values));
  }
  expect(requireTeamManager).not.toHaveBeenCalled();expect(rpc).not.toHaveBeenCalled();
});
it("requires mosque-specific team authority",async()=>{
  requireTeamManager.mockRejectedValue(new Error("denied"));
  await expect(manageTeam(initial,form({intent:"nominate",mosqueId,name:"Associate",email:"a@example.test"}))).rejects.toThrow("denied");
  expect(rpc).not.toHaveBeenCalled();
});
it("submits a nomination without claiming an invitation email was sent",async()=>{
  const result=await manageTeam(initial,form({intent:"nominate",mosqueId,name:"Associate",email:"a@example.test"}));
  expect(requireTeamManager).toHaveBeenCalledWith(mosqueId);
  expect(rpc).toHaveBeenCalledWith("nominate_mosque_associate",{target_mosque:mosqueId,nominee_name:"Associate",nominee_email:"a@example.test"});
  expect(result.message).toContain("No invitation email was sent");
});
it.each(["remove","revoke"])("scopes %s to an explicit mosque and record",async intent=>{
  await manageTeam(initial,form({intent,mosqueId,id,confirm:"yes"}));
  expect(rpc).toHaveBeenCalledWith(intent==="remove"?"remove_mosque_associate":"revoke_mosque_associate",{target_mosque:mosqueId,...(intent==="remove"?{nomination_id:id}:{associate_id:id})});
});
it("does not retry an uncertain team write",async()=>{
  rpc.mockRejectedValue(new Error("network"));
  const result=await manageTeam(initial,form({intent:"remove",mosqueId,id,confirm:"yes"}));
  expect(result.reloadRequired).toBe(true);expect(result.message).toContain("Could not confirm");expect(rpc).toHaveBeenCalledTimes(1);
});
it("preserves acknowledged success if cache refresh fails",async()=>{
  revalidatePath.mockImplementation(()=>{throw new Error("cache");});
  const result=await manageTeam(initial,form({intent:"remove",mosqueId,id,confirm:"yes"}));
  expect(result.message).toContain("change was saved");
});
