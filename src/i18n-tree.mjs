// @ts-check

/** @type {Set<string>} */
export const SKIPPED_PROPERTIES = new Set(["__proto__", "constructor", "prototype"]);

/** @type {Set<string>} */
export const FORBIDDEN_SHARED_KEYS = new Set(["I18N.LANGUAGE", "I18N.MAINTAINERS"]);

const MAX_EXPAND_DEPTH = 32;

/**
 * Strip a leading UTF-8 BOM if present.
 * @param {string} text
 * @returns {string}
 */
export function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Compare two strings deterministically by UTF-16 code unit order.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareCodePoints(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Check whether a value is a non-null, non-array plain object.
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Check whether a value is an allowed localization leaf (primitive or array).
 * @param {unknown} value
 * @returns {value is import("../types/model.d.ts").TranslationLeaf}
 */
export function isTranslationLeaf(value) {
  if (Array.isArray(value)) return true;
  if (value === null) return true;
  const kind = typeof value;
  return kind === "string" || kind === "number" || kind === "boolean";
}

/**
 * Faithful port of Foundry VTT 13.351 `foundry.utils.setProperty`.
 * @param {Record<string, unknown>} object
 * @param {string} key
 * @param {unknown} value
 * @returns {boolean}
 */
export function foundrySetProperty(object, key, value) {
  if (!key || SKIPPED_PROPERTIES.has(key)) return false;

  /** @type {Record<string, unknown>} */
  let target = object;
  let leafKey = key;
  if (key.indexOf(".") !== -1) {
    const parts = key.split(".");
    if (parts.some((part) => SKIPPED_PROPERTIES.has(part))) return false;
    const popped = parts.pop();
    if (popped === undefined) return false;
    leafKey = popped;
    for (const part of parts) {
      if (!(part in target)) {
        target[part] = {};
      }
      const next = target[part];
      if (!isPlainObject(next)) {
        throw new TypeError(`Cannot traverse non-object segment "${part}" while setting "${key}"`);
      }
      target = next;
    }
  }

  if (!(leafKey in target) || target[leafKey] !== value) {
    target[leafKey] = value;
    return true;
  }
  return false;
}

/**
 * Faithful port of Foundry VTT 13.351 `foundry.utils.getProperty`.
 * @param {unknown} object
 * @param {string} key
 * @returns {unknown}
 */
export function foundryGetProperty(object, key) {
  if (!key || !object || typeof object !== "object") return undefined;
  const root = /** @type {Record<string, unknown>} */ (object);
  if (Object.hasOwn(root, key)) return root[key];

  /** @type {unknown} */
  let target = root;
  for (const part of key.split(".")) {
    if (!target) return undefined;
    const kind = typeof target;
    if (kind !== "object" && kind !== "function") return undefined;
    const record = /** @type {Record<string, unknown>} */ (target);
    if (part in record) target = record[part];
    else return undefined;
  }
  return target;
}

/**
 * Faithful port of Foundry VTT 13.351 `foundry.utils.expandObject`.
 * @param {unknown} obj
 * @returns {unknown}
 */
export function foundryExpandObject(obj) {
  /**
   * @param {unknown} value
   * @param {number} depth
   * @returns {unknown}
   */
  const expand = (value, depth) => {
    if (depth > MAX_EXPAND_DEPTH) {
      throw new Error("Maximum object expansion depth exceeded");
    }
    if (!value) return value;
    if (Array.isArray(value)) return value.map((item) => expand(item, depth + 1));
    if (!isPlainObject(value)) return value;

    /** @type {Record<string, unknown>} */
    const expanded = {};
    for (const [k, v] of Object.entries(value)) {
      foundrySetProperty(expanded, k, expand(v, depth + 1));
    }
    return expanded;
  };
  return expand(obj, 0);
}

/**
 * Recursively collect raw leaf keys and check for forbidden property segments or prefix-leaf collisions
 * BEFORE calling `foundryExpandObject` (which drops literal empty/prototype keys).
 * @param {Record<string, unknown>} rawObj
 * @returns {{ emptyKeys: string[]; forbiddenKeys: string[]; collisions: Array<[string, string]> }}
 */
export function inspectRawTreeIssues(rawObj) {
  /** @type {string[]} */
  const emptyKeys = [];
  /** @type {string[]} */
  const forbiddenKeys = [];
  /** @type {string[]} */
  const leafKeys = [];

  /**
   * @param {Record<string, unknown>} node
   * @param {string} prefix
   */
  const walk = (node, prefix) => {
    for (const [rawKey, value] of Object.entries(node)) {
      const fullKey = prefix ? `${prefix}.${rawKey}` : rawKey;
      if (rawKey === "" || SKIPPED_PROPERTIES.has(rawKey)) {
        if (rawKey === "") emptyKeys.push(fullKey);
        if (SKIPPED_PROPERTIES.has(rawKey)) forbiddenKeys.push(fullKey);
      }
      if (hasForbiddenSegment(fullKey) && !forbiddenKeys.includes(fullKey)) {
        forbiddenKeys.push(fullKey);
      }
      if (isPlainObject(value)) {
        walk(value, fullKey);
      } else {
        leafKeys.push(fullKey);
      }
    }
  };

  walk(rawObj, "");
  const collisions = detectPrefixLeafCollisions(leafKeys);
  return { emptyKeys, forbiddenKeys, collisions };
}

/**
 * Expand a raw localization dictionary using Foundry rules and flatten all non-empty leaves.
 * @param {unknown} rawObj
 * @returns {Map<string, import("../types/model.d.ts").TranslationLeaf>}
 */
export function flattenTranslations(rawObj) {
  if (!isPlainObject(rawObj)) {
    throw new TypeError("Translation dictionary root must be a plain object");
  }
  const expanded = foundryExpandObject(rawObj);
  /** @type {Map<string, import("../types/model.d.ts").TranslationLeaf>} */
  const out = new Map();
  if (!isPlainObject(expanded)) return out;

  /**
   * @param {Record<string, unknown>} node
   * @param {string} prefix
   */
  const walk = (node, prefix) => {
    for (const [k, v] of Object.entries(node)) {
      const nextKey = prefix ? `${prefix}.${k}` : k;
      if (isPlainObject(v)) {
        walk(v, nextKey);
      } else if (isTranslationLeaf(v)) {
        out.set(nextKey, v);
      }
    }
  };

  walk(expanded, "");
  return out;
}

/**
 * Check whether two localization leaf values share a compatible structural type.
 * @param {import("../types/model.d.ts").TranslationLeaf} a
 * @param {import("../types/model.d.ts").TranslationLeaf} b
 * @returns {boolean}
 */
export function isSameLeafKind(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b);
  }
  if (a === null || b === null) {
    return a === null && b === null;
  }
  return typeof a === typeof b;
}

/**
 * Deep structural equality for translation leaves and nested JSON values.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.hasOwn(b, k) || !deepEqual(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

/**
 * Check whether a dot-separated localization key contains any empty segment (e.g. `a..b` or `a.`).
 * @param {string} key
 * @returns {boolean}
 */
export function hasEmptySegment(key) {
  return key.split(".").some((segment) => segment === "");
}

/**
 * Check whether any dot-separated segment matches Foundry's skipped prototype property names.
 * @param {string} key
 * @returns {boolean}
 */
export function hasForbiddenSegment(key) {
  return key.split(".").some((segment) => SKIPPED_PROPERTIES.has(segment));
}

/**
 * Detect `[prefix, fullKey]` collisions where both `A.B` and `A.B.C` exist as leaves.
 * @param {Iterable<string>} keys
 * @returns {Array<[string, string]>}
 */
export function detectPrefixLeafCollisions(keys) {
  const keySet = new Set(keys);
  /** @type {Array<[string, string]>} */
  const collisions = [];
  for (const key of keySet) {
    const parts = key.split(".");
    for (let i = 1; i < parts.length; i++) {
      const prefix = parts.slice(0, i).join(".");
      if (keySet.has(prefix)) {
        collisions.push([prefix, key]);
      }
    }
  }
  return collisions;
}

/**
 * Recursively sort plain object keys by code-point order without altering array element order.
 * @param {Record<string, unknown>} obj
 * @returns {import("../types/model.d.ts").TranslationObject}
 */
function sortObjectRecursive(obj) {
  /** @type {import("../types/model.d.ts").TranslationObject} */
  const sorted = {};
  const keys = Object.keys(obj).sort(compareCodePoints);
  for (const key of keys) {
    const value = obj[key];
    if (isPlainObject(value)) {
      sorted[key] = sortObjectRecursive(value);
    } else {
      sorted[key] = /** @type {import("../types/model.d.ts").TranslationLeaf} */ (value);
    }
  }
  return sorted;
}

/**
 * Serialize a flat translation map into a canonically sorted JSON object that cleanly
 * round-trips through Foundry's `expandObject` (including empty-segment keys like `a..b`).
 * @param {Iterable<[string, import("../types/model.d.ts").TranslationLeaf]>} entries
 * @returns {import("../types/model.d.ts").TranslationObject}
 */
export function serializeTranslations(entries) {
  const entryList = Array.from(entries);
  const keys = entryList.map(([key]) => key);

  for (const key of keys) {
    if (!key) {
      throw new Error("Cannot serialize empty localization key");
    }
    if (hasForbiddenSegment(key)) {
      throw new Error(`Refusing to serialize forbidden prototype key: "${key}"`);
    }
  }

  const collisions = detectPrefixLeafCollisions(keys);
  if (collisions.length > 0) {
    const [prefix, full] = collisions[0];
    throw new Error(`Prefix-leaf key collision detected: "${prefix}" vs "${full}"`);
  }

  /** @type {Array<[string, import("../types/model.d.ts").TranslationLeaf]>} */
  const normalEntries = [];
  /** @type {Array<[string, import("../types/model.d.ts").TranslationLeaf]>} */
  const emptySegmentEntries = [];

  for (const [key, value] of entryList) {
    if (hasEmptySegment(key)) {
      emptySegmentEntries.push([key, value]);
    } else {
      normalEntries.push([key, value]);
    }
  }

  /** @type {Record<string, unknown>} */
  const nestedRoot = {};
  for (const [key, value] of normalEntries) {
    foundrySetProperty(nestedRoot, key, value);
  }

  /** @type {import("../types/model.d.ts").TranslationObject} */
  const sortedNested = sortObjectRecursive(nestedRoot);

  // Append empty-segment dotted keys AFTER all nested top-level objects so Foundry's
  // expandObject materializes the nested tree first and then merges empty-segment
  // leaves into it without triggering setProperty's `!key` guard or clobbering siblings.
  emptySegmentEntries.sort(([a], [b]) => compareCodePoints(a, b));
  for (const [key, value] of emptySegmentEntries) {
    sortedNested[key] = value;
  }

  return sortedNested;
}

/**
 * Verify that `serializedObj` expands via Foundry's `expandObject` and resolves every
 * expected `[key, value]` identically via `getProperty` without adding or dropping leaves.
 * @param {unknown} serializedObj
 * @param {Map<string, import("../types/model.d.ts").TranslationLeaf>} expectedMap
 * @returns {{ ok: boolean; mismatches: string[] }}
 */
export function verifyRoundTrip(serializedObj, expectedMap) {
  /** @type {string[]} */
  const mismatches = [];
  let expanded;
  try {
    expanded = foundryExpandObject(serializedObj);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, mismatches: [`expandObject threw: ${msg}`] };
  }

  for (const [key, expectedVal] of expectedMap) {
    const actualVal = foundryGetProperty(expanded, key);
    if (!deepEqual(actualVal, expectedVal)) {
      mismatches.push(key);
    }
  }

  const reFlattened = flattenTranslations(serializedObj);
  if (reFlattened.size !== expectedMap.size) {
    for (const key of reFlattened.keys()) {
      if (!expectedMap.has(key)) {
        mismatches.push(`unexpected:${key}`);
      }
    }
    if (reFlattened.size < expectedMap.size) {
      for (const key of expectedMap.keys()) {
        if (!reFlattened.has(key) && !mismatches.includes(key)) {
          mismatches.push(`missing:${key}`);
        }
      }
    }
  }

  return { ok: mismatches.length === 0, mismatches };
}
