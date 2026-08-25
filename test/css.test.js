import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../src/extension.css", import.meta.url), "utf8");
const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

test("stylesheet never uses :has(", () => {
  assert.ok(!withoutComments.includes(":has("));
});

test("stylesheet never sets overflow: visible", () => {
  assert.doesNotMatch(withoutComments, /overflow\s*:\s*visible/);
});

test("every ruleset selector is scoped to .hq-root", () => {
  const rulesets = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  assert.ok(rulesets.length > 0);
  for (const [, selector] of rulesets) {
    for (const part of selector.split(",")) {
      assert.ok(
        part.trim().includes(".hq-root"),
        `unscoped selector: ${part.trim()}`,
      );
    }
  }
});

test("stylesheet does not override theme tokens", () => {
  assert.doesNotMatch(withoutComments, /--bc-/);
});
