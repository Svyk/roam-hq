import assert from "node:assert/strict";
import test from "node:test";

import extension from "../src/extension.js";
import { COMMAND_LABELS } from "../src/commands.js";

function fakeExtensionApi() {
  const values = new Map();
  const calls = [];
  return {
    calls,
    settings: {
      canSet: true,
      get: (key) => values.get(key) ?? null,
      set: async (key, value) => { values.set(key, value); calls.push(["setting:set", key, value]); return null; },
      panel: {
        create: async (config) => { calls.push(["panel:create", config.tabTitle]); return null; },
      },
    },
    ui: {
      commandPalette: {
        addCommand: async ({ label }) => { calls.push(["command:add", label]); return null; },
        removeCommand: async ({ label }) => { calls.push(["command:remove", label]); return null; },
      },
    },
  };
}

test("extension exports the Roam lifecycle contract and survives repeated unload", async () => {
  assert.equal(typeof extension.onload, "function");
  assert.equal(typeof extension.onunload, "function");

  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: "test" } });
  assert.equal(typeof cleanup, "function");
  await cleanup();
  await extension.onunload();
  await extension.onunload();

  assert.equal(api.calls.filter(([name]) => name === "command:add").length, 3);
  assert.equal(api.calls.filter(([name]) => name === "command:remove").length, 3);
  assert.deepEqual(api.calls.slice(0, 3), [
    ["setting:set", "enabled", true],
    ["setting:set", "chip-label", "HQ"],
    ["panel:create", "HQ Replica"],
  ]);
});

test("a second load disposes the previous runtime before registering again", async () => {
  const firstApi = fakeExtensionApi();
  const secondApi = fakeExtensionApi();

  await extension.onload({ extensionAPI: firstApi, extension: { version: "one" } });
  const cleanup = await extension.onload({ extensionAPI: secondApi, extension: { version: "two" } });

  assert.equal(firstApi.calls.filter(([name]) => name === "command:remove").length, 3);
  assert.equal(secondApi.calls.filter(([name]) => name === "command:add").length, 3);
  await cleanup();
});

test("panel uses the HQ Replica tab title and registers the three HQ commands", async () => {
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: "test" } });

  const panelCall = api.calls.find(([name]) => name === "panel:create");
  assert.equal(panelCall[1], "HQ Replica");

  const labels = api.calls.filter(([name]) => name === "command:add").map(([, label]) => label);
  assert.deepEqual(labels, [COMMAND_LABELS.today, COMMAND_LABELS.insertMarker, COMMAND_LABELS.version]);
  assert.deepEqual(labels, ["HQ: today", "HQ: insert marker", "HQ: version"]);
  for (const label of labels) {
    assert.ok(!label.includes("Say hello"));
    assert.ok(!label.includes("Example Extension"));
  }
  await cleanup();
});

test("loading without roamAlphaAPI does not throw", async () => {
  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: "test" } });
  await cleanup();
});
