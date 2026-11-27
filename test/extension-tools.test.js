import assert from "node:assert/strict";
import test from "node:test";

import {
  createHqExtensionTools,
  EXTENSION_TOOLS_KEY,
  installHqExtensionTools,
} from "../src/extension-tools.js";

test("HQ Replica extension tools list replicas and mark ordinary TODOs with user-uid attribution", async () => {
  const created = [];
  const roamAlphaAPI = {
    util: { generateUID: () => "hq-child-1" },
    data: {
      q: async () => [["t1", "{{[[TODO]]}} Ship hub"]],
      pull: async (_pattern, entity) => {
        if (entity[1] === "t1") {
          return {
            ":block/string": "{{[[TODO]]}} Ship hub",
            ":block/children": [{ ":block/string": "BT_attrDue:: [[November 26th, 2026]]" }],
          };
        }
        if (entity[1] === "plain-1") {
          return { ":block/string": "Not a task", ":block/children": [] };
        }
        return null;
      },
      block: {
        create: async (arg) => { created.push(arg); },
      },
    },
  };

  const reg = createHqExtensionTools({ roamAlphaAPI, windowLike: {} });
  const tools = Object.fromEntries(reg.tools.map((t) => [t.name, t]));
  assert.equal(tools.hq_list_replicas.readOnly, true);
  assert.equal(Boolean(tools.hq_mark_replica.readOnly), false);

  const listed = await tools.hq_list_replicas.execute({});
  assert.equal(listed.ok, true);
  assert.equal(listed.replicas[0].status, "TODO");
  assert.equal(listed.replicas[0].due, "[[November 26th, 2026]]");

  const refusedPlain = await tools.hq_mark_replica.execute({ uid: "plain-1" });
  assert.equal(refusedPlain.inserted, false);
  assert.equal(refusedPlain.reason, "ownership-unknown");

  const marked = await tools.hq_mark_replica.execute({ uid: "t1" }, { tokenUserUid: "ai-u1" });
  assert.equal(marked.inserted, true);
  assert.equal(created[0].location.order, "last");
  assert.equal(created[0].block.string, "HQ::");
  assert.equal(created[0].block["user-uid"], "ai-u1");

  const win = {};
  const remove = installHqExtensionTools(win, reg);
  assert.equal(win.RoamExtensionTools[EXTENSION_TOOLS_KEY], reg);
  remove();
  assert.equal(win.RoamExtensionTools[EXTENSION_TOOLS_KEY], undefined);
});
