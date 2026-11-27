import assert from "node:assert/strict";
import test from "node:test";

import { COMMAND_LABELS, createCommands, insertHqMarker } from "../src/commands.js";

function fakeRoam({ string, children = [] } = {}) {
  const createCalls = [];
  const roamAlphaAPI = {
    data: {
      pull: async () => ({
        ":block/string": string,
        ":block/children": children.map((childString) => ({ ":block/string": childString })),
      }),
      block: {
        create: async (payload) => { createCalls.push(payload); return null; },
      },
      q: async () => [],
    },
    util: { generateUID: () => "zzz999yyy" },
  };
  return { roamAlphaAPI, createCalls };
}

function fakeExtensionApi(uid) {
  return {
    settings: { get: () => null },
    ui: { getFocusedBlock: () => ({ "block-uid": uid }) },
  };
}

test("insert marker refuses a BT_attr block without writing", async () => {
  const { roamAlphaAPI, createCalls } = fakeRoam({ string: "BT_attrProject:: [[P]]" });
  const result = await insertHqMarker({
    extensionAPI: fakeExtensionApi("attr123xxx"),
    roamAlphaAPI,
    windowLike: {},
  });
  assert.equal(result.inserted, false);
  assert.equal(result.reason, "bt-attr-owned");
  assert.equal(createCalls.length, 0);
});

test("insert marker refuses a plain block when Better Tasks is absent", async () => {
  const { roamAlphaAPI, createCalls } = fakeRoam({ string: "random notes" });
  const result = await insertHqMarker({
    extensionAPI: fakeExtensionApi("note123xxx"),
    roamAlphaAPI,
    windowLike: {},
  });
  assert.equal(result.inserted, false);
  assert.equal(createCalls.length, 0);
});

test("insert marker appends a bare HQ:: child under a TODO parent", async () => {
  const { roamAlphaAPI, createCalls } = fakeRoam({
    string: "{{[[TODO]]}} write the replica",
    children: ["some child"],
  });
  const echoes = [];
  const chip = { recordEcho: (uid, string) => echoes.push([uid, string]), refreshIndex: async () => {} };
  const result = await insertHqMarker({
    extensionAPI: fakeExtensionApi("todo123xxx"),
    roamAlphaAPI,
    windowLike: {},
    chip,
  });
  assert.equal(result.inserted, true);
  assert.equal(createCalls.length, 1);
  assert.deepEqual(createCalls[0], {
    location: { "parent-uid": "todo123xxx", order: "last" },
    block: { string: "HQ::", uid: "zzz999yyy" },
  });
  assert.ok(echoes.length >= 1);
  assert.deepEqual(echoes[0], ["zzz999yyy", "HQ::"]);
});

test("insert marker is a no-op when an HQ:: child already exists", async () => {
  const { roamAlphaAPI, createCalls } = fakeRoam({
    string: "{{[[TODO]]}} already marked",
    children: ["HQ::"],
  });
  const result = await insertHqMarker({
    extensionAPI: fakeExtensionApi("todo456xxx"),
    roamAlphaAPI,
    windowLike: {},
  });
  assert.equal(result.inserted, false);
  assert.equal(result.reason, "already-marked");
  assert.equal(createCalls.length, 0);
});

test("insert marker fails closed without a focused block", async () => {
  const { roamAlphaAPI, createCalls } = fakeRoam({ string: "{{[[TODO]]}} x" });
  const result = await insertHqMarker({
    extensionAPI: { ui: { getFocusedBlock: () => null } },
    roamAlphaAPI,
    windowLike: {},
  });
  assert.equal(result.inserted, false);
  assert.equal(result.reason, "no-focus");
  assert.equal(createCalls.length, 0);
});

test("command labels are exactly the three HQ commands", () => {
  const commands = createCommands({ extensionAPI: {}, roamAlphaAPI: undefined, windowLike: {} });
  assert.deepEqual(
    commands.map((command) => command.label),
    [COMMAND_LABELS.today, COMMAND_LABELS.insertMarker, COMMAND_LABELS.version],
  );
  assert.deepEqual(
    commands.map((command) => command.label),
    ["HQ: today", "HQ: insert marker", "HQ: version"],
  );
});

test("HQ: today no-ops without a roam data API", async () => {
  const commands = createCommands({ extensionAPI: {}, roamAlphaAPI: undefined, windowLike: {} });
  const today = commands.find((command) => command.label === COMMAND_LABELS.today);
  await today.callback(); // must not throw
});
