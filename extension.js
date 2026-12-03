/* HQ Replica v0.1.0 | MIT | generated; edit src/ */

// src/lifecycle.js
function isPromiseLike(value) {
  return value != null && typeof value.then === "function";
}
async function callSafely(disposer) {
  const result = disposer();
  if (isPromiseLike(result)) await result;
}
function createLifecycle() {
  let disposed = false;
  const disposers = [];
  const add = (disposer) => {
    if (typeof disposer !== "function") throw new TypeError("A disposer must be a function");
    if (disposed) {
      void callSafely(disposer).catch((error) => console.error("[roam-hq] Late cleanup failed", error));
      return disposer;
    }
    disposers.push(disposer);
    return disposer;
  };
  return {
    get disposed() {
      return disposed;
    },
    add,
    async command(commandApi, config) {
      if (!commandApi?.addCommand || !commandApi?.removeCommand) {
        throw new TypeError("A command API with addCommand/removeCommand is required");
      }
      await commandApi.addCommand(config);
      add(() => commandApi.removeCommand({ label: config.label }));
    },
    event(target, type, listener, options) {
      target.addEventListener(type, listener, options);
      add(() => target.removeEventListener(type, listener, options));
      return listener;
    },
    interval(callback, delay, ...args) {
      const id = globalThis.setInterval(callback, delay, ...args);
      add(() => globalThis.clearInterval(id));
      return id;
    },
    timeout(callback, delay, ...args) {
      const id = globalThis.setTimeout(callback, delay, ...args);
      add(() => globalThis.clearTimeout(id));
      return id;
    },
    observer(observer, target, options) {
      observer.observe(target, options);
      add(() => observer.disconnect());
      return observer;
    },
    node(node, parent = globalThis.document?.body) {
      if (!parent) throw new Error("A parent node is required outside the browser");
      parent.append(node);
      add(() => node.remove());
      return node;
    },
    pullWatch(dataApi, pattern, entity, callback) {
      if (!dataApi?.addPullWatch || !dataApi?.removePullWatch) {
        throw new TypeError("A Roam data API with addPullWatch/removePullWatch is required");
      }
      dataApi.addPullWatch(pattern, entity, callback);
      add(() => dataApi.removePullWatch(pattern, entity, callback));
      return callback;
    },
    async settingsPanel(extensionAPI, config) {
      await extensionAPI.settings.panel.create(config);
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      const errors = [];
      for (const disposer of disposers.splice(0).reverse()) {
        try {
          await callSafely(disposer);
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length) throw new AggregateError(errors, "One or more extension cleanups failed");
    }
  };
}

// src/settings.js
var SETTING_IDS = Object.freeze({
  enabled: "enabled",
  chipLabel: "chip-label"
});
var SETTING_DEFAULTS = Object.freeze({
  enabled: true,
  chipLabel: "HQ"
});
async function initializeSettings(extensionAPI) {
  if (extensionAPI.settings.canSet === false) return;
  if (extensionAPI.settings.get(SETTING_IDS.enabled) == null) {
    await extensionAPI.settings.set(SETTING_IDS.enabled, SETTING_DEFAULTS.enabled);
  }
  if (extensionAPI.settings.get(SETTING_IDS.chipLabel) == null) {
    await extensionAPI.settings.set(SETTING_IDS.chipLabel, SETTING_DEFAULTS.chipLabel);
  }
}
function createSettingsPanel() {
  return {
    tabTitle: "HQ Replica",
    settings: [
      {
        id: SETTING_IDS.enabled,
        name: "Enabled",
        description: "Paint HQ chips on replica TODO blocks.",
        action: { type: "switch" }
      },
      {
        id: SETTING_IDS.chipLabel,
        name: "Chip label",
        description: "Text shown inside the replica chip.",
        action: { type: "input" }
      }
    ]
  };
}

// src/query.js
var HQ_MARKER_PREFIX = "HQ::";
var TODO_MACRO = "{{[[TODO]]}}";
var DONE_MACRO = "{{[[DONE]]}}";
var ROAM_UID_PATTERN = /^[A-Za-z0-9_-]{9}$/;
function isHqChildString(value) {
  return typeof value === "string" && value.startsWith(HQ_MARKER_PREFIX);
}
function isTodoParentString(value) {
  return typeof value === "string" && (value.startsWith(TODO_MACRO) || value.startsWith(DONE_MACRO));
}
function isBtAttrString(value) {
  return typeof value === "string" && value.startsWith("BT_attr");
}
function stripTaskMacros(value) {
  if (typeof value !== "string") return "";
  return value.replace(/^\s*\{\{\[\[(?:TODO|DONE)\]\]\}\}/, "").replace(/\s+/g, " ").trim();
}
function parseDueFromChildren(childStrings) {
  if (!Array.isArray(childStrings)) return null;
  for (const child of childStrings) {
    if (typeof child !== "string" || !child.startsWith("BT_attrDue::")) continue;
    const due = child.slice("BT_attrDue::".length).trim();
    return due === "" ? null : due;
  }
  return null;
}
function hqChildQuery() {
  return `[:find ?uid ?string
 :where
 [?child :block/string ?childString]
 [(clojure.string/starts-with? ?childString "HQ::")]
 [?child :block/parent ?parent]
 [?parent :block/uid ?uid]
 [?parent :block/string ?string]]`;
}
function parseHqQueryRows(rows) {
  if (!Array.isArray(rows)) return [];
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [uid, string, childStrings] = row;
    if (typeof uid !== "string" || typeof string !== "string" || seen.has(uid)) continue;
    seen.add(uid);
    items.push({
      uid,
      name: stripTaskMacros(string),
      due: parseDueFromChildren(childStrings)
    });
  }
  return items;
}
function unionReplicaUids(metadataUids, queryUids) {
  const union = [];
  const seen = /* @__PURE__ */ new Set();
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
function parseMetadataUidList(pulledTree) {
  const children = nodeChildren(pulledTree);
  const hasSchemaVersion = children.some(
    (child) => (nodeString(child) || "").startsWith("schema-version")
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
async function queryHqParentRows(dataApi) {
  if (typeof dataApi?.q !== "function") return [];
  return dataApi.q(hqChildQuery());
}
async function pullMetadataPage(dataApi) {
  if (typeof dataApi?.pull !== "function") return null;
  return dataApi.pull(
    "[:block/uid {:block/children [:block/uid :block/string {:block/children [:block/uid :block/string]}]}]",
    [":node/title", "roam/hq/metadata"]
  );
}

// src/ownership.js
var STATUS_TAG_ONLY = /^\s*#\[\[task-status\/[^\]]+\]\]\s*$/;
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
async function classifyOwnership(block, { windowLike, classifyBlock } = {}) {
  const uid = block?.uid;
  const string = typeof block?.string === "string" ? block.string : "";
  if (typeof uid !== "string" || uid === "") return "unknown";
  if (isBtAttrString(string) || STATUS_TAG_ONLY.test(string)) return "owned";
  const provider = resolveClassifier(windowLike, classifyBlock);
  if (provider.kind === "absent") {
    return isTodoParentString(string) ? "ordinary" : "unknown";
  }
  if (provider.kind === "v1") return "unknown";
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
      return "ordinary";
    case "ordinary":
      if (classification.containsManagedTasks) return "owned";
      return isTodoParentString(string) ? "ordinary" : "unknown";
    default:
      return "unknown";
  }
}

// src/commands.js
var COMMAND_LABELS = Object.freeze({
  today: "HQ: today",
  insertMarker: "HQ: insert marker",
  version: "HQ: version"
});
var TODAY_LIMIT = 20;
function notify(windowLike, message) {
  const izi = windowLike?.iziToast;
  if (typeof izi?.show === "function") {
    try {
      izi.show({ message });
      return;
    } catch {
    }
  }
  console.info(message);
}
async function showToday({ roamAlphaAPI, windowLike }) {
  const data = roamAlphaAPI?.data;
  if (typeof data?.q !== "function") return;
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
      }
    }
  }
  const summary = items.length === 0 ? "HQ: no replica tasks found" : `HQ replicas (${items.length}):
${items.map((item) => `- ${item.name}${item.due ? ` (due ${item.due})` : ""}`).join("\n")}`;
  console.info(summary);
  notify(windowLike, summary);
}
var inFlightMarkerUids = /* @__PURE__ */ new Map();
async function withMarkerUidLock(uid, roamAlphaAPI, fn) {
  const prev = inFlightMarkerUids.get(uid) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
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
async function insertHqMarkerForUid({ uid, roamAlphaAPI, windowLike, chip, userUid } = {}) {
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
        [":block/uid", cleanUid]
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
          ...typeof childUid === "string" ? { uid: childUid } : {},
          ...typeof userUid === "string" && userUid.trim() ? { "user-uid": userUid.trim() } : {}
        }
      });
    } catch {
      return { inserted: false, reason: "create-failed" };
    }
    void chip?.refreshIndex?.()?.catch?.(() => {
    });
    return { inserted: true, uid: childUid ?? null };
  });
}
async function insertHqMarker({ extensionAPI, roamAlphaAPI, windowLike, chip } = {}) {
  const focused = extensionAPI?.ui?.getFocusedBlock?.() ?? roamAlphaAPI?.ui?.getFocusedBlock?.();
  const uid = focused?.["block-uid"] ?? focused?.blockUid ?? null;
  if (typeof uid !== "string" || uid === "") return { inserted: false, reason: "no-focus" };
  return insertHqMarkerForUid({ uid, roamAlphaAPI, windowLike, chip });
}
function createCommands({ extensionAPI, roamAlphaAPI, chip, version = "0.1.0", windowLike } = {}) {
  return [
    {
      label: COMMAND_LABELS.today,
      callback: () => showToday({ roamAlphaAPI, windowLike })
    },
    {
      label: COMMAND_LABELS.insertMarker,
      callback: () => insertHqMarker({ extensionAPI, roamAlphaAPI, windowLike, chip })
    },
    {
      label: COMMAND_LABELS.version,
      callback: () => {
        const message = `roam-hq ${version}`;
        console.info(message);
        notify(windowLike, message);
      }
    }
  ];
}
async function installCommands({ extensionAPI, roamAlphaAPI, lifecycle, chip, version, windowLike }) {
  for (const command of createCommands({ extensionAPI, roamAlphaAPI, chip, version, windowLike })) {
    await lifecycle.command(extensionAPI.ui.commandPalette, command);
  }
}

// src/chip.js
var METADATA_PAGE_TITLE = "roam/hq/metadata";
var METADATA_WATCH_PATTERN = "[:block/uid {:block/children [:block/uid :block/string]}]";
var BLOCK_SELECTOR = ".roam-block[data-uid], .rm-block-ref[data-uid]";
var ECHO_LIMIT = 100;
function createChipController({ extensionAPI, roamAlphaAPI, lifecycle, windowLike } = {}) {
  const replicaUids = /* @__PURE__ */ new Set();
  const echoes = [];
  const chips = /* @__PURE__ */ new Set();
  let installed = false;
  const doc = windowLike?.document ?? (typeof document !== "undefined" ? document : void 0);
  function recordEcho(uid, string) {
    if (typeof uid !== "string" || uid === "" || typeof string !== "string") return;
    echoes.push({ uid, string });
    if (echoes.length > ECHO_LIMIT) echoes.splice(0, echoes.length - ECHO_LIMIT);
  }
  function consumeEcho(uid) {
    const index = echoes.findIndex((entry) => entry.uid === uid);
    if (index === -1) return false;
    echoes.splice(index, 1);
    return true;
  }
  function isEnabled() {
    return extensionAPI?.settings?.get?.(SETTING_IDS.enabled) !== false;
  }
  function chipLabel() {
    const value = extensionAPI?.settings?.get?.(SETTING_IDS.chipLabel);
    return typeof value === "string" && value !== "" ? value : SETTING_DEFAULTS.chipLabel;
  }
  async function refreshIndex() {
    const data = roamAlphaAPI?.data;
    if (typeof data?.q !== "function") return;
    let queryUids = [];
    try {
      const rows = await data.q(hqChildQuery());
      queryUids = (Array.isArray(rows) ? rows : []).map((row) => Array.isArray(row) ? row[0] : null).filter((uid) => typeof uid === "string" && uid !== "");
    } catch {
      queryUids = [];
    }
    let metadataUids = [];
    try {
      metadataUids = parseMetadataUidList(await pullMetadataPage(data));
    } catch {
      metadataUids = [];
    }
    replicaUids.clear();
    for (const uid of unionReplicaUids(metadataUids, queryUids)) replicaUids.add(uid);
  }
  function appendChip(blockElement, uid) {
    if (!isEnabled() || !doc) return;
    const host = blockElement.querySelector?.(".rm-block-main") ?? blockElement;
    if (typeof host?.append !== "function") return;
    if (host.querySelector?.(".hq-root")) return;
    const chip = doc.createElement("span");
    chip.className = "hq-root";
    chip.dataset.hqUid = uid;
    chip.textContent = chipLabel();
    host.append(chip);
    chips.add(chip);
  }
  function paintFromNode(node) {
    if (!isEnabled() || !node || node.nodeType !== 1) return;
    const elements = [];
    if (typeof node.matches === "function" && node.matches(BLOCK_SELECTOR)) elements.push(node);
    if (typeof node.querySelectorAll === "function") {
      elements.push(...node.querySelectorAll(BLOCK_SELECTOR));
    }
    for (const element of elements) {
      const uid = element.getAttribute("data-uid");
      if (typeof uid !== "string" || uid === "") continue;
      if (consumeEcho(uid)) continue;
      if (!replicaUids.has(uid)) continue;
      appendChip(element, uid);
    }
  }
  function handleMutations(mutations) {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) paintFromNode(node);
    }
  }
  function paintExisting() {
    if (typeof doc?.querySelectorAll !== "function") return;
    for (const element of doc.querySelectorAll(BLOCK_SELECTOR)) paintFromNode(element);
  }
  function install() {
    if (installed) return;
    if (!doc?.body || !roamAlphaAPI?.data) return;
    const ObserverCtor = windowLike?.MutationObserver ?? globalThis.MutationObserver;
    if (typeof ObserverCtor !== "function") return;
    installed = true;
    void refreshIndex().then(paintExisting, () => {
    });
    const observer = new ObserverCtor(handleMutations);
    lifecycle.observer(observer, doc.body, { childList: true, subtree: true });
    lifecycle.add(() => {
      for (const chip of chips) chip.remove?.();
      chips.clear();
      installed = false;
    });
    if (typeof roamAlphaAPI.data.addPullWatch === "function" && typeof roamAlphaAPI.data.pull === "function") {
      void roamAlphaAPI.data.pull("[:block/uid]", [":node/title", METADATA_PAGE_TITLE]).then((page) => {
        if (!page?.[":block/uid"]) return;
        lifecycle.pullWatch(
          roamAlphaAPI.data,
          METADATA_WATCH_PATTERN,
          [":node/title", METADATA_PAGE_TITLE],
          () => {
            void refreshIndex().catch(() => {
            });
          }
        );
      }).catch(() => {
      });
    }
  }
  return {
    install,
    refreshIndex,
    recordEcho,
    get replicaUids() {
      return replicaUids;
    }
  };
}

// src/extension-tools.js
var EXTENSION_TOOLS_KEY = "roam-hq";
function clampLimit(raw, fallback = 50, max = 200) {
  if (!Number.isInteger(raw)) return fallback;
  return Math.max(1, Math.min(max, raw));
}
function createHqExtensionTools({ roamAlphaAPI, windowLike, chip, version = "0.1.0" } = {}) {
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
      "which HQ replica tasks are still open"
    ],
    tools: [
      {
        name: "hq_list_replicas",
        readOnly: true,
        description: "List Roam TODO/DONE tasks carrying an HQ replica marker (combining child queries and roam/hq/metadata), including status and due date.",
        parameters: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 200, description: "Max replica tasks to return (default 50)." }
          },
          additionalProperties: false
        },
        async execute({ limit } = {}) {
          const data = roamAlphaAPI?.data;
          if (typeof data?.q !== "function") {
            return { ok: false, error: "Roam data API unavailable." };
          }
          const cap = clampLimit(limit, 50, 200);
          const rows = await queryHqParentRows(data) || [];
          const byUidString = /* @__PURE__ */ new Map();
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
                  [":block/uid", uid]
                );
                if (typeof pulled?.[":block/string"] === "string") {
                  blockString = pulled[":block/string"];
                }
                const childStrings = (pulled?.[":block/children"] ?? []).map((child) => child?.[":block/string"]);
                due = parseDueFromChildren(childStrings);
              } catch {
              }
            }
            if (!isTodoParentString(blockString)) continue;
            replicas.push({
              uid,
              status: blockString.startsWith(DONE_MACRO) ? "DONE" : "TODO",
              name: stripTaskMacros(blockString),
              due
            });
          }
          const slice = replicas.slice(0, cap);
          return {
            ok: true,
            replicas: slice,
            count: slice.length,
            total: replicas.length,
            truncated: replicas.length > slice.length
          };
        }
      },
      {
        name: "hq_mark_replica",
        description: "Append a bare HQ marker child block under an existing ordinary TODO/DONE block by uid. Refuses plain blocks, BT_attr*, non-ordinary blocks, and already-marked tasks.",
        parameters: {
          type: "object",
          required: ["uid"],
          properties: {
            uid: { type: "string", minLength: 1, description: "Block uid of an existing TODO/DONE task." }
          },
          additionalProperties: false
        },
        async execute({ uid } = {}, context) {
          const userUid = typeof context?.tokenUserUid === "string" && context.tokenUserUid.trim() ? context.tokenUserUid.trim() : void 0;
          return insertHqMarkerForUid({ uid, roamAlphaAPI, windowLike, chip, userUid });
        }
      }
    ]
  };
}
function installHqExtensionTools(win, registration) {
  if (!win) return () => {
  };
  const registry = win.RoamExtensionTools = win.RoamExtensionTools || {};
  registry[EXTENSION_TOOLS_KEY] = registration;
  return () => {
    if (win.RoamExtensionTools?.[EXTENSION_TOOLS_KEY] === registration) {
      delete win.RoamExtensionTools[EXTENSION_TOOLS_KEY];
    }
  };
}

// src/extension.js
var activeLifecycle = null;
async function onload({ extensionAPI, extension }) {
  if (!extensionAPI) throw new TypeError("Roam did not provide extensionAPI");
  if (activeLifecycle) await activeLifecycle.dispose();
  const lifecycle = createLifecycle();
  activeLifecycle = lifecycle;
  const version = extension?.version || "0.1.0";
  const windowLike = typeof window !== "undefined" ? window : void 0;
  const roamAlphaAPI = windowLike?.roamAlphaAPI;
  try {
    await initializeSettings(extensionAPI);
    if (lifecycle.disposed) return async () => {
    };
    await lifecycle.settingsPanel(extensionAPI, createSettingsPanel());
    if (lifecycle.disposed) return async () => {
    };
    const chip = createChipController({ extensionAPI, roamAlphaAPI, lifecycle, windowLike });
    await installCommands({ extensionAPI, roamAlphaAPI, lifecycle, chip, version, windowLike });
    if (lifecycle.disposed) return async () => {
    };
    if (windowLike) {
      lifecycle.add(
        installHqExtensionTools(
          windowLike,
          createHqExtensionTools({ roamAlphaAPI, windowLike, chip, version })
        )
      );
    }
    chip.install();
    console.info(`[roam-hq] Loaded v${version}`);
  } catch (error) {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose().catch((cleanupError) => console.error(cleanupError));
    throw error;
  }
  return async () => {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose();
  };
}
async function onunload() {
  const lifecycle = activeLifecycle;
  activeLifecycle = null;
  if (lifecycle) await lifecycle.dispose();
  console.info("[roam-hq] Unloaded");
}
var extension_default = { onload, onunload };
export {
  extension_default as default,
  onload,
  onunload
};
