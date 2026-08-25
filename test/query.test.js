import assert from "node:assert/strict";
import test from "node:test";

import {
  hqChildQuery,
  isBtAttrString,
  isHqChildString,
  isTodoParentString,
  parseDueFromChildren,
  parseHqQueryRows,
  parseMetadataUidList,
  stripTaskMacros,
  unionReplicaUids,
} from "../src/query.js";

test("isHqChildString matches only the HQ:: prefix", () => {
  assert.equal(isHqChildString("HQ::"), true);
  assert.equal(isHqChildString("HQ:: something"), true);
  assert.equal(isHqChildString(" HQ::"), false);
  assert.equal(isHqChildString("BT_attrDue:: [[August 25th, 2026]]"), false);
  assert.equal(isHqChildString(null), false);
});

test("isTodoParentString and isBtAttrString classify block strings", () => {
  assert.equal(isTodoParentString("{{[[TODO]]}} write tests"), true);
  assert.equal(isTodoParentString("{{[[DONE]]}} shipped"), true);
  assert.equal(isTodoParentString("plain text"), false);
  assert.equal(isBtAttrString("BT_attrProject:: [[P]]"), true);
  assert.equal(isBtAttrString("HQ::"), false);
});

test("stripTaskMacros removes the leading macro and collapses space", () => {
  assert.equal(stripTaskMacros("{{[[TODO]]}} write   tests"), "write tests");
  assert.equal(stripTaskMacros("{{[[DONE]]}} shipped"), "shipped");
  assert.equal(stripTaskMacros("no macro here"), "no macro here");
  assert.equal(stripTaskMacros(""), "");
});

test("parseDueFromChildren reads the first BT_attrDue:: child", () => {
  assert.equal(
    parseDueFromChildren(["HQ::", "BT_attrDue:: [[August 25th, 2026]]"]),
    "[[August 25th, 2026]]",
  );
  assert.equal(parseDueFromChildren(["HQ::"]), null);
  assert.equal(parseDueFromChildren(["BT_attrDue::   "]), null);
  assert.equal(parseDueFromChildren(null), null);
});

test("hqChildQuery targets direct parents of HQ:: children", () => {
  const query = hqChildQuery();
  assert.match(query, /HQ::/);
  assert.match(query, /:block\/parent\s/);
  assert.doesNotMatch(query, /:block\/parents/);
});

test("parseHqQueryRows yields deduplicated replica items", () => {
  const rows = [
    ["uid123abc", "{{[[TODO]]}} first task", ["HQ::", "BT_attrDue:: [[August 25th, 2026]]"]],
    ["uid456def", "{{[[DONE]]}} second task"],
    ["uid123abc", "{{[[TODO]]}} first task", ["HQ::"]],
    [null, "broken row"],
  ];
  assert.deepEqual(parseHqQueryRows(rows), [
    { uid: "uid123abc", name: "first task", due: "[[August 25th, 2026]]" },
    { uid: "uid456def", name: "second task", due: null },
  ]);
  assert.deepEqual(parseHqQueryRows(undefined), []);
});

test("unionReplicaUids merges unique uids preserving order", () => {
  assert.deepEqual(
    unionReplicaUids(["a1", "b2"], ["b2", "c3"]),
    ["a1", "b2", "c3"],
  );
  assert.deepEqual(unionReplicaUids(null, ["x9"]), ["x9"]);
});

test("parseMetadataUidList requires schema-version and reads tolerant uid lists", () => {
  const tree = {
    ":block/children": [
      { ":block/string": "schema-version:: 1" },
      {
        ":block/string": "uids",
        ":block/children": [
          { ":block/string": "abc123def" },
          { ":block/string": "not-a-uid!!" },
        ],
      },
      { ":block/string": "ghi456jkl" },
    ],
  };
  assert.deepEqual(parseMetadataUidList(tree), ["abc123def", "ghi456jkl"]);

  const withoutSchema = {
    ":block/children": [{ ":block/string": "abc123def" }],
  };
  assert.deepEqual(parseMetadataUidList(withoutSchema), []);
  assert.deepEqual(parseMetadataUidList(null), []);
});
