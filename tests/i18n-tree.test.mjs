import assert from "node:assert/strict";
import test from "node:test";

import {
  deepEqual,
  detectPrefixLeafCollisions,
  flattenTranslations,
  foundryExpandObject,
  foundryGetProperty,
  inspectRawTreeIssues,
  isSameLeafKind,
  serializeTranslations,
  stripBom,
  verifyRoundTrip,
} from "../src/i18n-tree.mjs";

test("stripBom removes a leading UTF-8 BOM only", () => {
  assert.equal(stripBom("\uFEFF{\"a\":1}"), "{\"a\":1}");
  assert.equal(stripBom("{\"a\":1}"), "{\"a\":1}");
});

test("flattenTranslations handles nested objects, flat dotted keys, and array leaves", () => {
  const raw = {
    "MYMOD.Title": "模组标题",
    "MYMOD.Nested": {
      "Subtitle": "副标题",
    },
    "lib-wrapper": {
      "support-channels": [
        { title: "Discord", url: "https://discord.gg/foundryvtt" },
        { title: "Reddit", url: "https://www.reddit.com/r/FoundryVTT" },
      ],
    },
  };

  const flat = flattenTranslations(raw);
  assert.equal(flat.get("MYMOD.Title"), "模组标题");
  assert.equal(flat.get("MYMOD.Nested.Subtitle"), "副标题");
  assert.deepEqual(flat.get("lib-wrapper.support-channels"), [
    { title: "Discord", url: "https://discord.gg/foundryvtt" },
    { title: "Reddit", url: "https://www.reddit.com/r/FoundryVTT" },
  ]);
  assert.equal(flat.size, 3);
});

test("midi-qol empty-segment dotted key round-trips cleanly alongside nested dae siblings", () => {
  const entries = new Map([
    ["dae.MidiQOL.fieldData.flags.midi-qol.advantage.all.name", "全骰优势"],
    ["dae.MidiQOL.fieldData.flags.midi-qol..name", "MIDI-QOL 标记"],
    ["dae.MidiQOL.fieldData.flags.midi-qol..description", ""],
    ["midi-qol.Title", "Midi QOL"],
  ]);

  const serialized = serializeTranslations(entries);
  const topKeys = Object.keys(serialized);

  // Empty-segment keys must appear after nested "dae" so Foundry's expandObject
  // builds the nested tree first and merges empty-segment keys into it cleanly.
  assert.ok(topKeys.indexOf("dae") < topKeys.indexOf("dae.MidiQOL.fieldData.flags.midi-qol..name"));

  const roundTrip = verifyRoundTrip(serialized, entries);
  assert.equal(roundTrip.ok, true, `unexpected mismatches: ${roundTrip.mismatches.join(", ")}`);

  const expanded = foundryExpandObject(serialized);
  assert.equal(
    foundryGetProperty(expanded, "dae.MidiQOL.fieldData.flags.midi-qol.advantage.all.name"),
    "全骰优势"
  );
  assert.equal(
    foundryGetProperty(expanded, "dae.MidiQOL.fieldData.flags.midi-qol..name"),
    "MIDI-QOL 标记"
  );
  assert.equal(
    foundryGetProperty(expanded, "dae.MidiQOL.fieldData.flags.midi-qol..description"),
    ""
  );
  assert.equal(foundryGetProperty(expanded, "midi-qol.Title"), "Midi QOL");
});

test("serializeTranslations rejects prefix-leaf collisions and forbidden prototype keys", () => {
  assert.throws(
    () =>
      serializeTranslations([
        ["A.B", "short"],
        ["A.B.C", "nested"],
      ]),
    /Prefix-leaf key collision/
  );

  for (const badKey of ["__proto__.pollute", "a.constructor.b", "x.prototype"]) {
    assert.throws(
      () => serializeTranslations([[badKey, "bad"]]),
      /forbidden prototype key/i
    );
  }
});

test("inspectRawTreeIssues detects raw empty keys, prototype keys, and collisions", () => {
  const raw = {};
  raw["foo"] = { "": "drop", bar: "leaf", bar2: { nested: "ok" } };
  Object.defineProperty(raw, "constructor", {
    value: "evil",
    enumerable: true,
    configurable: true,
  });

  const issues = inspectRawTreeIssues(raw);
  assert.deepEqual(issues.emptyKeys, ["foo."]);
  assert.ok(issues.forbiddenKeys.includes("constructor"));

  const collisions = detectPrefixLeafCollisions(["A.B", "A.B.C", "X.Y"]);
  assert.deepEqual(collisions, [["A.B", "A.B.C"]]);
});

test("isSameLeafKind and deepEqual compare leaf types and structures", () => {
  assert.equal(isSameLeafKind("a", "b"), true);
  assert.equal(isSameLeafKind(["a"], ["b", "c"]), true);
  assert.equal(isSameLeafKind(["a"], "a"), false);
  assert.equal(isSameLeafKind(null, "a"), false);
  assert.equal(deepEqual({ a: [1, { b: "x" }] }, { a: [1, { b: "x" }] }), true);
  assert.equal(deepEqual({ a: [1, 2] }, { a: [1, 3] }), false);
});
