import { SETTING_DEFAULTS, SETTING_IDS } from "./settings.js";
import { hqChildQuery, parseMetadataUidList, pullMetadataPage, unionReplicaUids } from "./query.js";

const METADATA_PAGE_TITLE = "roam/hq/metadata";
const METADATA_WATCH_PATTERN = "[:block/uid {:block/children [:block/uid :block/string]}]";
const BLOCK_SELECTOR = ".roam-block[data-uid], .rm-block-ref[data-uid]";
const ECHO_LIMIT = 100;

// Replica UID index = union of the roam/hq/metadata uid list and the parents
// of HQ:: children. Painting is a synchronous Set check against that index;
// discovery is a MutationObserver over added nodes only.
export function createChipController({ extensionAPI, roamAlphaAPI, lifecycle, windowLike } = {}) {
  const replicaUids = new Set();
  const echoes = [];
  const chips = new Set();
  let installed = false;

  const doc = windowLike?.document ?? (typeof document !== "undefined" ? document : undefined);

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
      queryUids = (Array.isArray(rows) ? rows : [])
        .map((row) => (Array.isArray(row) ? row[0] : null))
        .filter((uid) => typeof uid === "string" && uid !== "");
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
    if (host.querySelector?.(".hq-root")) return; // never duplicate a chip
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
      if (consumeEcho(uid)) continue; // our own structural write replayed back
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
    if (!doc?.body || !roamAlphaAPI?.data) return; // unit tests: commands only
    const ObserverCtor = windowLike?.MutationObserver ?? globalThis.MutationObserver;
    if (typeof ObserverCtor !== "function") return;
    installed = true;

    void refreshIndex().then(paintExisting, () => {});

    const observer = new ObserverCtor(handleMutations);
    lifecycle.observer(observer, doc.body, { childList: true, subtree: true });
    lifecycle.add(() => {
      for (const chip of chips) chip.remove?.();
      chips.clear();
      installed = false;
    });

    if (typeof roamAlphaAPI.data.addPullWatch === "function"
      && typeof roamAlphaAPI.data.pull === "function") {
      void roamAlphaAPI.data
        .pull("[:block/uid]", [":node/title", METADATA_PAGE_TITLE])
        .then((page) => {
          if (!page?.[":block/uid"]) return;
          lifecycle.pullWatch(
            roamAlphaAPI.data,
            METADATA_WATCH_PATTERN,
            [":node/title", METADATA_PAGE_TITLE],
            () => { void refreshIndex().catch(() => {}); },
          );
        })
        .catch(() => {});
    }
  }

  return {
    install,
    refreshIndex,
    recordEcho,
    get replicaUids() {
      return replicaUids;
    },
  };
}
