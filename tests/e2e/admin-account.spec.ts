import {test,expect} from "@playwright/test";
test("imam login exposes Google, email fallback and recovery",async({page})=>{
  await page.goto("/auth/login");
  await expect(page.getByRole("button",{name:"Continue with Google"})).toBeVisible();
  await page.getByText("Use an email and password",{exact:true}).click();
  await expect(page.getByLabel("Email",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Forgot password?"}).click();
  await expect(page.getByRole("heading",{name:"Reset your password"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Request reset link"})).toBeVisible();
});
test("unauthenticated password and team routes remain protected",async({page})=>{
  await page.goto("/auth/update-password");
  await expect(page).toHaveURL(/\/auth\/forgot-password\?error=recovery$/);
  await expect(page.getByRole("alert")).toContainText("recovery link");
  await page.goto("/admin/82000000-0000-4000-8000-000000000001/team");
  await expect(page).toHaveURL(/\/auth\/login$/);
  await page.goto("/admin/82000000-0000-4000-8000-000000000001/settings");
  await expect(page).toHaveURL(/\/auth\/login$/);
});
test("invalid recovery links drop tokens and untrusted destinations",async({page})=>{
  await page.goto("/auth/recovery?token_hash=not-a-real-token&type=email&next=https://example.com");
  await expect(page).toHaveURL(/\/auth\/forgot-password\?error=recovery$/);
  expect(page.url()).not.toContain("token_hash");
});
