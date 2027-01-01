import { expect, test } from "@playwright/test";

// The compiler can drop the space after an inline tag when the following JSX text holds an HTML entity
// (`<strong>X</strong> to it&apos;s` rendered "Xto"), so write `</strong>{" "}to`. This checks the rendered pages.

for (const path of ["/about", "/about/ladder", "/about/brownlow", "/about/fantasy", "/about/glossary", "/about/changelog", "/about/support"]) {
  test(`${path}: no word is glued to bold or linked text`, async ({ page }) => {
    await page.goto(path);
    const glued = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll("main strong, main b, main em, main a, main code")) {
        const next = el.nextSibling;
        const prev = el.previousSibling;
        const text = el.textContent ?? "";
        if (next?.nodeType === 3 && /^[A-Za-z0-9(]/.test(next.textContent ?? "") && /[A-Za-z0-9.)%]$/.test(text)) {
          out.push(`"${text}" + "${(next.textContent ?? "").slice(0, 15)}"`);
        }
        if (prev?.nodeType === 3 && /[A-Za-z0-9,;:)]$/.test(prev.textContent ?? "") && /^[A-Za-z0-9(+−]/.test(text)) {
          out.push(`"${(prev.textContent ?? "").slice(-15)}" + "${text}"`);
        }
      }
      return out;
    });
    expect(glued).toEqual([]);
  });
}
