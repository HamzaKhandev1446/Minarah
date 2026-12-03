import {beforeEach,afterEach,it,expect,vi} from "vitest";
const {createClient,signInWithOAuth,redirect}=vi.hoisted(()=>({createClient:vi.fn(),signInWithOAuth:vi.fn(),redirect:vi.fn()}));
vi.mock("@/lib/supabase/server",()=>({createClient}));
vi.mock("next/navigation",()=>({redirect}));
import {signInWithGoogle} from "@/app/auth/actions";
beforeEach(()=>{
  vi.resetAllMocks();vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.supabase.co");vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","test");vi.stubEnv("NEXT_PUBLIC_SITE_URL","https://minarah.example");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({external:{google:true}})));
  createClient.mockResolvedValue({auth:{signInWithOAuth}});
  signInWithOAuth.mockResolvedValue({data:{url:"https://example.supabase.co/auth/v1/authorize?provider=google"},error:null});
  redirect.mockImplementation(()=>{throw new Error("redirected");});
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("uses Google with a canonical callback and does not assign membership",async()=>{
  const form=new FormData();form.set("next","https://evil.example");
  await expect(signInWithGoogle({message:""},form)).rejects.toThrow("redirected");
  expect(signInWithOAuth).toHaveBeenCalledWith({provider:"google",options:{redirectTo:"https://minarah.example/auth/callback",skipBrowserRedirect:true,queryParams:{prompt:"select_account"}}});
});
it("preserves only the fixed registration destination",async()=>{
  const form=new FormData();form.set("next","/register-mosque");
  await expect(signInWithGoogle({message:""},form)).rejects.toThrow("redirected");
  expect(signInWithOAuth.mock.calls[0]![0].options.redirectTo).toBe("https://minarah.example/auth/callback?next=/register-mosque");
});
it("does not redirect to an unexpected authorization host",async()=>{
  signInWithOAuth.mockResolvedValue({data:{url:"https://evil.example/auth/v1/authorize"},error:null});
  expect((await signInWithGoogle({message:""},new FormData())).message).toContain("unavailable");expect(redirect).not.toHaveBeenCalled();
});
it("reports disabled Google configuration without starting OAuth",async()=>{
  vi.mocked(fetch).mockResolvedValue(Response.json({external:{google:false}}));
  expect((await signInWithGoogle({message:""},new FormData())).message).toContain("not enabled");expect(createClient).not.toHaveBeenCalled();
});
