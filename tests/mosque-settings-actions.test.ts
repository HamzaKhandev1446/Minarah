import {beforeEach,it,expect,vi} from "vitest";
const {requireTeamManager,rpc,revalidatePath}=vi.hoisted(()=>({requireTeamManager:vi.fn(),rpc:vi.fn(),revalidatePath:vi.fn()}));
vi.mock("@/server/auth",()=>({requireTeamManager}));vi.mock("next/cache",()=>({revalidatePath}));
import {saveMosqueSettings} from "@/app/admin/[mosqueId]/settings/actions";
const mosqueId="82000000-0000-4000-8000-000000000001";
const initial={message:"",reloadRequired:false,deleted:false};
function form(extra:Record<string,string>){const f=new FormData();for(const [k,v]of Object.entries({mosqueId,revision:"1",...extra}))f.set(k,v);return f;}
beforeEach(()=>{vi.resetAllMocks();requireTeamManager.mockResolvedValue({db:{rpc}});rpc.mockResolvedValue({error:null});});
it("validates entity details before any write",async()=>{
  await saveMosqueSettings(initial,form({intent:"update",name:"x"}));expect(rpc).not.toHaveBeenCalled();
});
it("requires imam authority for deletion",async()=>{
  requireTeamManager.mockRejectedValue(new Error("denied"));await expect(saveMosqueSettings(initial,form({intent:"delete",confirmation:"Mosque name"}))).rejects.toThrow("denied");expect(rpc).not.toHaveBeenCalled();
});
it("passes exact confirmation and revision to transactional deletion",async()=>{
  const result=await saveMosqueSettings(initial,form({intent:"delete",confirmation:"Mosque name"}));expect(rpc).toHaveBeenCalledWith("delete_mosque_entity",{target_mosque:mosqueId,expected_revision:1,confirmation:"Mosque name"});expect(result.deleted).toBe(true);
});
it("does not claim deletion after an ambiguous response or retry it",async()=>{
  rpc.mockRejectedValue(new Error("lost response"));const result=await saveMosqueSettings(initial,form({intent:"delete",confirmation:"Mosque name"}));expect(result.deleted).toBe(false);expect(result.reloadRequired).toBe(true);expect(rpc).toHaveBeenCalledTimes(1);
});
it("does not misreport acknowledged deletion on cache failure",async()=>{
  revalidatePath.mockImplementation(()=>{throw new Error("cache");});const result=await saveMosqueSettings(initial,form({intent:"delete",confirmation:"Mosque name"}));expect(result.deleted).toBe(true);
});
