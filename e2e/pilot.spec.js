const { test, expect } = require("@playwright/test");
for (const [role, width] of [
  ["owner", 1440],
  ["customer", 390],
  ["tech", 768],
]) {
  test(role + " workspace at " + width, async ({ page }, info) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 920 });
    await page.goto("/");
    await page.getByLabel(/Workshop code/).waitFor();
    await page.screenshot({path:info.outputPath("signin.png")});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
    await page.getByText("Create an account").click();
    await expect(page.getByLabel(/Full name/)).toBeVisible();
    await page.getByRole("link",{name:"Sign in"}).click();
    // Both forms have a workshop code. Wait for React to mount the login form.
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    const workshop = page.getByLabel(/Workshop code/);
    await workshop.fill("autoflow-demo");
    await page.getByLabel(/Email address/).fill(role + "@autoflow.demo");
    await page.getByLabel(/^Password/).fill(process.env.E2E_PASSWORD);
    await expect(workshop).toHaveValue("autoflow-demo");
    page.on("response", (response) => {
      const path = new URL(response.url()).pathname;
      if (path.startsWith("/api/") && response.status() >= 400)
        console.error(response.request().method(), path, response.status());
    });
    page.on("pageerror", (error) => console.error(error.message));
    const [login] = await Promise.all([
      page.waitForResponse(
        (r) => r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/api/auth/login",
        { timeout: 15000 },
      ),
      page.getByRole("button", { name: "Sign in" }).click(),
    ]);
    expect(login.status(), role + " login").toBe(200);
    const headings = {
      owner: "Workshop overview",
      customer: "My garage",
      tech: "My workday",
    };
    await expect(page.getByRole("heading", { name: headings[role] }).first())
      .toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/unread/).first()).toBeVisible();
    await page.screenshot({ path: info.outputPath("home.png") });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.getByRole("button", { name: "Search workshop" }).click();
    await page.getByLabel("Search records").fill("Honda");
    await page.getByRole("link", { name: /Honda/ }).first().click();
    await page.getByText("Open order").first().click();
    await expect(
      page.getByText("Estimated completion", { exact: false }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath("job.png") });
    if (role === "owner") {
      await page.getByRole("link", { name: "Settings" }).click();
      await page.getByLabel("Workshop name").fill("Precision Auto");
      await page.getByText("Save settings").click();
      await expect(page.getByText("Settings saved.")).toBeVisible();
      await page.getByRole("link", { name: "Reports" }).click();
      await expect(page.getByText("Revenue collected")).toBeVisible();
      await expect(page.locator(".recharts-pie-sector").first()).toBeVisible();
      await page.screenshot({ path: info.outputPath("reports.png") });
      const download = page.waitForEvent("download");
      await page.getByText("Export CSV").click();
      expect((await download).suggestedFilename()).toContain(".csv");
    } else {
      await page.goto("/reports");
      await expect(page.getByText("Access restricted")).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
}
