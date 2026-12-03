import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

const api = process.env.E2E_API || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";
const admin = new URL("/admin", process.env.E2E_ADMIN || process.env.ADMIN_URL || "http://localhost:3001").href;

test("desktop quick view adds a real cart line and keyboard restores drawer focus", async ({ page, playwright }) => {
  const email = "motion-" + randomUUID() + "@example.test";
  const password = "Development-test-123!";
  const client = await playwright.request.newContext({ baseURL: api + "/", extraHTTPHeaders: { "X-Nani-Web": "1" } });
  try {
    expect((await client.post("auth/register", { data: { email, password, name: "Motion test customer" } })).ok()).toBeTruthy();
  } finally {
    await client.dispose();
  }

  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account/);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "The crunch you grew up with." })).toBeVisible();

  const shopMenu = page.getByRole("button", { name: "Shop collections" });
  await shopMenu.focus();
  await shopMenu.press("Enter");
  await expect(shopMenu).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(shopMenu).toHaveAttribute("aria-expanded", "false");
  await expect(shopMenu).toBeFocused();

  const story = page.locator("#main .editorial-story");
  await story.scrollIntoViewIfNeeded();
  await expect.poll(() => story.locator(".story-photo-frame").evaluate(node => Number(getComputedStyle(node).opacity))).toBe(1);
  await expect(story.getByRole("img")).toBeVisible();

  const quickView = page.getByRole("button", { name: "Quick view Demo Aloo Papad" });
  await quickView.click();
  const dialog = page.getByRole("dialog", { name: "Demo Aloo Papad" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Increase quantity" }).click();
  await expect(dialog.getByRole("spinbutton", { name: "Quantity" })).toHaveValue("2");
  await dialog.getByRole("button", { name: "Add to bag" }).click();
  await expect(dialog.getByRole("status")).toContainText("Added to your bag.");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(quickView).toBeFocused();

  const bag = page.getByRole("button", { name: "Bag, 2 items" });
  await bag.click();
  const drawer = page.getByRole("dialog", { name: "Your bag" });
  await expect(drawer.getByText("200 g pack × 2")).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Checkout", exact: true })).toHaveAttribute("href", "/checkout");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(bag).toBeFocused();
});

test("touch layout fits the viewport and reduced motion keeps hero and overlays still", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: process.env.E2E_STOREFRONT || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "The crunch you grew up with." })).toBeVisible();
    expect(await page.locator(".headline-word").first().evaluate(node => getComputedStyle(node).animationName)).toBe("none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.getByRole("button", { name: "Back to top" }).click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);

    const menu = page.getByRole("button", { name: "Open navigation" });
    await menu.click();
    const dialog = page.getByRole("dialog", { name: "Nani’s Nuskha" });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate(node => getComputedStyle(node).animationName)).toBe("none");
    await dialog.getByRole("link", { name: "Wholesale" }).click();
    await expect(page.getByRole("heading", { name: "Wholesale with Nani’s." })).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();

    await page.getByText("Ask about wholesale", { exact: true }).click();
    await page.getByLabel("Your name").fill("Wholesale motion test");
    await page.getByLabel("Email", { exact: true }).fill("motion-enquiry@example.test");
    await expect(page.getByLabel("Subject")).toHaveValue("Wholesale enquiry");
    await page.getByLabel("Message").fill("Please share details about a bulk order.");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText("Your message has been received.")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("product gallery switches a real catalog image and details expand", async ({ page, playwright }) => {
  const email = process.env.OWNER_EMAIL;
  const password = process.env.OWNER_PASSWORD;
  test.skip(!email || !password, "The disposable database needs its seeded owner.");
  const client = await playwright.request.newContext({ baseURL: api + "/", extraHTTPHeaders: { "X-Nani-Web": "1" } });
  const slug = "gallery-test-" + randomUUID();
  try {
    expect((await client.post("auth/login", { data: { email, password, admin: true } })).ok()).toBeTruthy();
    const categories = await client.get("catalog/categories");
    const papad = (await categories.json()).find((row: { slug: string }) => row.slug === "aloo-papad");
    const product = await client.post("admin/records/products", { data: {
      name: "Gallery test snack", slug, description: "A two-photo gallery test.", ingredients: "Potatoes",
      storage: "Store in a cool, dry place.", categoryId: papad.id, published: true,
      images: [{ url: "/heritage-snacks.webp", alt: "First gallery view" }, { url: "/golden-potato-chips.webp", alt: "Second gallery view" }],
    } });
    expect(product.ok(), "Gallery fixture response " + product.status() + " " + await product.text()).toBeTruthy();
    await page.goto("/products/" + slug);
    const gallery = page.locator(".gallery-main");
    await expect(gallery.getByRole("img", { name: "First gallery view" })).toBeVisible();
    const second = page.getByRole("button", { name: "View image 2" });
    await second.click();
    await expect(second).toHaveAttribute("aria-pressed", "true");
    await expect(gallery.getByRole("img", { name: "Second gallery view" })).toBeVisible();
    await expect(gallery.getByRole("img", { name: "First gallery view" })).toBeHidden();
    await page.getByText("Storage & shelf life", { exact: true }).click();
    await expect(page.getByText("Store in a cool, dry place.")).toBeVisible();
  } finally {
    await client.dispose();
  }
});

test("owner records dialog closes with Escape and restores the create control", async ({ page }) => {
  const email = process.env.OWNER_EMAIL;
  const password = process.env.OWNER_PASSWORD;
  test.skip(!email || !password, "The disposable database needs its seeded owner.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(admin + "/products");
  await page.getByLabel("Administrator email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  const create = page.getByRole("button", { name: "Create record" });
  await create.click();
  const dialog = page.getByRole("dialog", { name: "Products" });
  await expect(dialog.getByRole("heading", { name: "New record" })).toBeVisible();
  expect(await dialog.evaluate(node => getComputedStyle(node).animationName)).toBe("none");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();
});
