import { insertHqMarkerForUid } from "./commands.js";
import {
  DONE_MACRO,
  isTodoParentString,
  parseDueFromChildren,
  parseMetadataUidList,
  pullMetadataPage,
  queryHqParentRows,
  stripTaskMacros,
  unionReplicaUids,
} from "./query.js";

export const EXTENSION_TOOLS_KEY = "roam-hq";

function clampLimit(raw, fallback = 50, max = 200) {
  if (!Number.isInteger(raw)) return fallback;
  return Math.max(1, Math.min(max, raw));
}

export function createHqExtensionTools({ roamAlphaAPI, windowLike, chip, version = "0.1.0" } = {}) {
  return {
    name: "HQ Replica",
    version,
    description: "Finds Roam TODO/DONE tasks marked as HQ for Action replicas and adds the HQ:: marker to an existing task.",
    group: "Tasks",
    guide: "A replica is a {{[[TODO]]}} or {{[[DONE]]}} block with a bare `HQ::` child block; replica uids can also be listed on the roam/hq/metadata page. Call hq_list_replicas first: it returns each replica's uid, TODO/DONE status, name and BT_attrDue due date. To mark a task as a replica, call hq_mark_replica with the task block's uid; it appends the `HQ::` child and refuses plain blocks, BT_attr* blocks, Better Tasks-owned or ambiguous blocks, and tasks already marked. Never type `HQ::` children or edit roam/hq/metadata by hand. These tools do not sync with HQ, complete tasks or change due dates; use the task tools for that. No tool removes a marker.",
    keywords: ["hq", "replica", "replicas", "mirror", "mirrored", "hq for action", "sync", "hq marker", "replica tasks"],
    examples: [
      "which tasks are mirrored to HQ",
      "list my HQ replicas",
      "mark this task as an HQ replica",
      "add the HQ marker to this TODO",
      "which HQ replica tasks are still open",
    ],
    tools: [
      {
        name: "hq_list_replicas",
        readOnly: true,
        description: "List Roam TODO/DONE tasks carrying an HQ replica marker (combining child queries and roam/hq/metadata), including status and due date.",
        parameters: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 200, description: "Max replica tasks to return (default 50)." },
          },
          additionalProperties: false,
        },
        async execute({ limit } = {}) {
          const data = roamAlphaAPI?.data;
          if (typeof data?.q !== "function") {
            return { ok: false, error: "Roam data API unavailable." };
          }
          const cap = clampLimit(limit, 50, 200);
          const rows = (await queryHqParentRows(data)) || [];
          const byUidString = new Map();
          const queryUids = [];
          for (const row of rows) {
            if (!Array.isArray(row)) continue;
            const [uid, str] = row;
            if (typeof uid !== "string" || typeof str !== "string") continue;
            if (!byUidString.has(uid)) {
              byUidString.set(uid, str);
              queryUids.push(uid);
            }
          }
          let metaUids = [];
          try {
            const metaTree = await pullMetadataPage(data);
            metaUids = parseMetadataUidList(metaTree);
          } catch {
            metaUids = [];
          }
          const allUids = unionReplicaUids(queryUids, metaUids);
          const replicas = [];
          for (const uid of allUids) {
            let blockString = byUidString.get(uid) ?? null;
            let due = null;
            if (typeof data.pull === "function") {
              try {
                const pulled = await data.pull(
                  "[:block/string {:block/children [:block/string]}]",
                  [":block/uid", uid],
                );
                if (typeof pulled?.[":block/string"] === "string") {
                  blockString = pulled[":block/string"];
                }
                const childStrings = (pulled?.[":block/children"] ?? []).map((child) => child?.[":block/string"]);
                due = parseDueFromChildren(childStrings);
              } catch {
                // Keep query string / null due.
              }
            }
            if (!isTodoParentString(blockString)) continue;
            replicas.push({
              uid,
              status: blockString.startsWith(DONE_MACRO) ? "DONE" : "TODO",
              name: stripTaskMacros(blockString),
              due,
            });
          }
          const slice = replicas.slice(0, cap);
          return {
            ok: true,
            replicas: slice,
            count: slice.length,
            total: replicas.length,
            truncated: replicas.length > slice.length,
          };
        },
      },
      {
        name: "hq_mark_replica",
        description: "Append a bare HQ marker child block under an existing ordinary TODO/DONE block by uid. Refuses plain blocks, BT_attr*, non-ordinary blocks, and already-marked tasks.",
        parameters: {
          type: "object",
          required: ["uid"],
          properties: {
            uid: { type: "string", minLength: 1, description: "Block uid of an existing TODO/DONE task." },
          },
          additionalProperties: false,
        },
        async execute({ uid } = {}, context) {
          const userUid = typeof context?.tokenUserUid === "string" && context.tokenUserUid.trim()
            ? context.tokenUserUid.trim()
            : undefined;
          return insertHqMarkerForUid({ uid, roamAlphaAPI, windowLike, chip, userUid });
        },
      },
    ],
  };
}

export function installHqExtensionTools(win, registration) {
  if (!win) return () => {};
  const registry = (win.RoamExtensionTools = win.RoamExtensionTools || {});
  registry[EXTENSION_TOOLS_KEY] = registration;
  return () => {
    if (win.RoamExtensionTools?.[EXTENSION_TOOLS_KEY] === registration) {
      delete win.RoamExtensionTools[EXTENSION_TOOLS_KEY];
    }
  };
}
