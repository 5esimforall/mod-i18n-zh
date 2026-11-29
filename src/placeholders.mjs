// @ts-check

const FOUNDRY_ENRICHER_RE = /@[A-Za-z]+\[[^\]]*\](?:\{[^}]*\})?/g;
const HANDLEBARS_TRIPLE_RE = /\{\{\{([^{}]+?)\}\}\}/g;
const HANDLEBARS_DOUBLE_RE = /\{\{([^{}]+?)\}\}/g;
const FOUNDRY_BRACE_RE = /\{([^{}\s]+)\}/g;
const BALANCED_SINGLE_BRACE_RE = /\{[^{}]+\}/g;
const UNCLOSED_PLACEHOLDER_RE = /\{([A-Za-z_][A-Za-z0-9_.-]*)(?=[\s\u3000\u4e00-\u9fff，。！？；：、,.!?;:]|$)/g;

/**
 * Strip Foundry inline document enrichers such as `@UUID[...]{Label}` or `@Compendium[...]{Label}`
 * so localized link labels are not mistaken for `{var}` format placeholders.
 * @param {string} text
 * @returns {string}
 */
export function stripFoundryEnrichers(text) {
  return text.replace(FOUNDRY_ENRICHER_RE, " ");
}

/**
 * Mask Handlebars `{{{...}}}` and `{{...}}` tokens while collecting their normalized inner expressions.
 * @param {string} text
 * @returns {{ masked: string; handlebars: string[] }}
 */
function extractAndMaskHandlebars(text) {
  /** @type {Set<string>} */
  const handlebars = new Set();

  let masked = text.replace(HANDLEBARS_TRIPLE_RE, (_match, expr) => {
    const normalized = String(expr).trim().replace(/\s+/g, " ");
    if (normalized) handlebars.add(`{{{${normalized}}}}`);
    return " ";
  });

  masked = masked.replace(HANDLEBARS_DOUBLE_RE, (_match, expr) => {
    const normalized = String(expr).trim().replace(/\s+/g, " ");
    if (normalized) handlebars.add(`{{${normalized}}}`);
    return " ";
  });

  return {
    masked,
    handlebars: Array.from(handlebars).sort(),
  };
}

/**
 * Extract Foundry `{var}` and Handlebars `{{var}}` placeholders from a localization string.
 * @param {string} text
 * @returns {{ foundry: string[]; handlebars: string[] }}
 */
export function extractPlaceholders(text) {
  const withoutEnrichers = stripFoundryEnrichers(text);
  const { masked, handlebars } = extractAndMaskHandlebars(withoutEnrichers);

  /** @type {Set<string>} */
  const foundry = new Set();
  for (const match of masked.matchAll(FOUNDRY_BRACE_RE)) {
    const name = match[1];
    if (name) foundry.add(`{${name}}`);
  }

  return {
    foundry: Array.from(foundry).sort(),
    handlebars,
  };
}

/**
 * Detect likely unclosed Foundry placeholder tokens such as `{reduction，...`.
 * @param {string} text
 * @returns {string[]}
 */
export function detectUnclosedPlaceholders(text) {
  const withoutEnrichers = stripFoundryEnrichers(text);
  const { masked } = extractAndMaskHandlebars(withoutEnrichers);
  const strippedBalanced = masked.replace(BALANCED_SINGLE_BRACE_RE, " ");

  /** @type {Set<string>} */
  const unclosed = new Set();
  for (const match of strippedBalanced.matchAll(UNCLOSED_PLACEHOLDER_RE)) {
    if (match[1]) unclosed.add(match[1]);
  }
  return Array.from(unclosed).sort();
}

/**
 * Compare placeholders between English source text and localized target text.
 * Returns `null` when both Foundry `{var}` and Handlebars `{{var}}` sets match and
 * there are no unclosed placeholder tokens.
 * @param {string} key
 * @param {string} enText
 * @param {string} zhText
 * @returns {import("../types/model.d.ts").PlaceholderDiff | null}
 */
export function comparePlaceholders(key, enText, zhText) {
  const expected = extractPlaceholders(enText);
  const actual = extractPlaceholders(zhText);
  const unclosedInTarget = detectUnclosedPlaceholders(zhText);

  const expectedAll = new Set([...expected.foundry, ...expected.handlebars]);
  const actualAll = new Set([...actual.foundry, ...actual.handlebars]);

  /** @type {string[]} */
  const missingInTarget = [];
  /** @type {string[]} */
  const extraInTarget = [];

  for (const token of expectedAll) {
    if (!actualAll.has(token)) missingInTarget.push(token);
  }
  for (const token of actualAll) {
    if (!expectedAll.has(token)) extraInTarget.push(token);
  }

  missingInTarget.sort();
  extraInTarget.sort();

  if (
    missingInTarget.length === 0 &&
    extraInTarget.length === 0 &&
    unclosedInTarget.length === 0
  ) {
    return null;
  }

  return {
    key,
    missingInTarget,
    extraInTarget,
    unclosedInTarget,
  };
}
