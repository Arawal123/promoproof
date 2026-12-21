import { test, expect } from "@playwright/test";
test("Browser checkout, reduction, trace, replay and repair", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByText("Browser mode")).toBeVisible();
  await expect(page.locator(".total")).toContainText("₹319.00");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/lab.png" });
  await page.context().setOffline(true);
  await page.getByLabel("Increase MANGO").click();
  await expect(page.locator(".total")).toContainText("₹469.00");
  await page.getByRole("button", { name: "Find a Breaking Basket" }).click();
  await expect(page.locator("#evidence")).toContainText("2 × Alphonso mango");
  await page.locator("#evidence summary").first().click();
  await expect(page.locator("#evidence ol")).toContainText("5100");
  await page.getByText("Replay last failure").click();
  await page.getByText("Compare witness").click();
  await expect(page.locator(".total").last()).toContainText("₹250.00");
  await page.getByText("Use reference in lab").click();
  await page.getByText("Find a Breaking Basket").click();
  await expect(page.getByText("No violation in 500 samples")).toBeVisible();
});
test("Compiler and failed server", async ({ page }) => {
  await page.goto("./#compiler");
  await page.getByLabel("Policy source").fill("promotion ?");
  await page.getByRole("button", { name: "Compile", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Unexpected");
  await page.getByText("Restore sample").click();
  await page.getByText("System", { exact: true }).click();
  await page.getByLabel("API origin").fill("https://example.invalid");
  await page.getByText("Check connection").click();
  await expect(page.getByRole("status")).toContainText("browser lab available");
  await page.getByText("Lab", { exact: true }).click();
  await expect(page.locator(".total")).toBeVisible();
});
test("Six investigations and CSV", async ({ page }) => {
  await page.goto("./#incidents");
  await expect(page.getByText("Open investigation")).toHaveCount(6);
  for (let i = 0; i < 6; i++) {
    await page.getByText("Open investigation").nth(i).click();
    if (i < 4) {
      await page.getByText("Find a Breaking Basket").click();
      await expect(page.locator("#evidence")).toContainText("Locally reduced");
    } else {
      await page.getByText("Reconcile receipts").click();
      await expect(
        page
          .getByText(i === 4 ? /Duplicate delivery/ : /Price book mismatch/)
          .first(),
      ).toBeVisible();
    }
    await page.getByText("Incidents", { exact: true }).click();
  }
});
test("mobile layout and quantity change", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.getByLabel("Decrease MANGO").click();
  await expect(page.locator(".total")).toContainText("₹220.00");
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
