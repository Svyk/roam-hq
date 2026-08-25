import assert from "node:assert/strict";
import test from "node:test";

import { classifyOwnership } from "../src/ownership.js";

const UID = "abc123def";

test("BT_attr* blocks are owned without consulting Better Tasks", async () => {
  assert.equal(
    await classifyOwnership({ uid: UID, string: "BT_attrDue:: [[August 25th, 2026]]" }),
    "owned",
  );
  assert.equal(
    await classifyOwnership({ uid: UID, string: "#[[task-status/Active]]" }),
    "owned",
  );
  assert.equal(
    await classifyOwnership({ uid: UID, string: "  #[[task-status/Waiting]]  " }),
    "owned",
  );
});

test("a throwing classifier fails closed to unknown", async () => {
  const classifyBlock = async () => { throw new Error("bt exploded"); };
  assert.equal(
    await classifyOwnership({ uid: UID, string: "{{[[TODO]]}} task" }, { classifyBlock }),
    "unknown",
  );
});

test("v1-only Better Tasks is unknown", async () => {
  const windowLike = { betterTasks: { v1: { classifyBlock: async () => ({ kind: "task" }) } } };
  assert.equal(
    await classifyOwnership({ uid: UID, string: "{{[[TODO]]}} task" }, { windowLike }),
    "unknown",
  );
});

test("task-owned and descendant-managed classifications are owned", async () => {
  assert.equal(
    await classifyOwnership(
      { uid: UID, string: "activity log" },
      { classifyBlock: async () => ({ kind: "task-owned" }) },
    ),
    "owned",
  );
  assert.equal(
    await classifyOwnership(
      { uid: UID, string: "plain container" },
      { classifyBlock: async () => ({ kind: "ordinary", containsManagedTasks: true }) },
    ),
    "owned",
  );
});

test("unknown classification results stay unknown", async () => {
  assert.equal(
    await classifyOwnership(
      { uid: UID, string: "{{[[TODO]]}} task" },
      { classifyBlock: async () => ({ kind: "unknown" }) },
    ),
    "unknown",
  );
  assert.equal(
    await classifyOwnership(
      { uid: UID, string: "{{[[TODO]]}} task" },
      { classifyBlock: async () => null },
    ),
    "unknown",
  );
});

test("v2 ordinary and task classifications allow TODO/DONE parents", async () => {
  assert.equal(
    await classifyOwnership(
      { uid: UID, string: "{{[[TODO]]}} ordinary task" },
      { classifyBlock: async () => ({ kind: "ordinary", containsManagedTasks: false }) },
    ),
    "ordinary",
  );
  assert.equal(
    await classifyOwnership(
      { uid: UID, string: "{{[[DONE]]}} managed task" },
      { classifyBlock: async () => ({ kind: "task", containsManagedTasks: false }) },
    ),
    "ordinary",
  );
  assert.equal(
    await classifyOwnership(
      { uid: UID, string: "plain text block" },
      { classifyBlock: async () => ({ kind: "ordinary", containsManagedTasks: false }) },
    ),
    "unknown",
  );
});

test("without Better Tasks only TODO/DONE strings are ordinary", async () => {
  assert.equal(
    await classifyOwnership({ uid: UID, string: "{{[[TODO]]}} no bt installed" }),
    "ordinary",
  );
  assert.equal(
    await classifyOwnership({ uid: UID, string: "just some notes" }),
    "unknown",
  );
});

test("a missing uid is unknown", async () => {
  assert.equal(await classifyOwnership({ string: "{{[[TODO]]}} task" }), "unknown");
  assert.equal(await classifyOwnership(null), "unknown");
});
