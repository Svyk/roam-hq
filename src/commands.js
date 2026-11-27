import { classifyOwnership } from "./ownership.js";
import {
  HQ_MARKER_PREFIX,
  hqChildQuery,
  isBtAttrString,
  isHqChildString,
  isTodoParentString,
  parseDueFromChildren,
  parseHqQueryRows,
} from "./query.js";

export const COMMAND_LABELS = Object.freeze({
  today: "HQ: today",
  insertMarker: "HQ: insert marker",
  version: "HQ: version",
});

const TODAY_LIMIT = 20;

function notify(windowLike, message) {
  const izi = windowLike?.iziToast;
  if (typeof izi?.show === "function") {
    try {
      izi.show({ message });
      return;
    } catch {
      // fall through to console
    }
  }
  console.info(message);
}

async function showToday({ roamAlphaAPI, windowLike }) {
  const data = roamAlphaAPI?.data;
  if (typeof data?.q !== "function") return; // no roam data API: no-op, no network

  let rows;
  try {
    rows = await data.q(hqChildQuery());
  } catch {
    return;
  }
  const items = parseHqQueryRows(rows).slice(0, TODAY_LIMIT);

  if (typeof data.pull === "function") {
    for (const item of items) {
      try {
        const pulled = await data.pull("[{:block/children [:block/string]}]", [":block/uid", item.uid]);
        const childStrings = (pulled?.[":block/children"] ?? []).map((child) => child?.[":block/string"]);
        item.due = parseDueFromChildren(childStrings);
      } catch {
        // keep null due
      }
    }
  }

  const summary = items.length === 0
    ? "HQ: no replica tasks found"
    : `HQ replicas (${items.length}):\n${items
      .map((item) => `- ${item.name}${item.due ? ` (due ${item.due})` : ""}`)
      .join("\n")}`;
  console.info(summary);
  notify(windowLike, summary);
}

const inFlightMarkerUids = new Map();

async function withMarkerUidLock(uid, roamAlphaAPI, fn) {
  const prev = inFlightMarkerUids.get(uid) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  const chained = prev.then(() => current);
  inFlightMarkerUids.set(uid, chained);
  await prev;
  try {
    const locks = globalThis.navigator?.locks;
    if (typeof locks?.request === "function") {
      const graph = roamAlphaAPI?.graph?.name || "default";
      return await locks.request(`roam-hq:mark:${graph}:${uid}`, async () => await fn());
    }
    return await fn();
  } finally {
    release();
    if (inFlightMarkerUids.get(uid) === chained) {
      inFlightMarkerUids.delete(uid);
    }
  }
}

// The only write v1 performs: a bare "HQ::" child under a TODO/DONE parent.
// Fail closed on any doubt. Never writes TODO/DONE, BT_attr*, or #[[task-status/.
export async function insertHqMarkerForUid({ uid, roamAlphaAPI, windowLike, chip, userUid } = {}) {
  const cleanUid = typeof uid === "string" ? uid.trim() : "";
  if (!cleanUid) return { inserted: false, reason: "missing-uid" };

  const data = roamAlphaAPI?.data;
  if (typeof data?.pull !== "function" || typeof data?.block?.create !== "function") {
    return { inserted: false, reason: "roam-data-unavailable" };
  }

  return withMarkerUidLock(cleanUid, roamAlphaAPI, async () => {
    let pulled;
    try {
      pulled = await data.pull(
        "[:block/string {:block/children [:block/string]}]",
        [":block/uid", cleanUid],
      );
    } catch {
      return { inserted: false, reason: "pull-failed" };
    }
    const string = pulled?.[":block/string"];
    if (typeof string !== "string") return { inserted: false, reason: "unknown-block" };
    if (isBtAttrString(string)) return { inserted: false, reason: "bt-attr-owned" };

    const ownership = await classifyOwnership({ uid: cleanUid, string }, { windowLike });
    if (ownership !== "ordinary") return { inserted: false, reason: `ownership-${ownership}` };
    if (!isTodoParentString(string)) return { inserted: false, reason: "not-task-parent" };

    const children = Array.isArray(pulled?.[":block/children"]) ? pulled[":block/children"] : [];
    const childStrings = children.map((child) => child?.[":block/string"]);
    if (childStrings.some(isHqChildString)) return { inserted: false, reason: "already-marked" };

    const childUid = roamAlphaAPI?.util?.generateUID?.();
    if (typeof childUid === "string") chip?.recordEcho(childUid, HQ_MARKER_PREFIX);
    try {
      await data.block.create({
        location: { "parent-uid": cleanUid, order: "last" },
        block: {
          string: HQ_MARKER_PREFIX,
          ...(typeof childUid === "string" ? { uid: childUid } : {}),
          ...(typeof userUid === "string" && userUid.trim() ? { "user-uid": userUid.trim() } : {}),
        },
      });
    } catch {
      return { inserted: false, reason: "create-failed" };
    }
    void chip?.refreshIndex?.()?.catch?.(() => {});
    return { inserted: true, uid: childUid ?? null };
  });
}

export async function insertHqMarker({ extensionAPI, roamAlphaAPI, windowLike, chip } = {}) {
  const focused = extensionAPI?.ui?.getFocusedBlock?.() ?? roamAlphaAPI?.ui?.getFocusedBlock?.();
  const uid = focused?.["block-uid"] ?? focused?.blockUid ?? null;
  if (typeof uid !== "string" || uid === "") return { inserted: false, reason: "no-focus" };
  return insertHqMarkerForUid({ uid, roamAlphaAPI, windowLike, chip });
}

export function createCommands({ extensionAPI, roamAlphaAPI, chip, version = "0.1.0", windowLike } = {}) {
  return [
    {
      label: COMMAND_LABELS.today,
      callback: () => showToday({ roamAlphaAPI, windowLike }),
    },
    {
      label: COMMAND_LABELS.insertMarker,
      callback: () => insertHqMarker({ extensionAPI, roamAlphaAPI, windowLike, chip }),
    },
    {
      label: COMMAND_LABELS.version,
      callback: () => {
        const message = `roam-hq ${version}`;
        console.info(message);
        notify(windowLike, message);
      },
    },
  ];
}

export async function installCommands({ extensionAPI, roamAlphaAPI, lifecycle, chip, version, windowLike }) {
  for (const command of createCommands({ extensionAPI, roamAlphaAPI, chip, version, windowLike })) {
    await lifecycle.command(extensionAPI.ui.commandPalette, command);
  }
}
