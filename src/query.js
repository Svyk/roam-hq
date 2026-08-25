// Pure helpers for HQ replica queries. No roamAlphaAPI I/O in the parsers.

export const HQ_MARKER_PREFIX = "HQ::";
export const TODO_MACRO = "{{[[TODO]]}}";
export const DONE_MACRO = "{{[[DONE]]}}";

const ROAM_UID_PATTERN = /^[A-Za-z0-9_-]{9}$/;

export function isHqChildString(value) {
  return typeof value === "string" && value.startsWith(HQ_MARKER_PREFIX);
}

export function isTodoParentString(value) {
  return typeof value === "string"
    && (value.startsWith(TODO_MACRO) || value.startsWith(DONE_MACRO));
}

export function isBtAttrString(value) {
  return typeof value === "string" && value.startsWith("BT_attr");
}

export function stripTaskMacros(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/^\s*\{\{\[\[(?:TODO|DONE)\]\]\}\}/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseDueFromChildren(childStrings) {
  if (!Array.isArray(childStrings)) return null;
  for (const child of childStrings) {
    if (typeof child !== "string" || !child.startsWith("BT_attrDue::")) continue;
    const due = child.slice("BT_attrDue::".length).trim();
    return due === "" ? null : due;
  }
  return null;
}

// Direct parent (:block/parent), not any ancestor (:block/parents).
export function hqChildQuery() {
  return `[:find ?uid ?string
 :where
 [?child :block/string ?childString]
 [(clojure.string/starts-with? ?childString "HQ::")]
 [?child :block/parent ?parent]
 [?parent :block/uid ?uid]
 [?parent :block/string ?string]]`;
}

// Rows are [uid, string] or [uid, string, childStrings].
export function parseHqQueryRows(rows) {
  if (!Array.isArray(rows)) return [];
  const items = [];
  const seen = new Set();
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [uid, string, childStrings] = row;
    if (typeof uid !== "string" || typeof string !== "string" || seen.has(uid)) continue;
    seen.add(uid);
    items.push({
      uid,
      name: stripTaskMacros(string),
      due: parseDueFromChildren(childStrings),
    });
  }
  return items;
}

export function unionReplicaUids(metadataUids, queryUids) {
  const union = [];
  const seen = new Set();
  for (const list of [metadataUids, queryUids]) {
    if (!Array.isArray(list)) continue;
    for (const uid of list) {
      if (typeof uid !== "string" || uid === "" || seen.has(uid)) continue;
      seen.add(uid);
      union.push(uid);
    }
  }
  return union;
}

function nodeString(node) {
  return node?.[":block/string"] ?? node?.string ?? null;
}

function nodeChildren(node) {
  const children = node?.[":block/children"] ?? node?.children;
  return Array.isArray(children) ? children : [];
}

// Uids from the roam/hq/metadata page. Requires a schema-version child so an
// unreadable layout falls back to empty instead of trusting junk.
export function parseMetadataUidList(pulledTree) {
  const children = nodeChildren(pulledTree);
  const hasSchemaVersion = children.some(
    (child) => (nodeString(child) || "").startsWith("schema-version"),
  );
  if (!hasSchemaVersion) return [];

  const uids = [];
  const push = (value) => {
    if (typeof value === "string" && ROAM_UID_PATTERN.test(value) && !uids.includes(value)) {
      uids.push(value);
    }
  };

  for (const child of children) {
    const string = nodeString(child) || "";
    if (string.startsWith("schema-version")) continue;
    if (/^uids?(?:-list)?\b/.test(string)) {
      for (const entry of nodeChildren(child)) push(nodeString(entry));
      continue;
    }
    push(string);
  }
  return uids;
}

// Optional thin wrappers around the live API.

export async function queryHqParentRows(dataApi) {
  if (typeof dataApi?.q !== "function") return [];
  return dataApi.q(hqChildQuery());
}

export async function pullMetadataPage(dataApi) {
  if (typeof dataApi?.pull !== "function") return null;
  return dataApi.pull(
    "[:block/uid {:block/children [:block/uid :block/string {:block/children [:block/uid :block/string]}]}]",
    [":node/title", "roam/hq/metadata"],
  );
}
