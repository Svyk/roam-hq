import { isBtAttrString, isTodoParentString } from "./query.js";

const STATUS_TAG_ONLY = /^\s*#\[\[task-status\/[^\]]+\]\]\s*$/;

// Resolve a Better Tasks classifier at operation time so load order and
// reloads cannot leave a stale reference.
function resolveClassifier(windowLike, classifyBlock) {
  if (typeof classifyBlock === "function") return { kind: "v2", classifyBlock };
  const namespace = windowLike?.betterTasks;
  if (typeof namespace?.v2?.classifyBlock === "function") {
    return { kind: "v2", classifyBlock: namespace.v2.classifyBlock };
  }
  if (typeof namespace?.v1?.classifyBlock === "function") {
    return { kind: "v1", classifyBlock: namespace.v1.classifyBlock };
  }
  return { kind: "absent", classifyBlock: null };
}

// "ordinary" = a TODO/DONE parent we may put an HQ:: child under.
// Fail closed: "owned" and "unknown" both refuse every write.
export async function classifyOwnership(block, { windowLike, classifyBlock } = {}) {
  const uid = block?.uid;
  const string = typeof block?.string === "string" ? block.string : "";
  if (typeof uid !== "string" || uid === "") return "unknown";

  if (isBtAttrString(string) || STATUS_TAG_ONLY.test(string)) return "owned";

  const provider = resolveClassifier(windowLike, classifyBlock);
  if (provider.kind === "absent") {
    return isTodoParentString(string) ? "ordinary" : "unknown";
  }
  if (provider.kind === "v1") return "unknown"; // v1 cannot certify ownership

  let classification;
  try {
    classification = await provider.classifyBlock(uid, { includeDescendants: true });
  } catch {
    return "unknown";
  }

  switch (classification?.kind) {
    case "task-owned":
      return "owned";
    case "task":
      // The replica marker hangs off the task parent itself; we never
      // rewrite the task string.
      return "ordinary";
    case "ordinary":
      if (classification.containsManagedTasks) return "owned"; // descendant-managed
      return isTodoParentString(string) ? "ordinary" : "unknown";
    default:
      return "unknown";
  }
}
