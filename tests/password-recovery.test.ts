import { afterEach,beforeEach,expect,it,vi } from "vitest";
const {createClient,resetPasswordForEmail,getUser,updateUser,signOut,exchangeCodeForSession,verifyOtp}=vi.hoisted(()=>({createClient:vi.fn(),resetPasswordForEmail:vi.fn(),getUser:vi.fn(),updateUser:vi.fn(),signOut:vi.fn(),exchangeCodeForSession:vi.fn(),verifyOtp:vi.fn()}));
vi.mock("@/lib/supabase/server",()=>({createClient}));
import { requestPasswordReset,replacePassword } from "@/app/auth/password-actions";
import { GET } from "@/app/auth/recovery/route";
const initial={message:"",complete:false};
const form=(values:Record<string,string>)=>{const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,v);return f;};
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL","https://minarah.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","test");
  createClient.mockResolvedValue({auth:{resetPasswordForEmail,getUser,updateUser,signOut,exchangeCodeForSession,verifyOtp}});
  getUser.mockResolvedValue({data:{user:{id:"user"}},error:null});
  updateUser.mockResolvedValue({error:null});signOut.mockResolvedValue({error:null});
});
afterEach(()=>vi.unstubAllEnvs());
it("validates recovery email before sending",async()=>{
  await requestPasswordReset(initial,form({email:"invalid"}));expect(createClient).not.toHaveBeenCalled();
});
it("uses a fixed recovery URL and a non-enumerating response",async()=>{
  resetPasswordForEmail.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({error:{message:"unknown email"}});
  const first=await requestPasswordReset(initial,form({email:"a@example.test"}));
  const second=await requestPasswordReset(initial,form({email:"b@example.test"}));
  expect(first).toEqual(second);expect(first.message).toContain("If this address");
  expect(resetPasswordForEmail).toHaveBeenCalledWith("a@example.test",{redirectTo:"https://minarah.example/auth/recovery"});
});
it("rejects a missing verified session without updating a password",async()=>{
  getUser.mockResolvedValue({data:{user:null},error:null});
  const result=await replacePassword(initial,form({password:"example-test-password",confirmation:"example-test-password"}));
  expect(result.message).toContain("expired");expect(updateUser).not.toHaveBeenCalled();
});
it("validates matching passwords before contacting auth",async()=>{
  await replacePassword(initial,form({password:"long-enough",confirmation:"different"}));expect(createClient).not.toHaveBeenCalled();
});
it("updates authenticated password then requests global session sign-out",async()=>{
  const result=await replacePassword(initial,form({password:"example-test-password",confirmation:"example-test-password"}));
  expect(updateUser).toHaveBeenCalledWith({password:"example-test-password"});expect(signOut).toHaveBeenCalledWith({scope:"global"});expect(result.message).toContain("Password updated");
});
it("does not misreport a successful password update when session revocation fails",async()=>{
  signOut.mockRejectedValue(new Error("network"));
  const result=await replacePassword(initial,form({password:"example-test-password",confirmation:"example-test-password"}));expect(result.message).toContain("Password updated");expect(result.complete).toBe(true);
});
it("requires checking an ambiguous password write before retry",async()=>{
  updateUser.mockRejectedValue(new Error("network"));
  const result=await replacePassword(initial,form({password:"example-test-password",confirmation:"example-test-password"}));expect(result.message).toContain("Could not confirm");expect(updateUser).toHaveBeenCalledTimes(1);expect(signOut).not.toHaveBeenCalled();
});
it("exchanges PKCE and ignores redirect injection",async()=>{
  exchangeCodeForSession.mockResolvedValue({error:null});
  const r=await GET(new Request("https://untrusted.example/auth/recovery?code=example&next=https://untrusted.example"));
  expect(r.headers.get("location")).toBe("https://minarah.example/auth/update-password");expect(r.headers.get("referrer-policy")).toBe("no-referrer");expect(r.headers.get("cache-control")).toBe("private, no-store");
});
it("accepts only recovery token hashes at the recovery route",async()=>{
  verifyOtp.mockResolvedValue({error:null});
  await GET(new Request("https://minarah.example/auth/recovery?token_hash=example&type=email"));expect(createClient).not.toHaveBeenCalled();
  await GET(new Request("https://minarah.example/auth/recovery?token_hash=example&type=recovery"));expect(verifyOtp).toHaveBeenCalledWith({token_hash:"example",type:"recovery"});
});
it("routes failed token exchange to recovery without leaking tokens",async()=>{
  exchangeCodeForSession.mockRejectedValue(new Error("secret"));
  const r=await GET(new Request("https://minarah.example/auth/recovery?code=secret"));expect(r.headers.get("location")).toBe("https://minarah.example/auth/forgot-password?error=recovery");
});
