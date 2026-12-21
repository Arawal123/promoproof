import { test, expect } from "@playwright/test";
test("Browser checkout, reduction, trace, replay and repair", async ({
  page,
}) => {
  await page.goto("./#investigate");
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
  await page.getByText("Engineering", { exact: true }).click();
  await page.getByText("System", { exact: true }).click();
  await page.getByLabel("API origin").fill("https://example.invalid");
  await page.getByText("Check connection").click();
  await expect(page.getByRole("status")).toContainText("browser lab available");
  await page.getByText("Investigate", { exact: true }).click();
  await page.getByText("Basket & trace", { exact: true }).click();
  await expect(page.locator(".total")).toBeVisible();
});
test("Six investigations and CSV", async ({ page }) => {
  await page.goto("./#incidents");
  await expect(page.getByText("Open investigation")).toHaveCount(6);
  for (let i = 0; i < 6; i++) {
    await page.getByText("Open investigation").nth(i).click();
    if (i < 4) {
      await page.getByText("Find the failing transaction").click();
      await page.getByText("Skip to result").click();
      await expect(page.locator(".run-stats")).toContainText("1 failure");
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
  await page.goto("./#investigate");
  await page.getByLabel("Decrease MANGO").click();
  await expect(page.locator(".total")).toContainText("₹220.00");
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test("Discovery shows the real failing basket, replays, then opens its evidence", async ({
  page,
}) => {
  await page.goto("./#lab");
  await expect(page.locator(".amounts")).toContainText("₹50.00");
  await expect(page.locator(".amounts")).toContainText("₹51.00");
  await expect(page.locator(".amounts")).toContainText("+₹1.00");
  await page.context().setOffline(true);
  const action = page.getByText("Find the failing transaction");
  await action.focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Pause replay").click();
  await page.getByLabel("Next event").click();
  await expect(page.locator(".amounts")).toContainText("Discrepancy₹0.00");
  await page.getByLabel("Resume replay").click();
  await expect(page.locator(".readout")).toContainText("Failure found", {
    timeout: 8500,
  });
  await expect(page.locator(".readout")).toContainText("Neem soap removed", {
    timeout: 4000,
  });
  await expect(page.locator(".run-stats")).toContainText("5 tested", {
    timeout: 10000,
  });
  await expect(page.locator(".isolated .spec:not(.eliminated)")).toHaveCount(1);
  await expect(page.locator(".proof-lead")).toContainText(
    "₹249.00 instead of ₹250.00",
  );
  await expect(page.locator(".steps-proof")).toContainText("Basket 5 failed");
  await page.getByText("Test corrected rule").click();
  await expect(page.locator(".run-stats")).toContainText("500 tested");
  await expect(page.locator(".run-stats")).toContainText("0 failures");
  await expect(page.locator(".amounts")).toContainText("Discrepancy₹0.00");
  await page.getByText("Inspect execution evidence").click();
  await expect(page.locator(".ledger table")).toContainText("Retain");
  await page.getByText("Replay", { exact: true }).click();
  await page.getByText("Skip to result").click();
  await page.getByText("Compare policies").click();
  await expect(page.locator(".total").first()).toContainText("₹249.00");
  await expect(page.locator(".total").last()).toContainText("₹250.00");
});
test("Reduced motion, different incident and mobile navigation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [820, 1080],
    [390, 844],
    [360, 667],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByText("Find the failing transaction")).toBeInViewport(
      { ratio: 0.95 },
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.getByLabel("Choose incident").selectOption("3");
  await expect(page.locator(".amounts")).toContainText("-₹69.00");
  await page.getByText("Find the failing transaction").click();
  await expect(page.locator(".run-stats")).toContainText("1 failure");
  await expect(page.getByText("Pause replay")).toHaveCount(0);
  await page.getByText("Engineering", { exact: true }).click();
  await page.getByText("Compiler", { exact: true }).click();
  await expect(page.getByLabel("Policy source")).toHaveValue(/CARE_TRIO/);
});
