import { test, expect } from "@playwright/test";

// The public chooser has six role cards. Owner Hub is management-only.
const VIEWPORTS = [
  { label: "mobile", width: 390, height: 844 },
  { label: "tablet", width: 820, height: 1180 },
  { label: "desktop", width: 1440, height: 900 },
];

for (const vp of VIEWPORTS) {
  test.describe(`/demo @ ${vp.label}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("has no horizontal page overflow", async ({ page }) => {
      await page.goto("/demo", { waitUntil: "networkidle" });
      const m = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
      }));
      expect(m.sw).toBeLessThanOrEqual(m.cw + 2);
    });

    test("centers six equal-width dashboard cards in aligned rows", async ({ page }) => {
      await page.goto("/demo", { waitUntil: "networkidle" });
      const section = page.locator("main section").filter({
        has: page.getByRole("heading", { name: "Choose a dashboard to preview" }),
      });
      const cards = section.getByRole("link");
      await expect(cards).toHaveCount(6);
      await page.evaluate(() => document.fonts.ready);
      const boxes = await cards.evaluateAll((items) => items.map((item) => {
        const { left, right, top, bottom, width } = item.getBoundingClientRect();
        return { left, right, top, bottom, width, path: item.getAttribute("href") };
      }));
      expect(boxes.map((box) => box.path)).toEqual([
        "/demo/student", "/demo/family", "/demo/educator",
        "/demo/school-admin", "/demo/district-admin", "/demo/partner",
      ]);
      const columns = vp.width === 390 ? 1 : vp.width === 820 ? 2 : 3;
      const viewport = await page.evaluate(() => document.documentElement.clientWidth);
      const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(2);
      for (const [i, box] of boxes.entries()) {
        const start = i - (i % columns);
        expect(box.width).toBeGreaterThan(0);
        near(box.width, boxes[0].width);
        near(box.top, boxes[start].top);
        near(box.bottom, boxes[start].bottom);
        near(box.left, boxes[i % columns].left);
        near(boxes[start].left, viewport - boxes[start + columns - 1].right);
        if (i > start) expect(box.left).toBeGreaterThan(boxes[i - 1].right);
        if (start > 0) expect(box.top).toBeGreaterThan(boxes[start - 1].bottom);
      }
    });
  });
}
