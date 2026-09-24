/**
 * Utility classes that resolve to no CSS.
 *
 * A misspelled or stale class name is invisible: it reaches the DOM as an
 * attribute with no rule behind it, and the element renders unstyled. Neither
 * the type system nor the bundler has an opinion about it.
 *
 * Whether a class is real is decided by generating it with the project's own
 * UnoCSS config. Nothing here names a utility.
 */

/** `className="a b"`, `class="a b"`, and the static parts of `className={`a ${x}`}`. */
const CLASS_ATTR = /\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|\{`([^`]*)`\})/g;

/** UnoCSS scans .tsx and .jsx. A class named anywhere else never reaches it. */
const SCANNED = /\.(tsx|jsx)$/;

/**
 * A string used as a value, for finding utility classes in files Uno never reads.
 *
 * Restricted to values — after `:` or `=` — so that a file *defining* utilities
 * is not mistaken for one using them: the preset writes `["bg-default", {…}]`,
 * where the class name is an array element, not a value assigned to anything.
 */
const STRING_VALUE = /[:=]\s*(?:"([^"\n]*)"|'([^'\n]*)')/g;

/**
 * The namespace part of a rule's pattern: `bg` from `^bg-(.+)$`, and both of
 * `rounded` and `rd` from `^(?:border-|b-)?(?:rounded|rd)-…`. Leading optional
 * groups are skipped, since they qualify the namespace rather than being it.
 */
const RULE_PREFIX =
  /^\^(?:\(\?:[^()]*\)\?)*(?:\(\?:([a-z|-]+)\)|([a-z][a-z-]*))/;

const tokensIn = (text) =>
  text
    // interpolations: their value is not knowable here
    .replaceAll(/\$\{[^}]*\}/g, " ")
    .split(/\s+/)
    .filter(Boolean);

const lineAt = (source, index) => source.slice(0, index).split("\n").length;

const namespace = (token) => token.split("-")[0];

const escapeRe = (s) => s.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Every namespace the preset can generate, read off its own rules.
 *
 * This is what separates a mistake from a choice: `text-md` is worth reporting
 * because `text` is a namespace the preset owns, while `nextra-code` is a class
 * someone wrote on purpose and `nextra` is not. Taking it from the rules rather
 * than from the surrounding code means a single generated file is judged the
 * same as a whole project — and that no allow-list has to be maintained.
 */
function ruleNamespaces(config) {
  const found = new Set();
  for (const rule of config.rulesDynamic ?? []) {
    const re = Array.isArray(rule) ? rule[0] : undefined;
    const m = re instanceof RegExp ? RULE_PREFIX.exec(re.source) : null;
    if (!m) continue;
    for (const part of (m[1] ?? m[2]).split("|"))
      if (part) found.add(part.replace(/-$/, ""));
  }
  for (const key of Object.keys(config.rulesStaticMap ?? {})) {
    const i = key.indexOf("-");
    if (i > 0) found.add(key.slice(0, i));
  }
  return found;
}

/**
 * Prefixes owned by the icon preset, read from the config rather than assumed.
 *
 * Icon utilities are resolved from icon collections when the bundler runs and do
 * not resolve here. Reporting them would be this check failing, not the code.
 */
const iconPrefixes = (config) =>
  config.presets
    .flat()
    .filter((p) => p?.name === "@unocss/preset-icons")
    .map((p) => p.options?.prefix ?? "i-");

/** A checker bound to the project's config, or null when there is none. */
export async function createClassChecker(cwd = process.cwd()) {
  let config;
  let uno;
  try {
    const { loadConfig } = await import("@unocss/config");
    const { createGenerator } = await import("@unocss/core");
    // The project's own config, not a preset list assembled here: naming the
    // presets misses whatever else is configured, which is how this check first
    // reported every `i-ph-*` icon as unknown.
    ({ config } = await loadConfig(cwd));
    if (!config?.presets?.length) return null;
    uno = await createGenerator(config);
  } catch {
    return null;
  }

  const known = ruleNamespaces(uno.config);
  const skipped = iconPrefixes(config);
  const skip = (token) => skipped.some((prefix) => token.startsWith(prefix));

  return async function check(source, file) {
    const scanned = SCANNED.test(file);
    const candidates = [];
    for (const m of source.matchAll(scanned ? CLASS_ATTR : STRING_VALUE)) {
      const text = m[1] ?? m[2] ?? "";
      const tokens = tokensIn(text).filter((t) => !skip(t));
      if (tokens.length === 0) continue;
      // Outside a scanned file, a bare word is far more likely to be prose or a
      // CSS value than a class. A hyphen is the cheapest thing that separates
      // them, and costs only single-token utilities nobody writes in a .ts.
      if (!scanned && !tokens.some((t) => t.includes("-"))) continue;
      candidates.push({
        line: lineAt(source, m.index + m[0].indexOf(text)),
        text,
        tokens,
      });
    }
    if (candidates.length === 0) return [];

    const unique = [...new Set(candidates.flatMap((c) => c.tokens))];
    const { matched, css } = await uno.generate(unique.join(" "), {
      preflights: false,
    });

    /**
     * Whether a token is also a plain CSS keyword. `inline-flex` generates
     * `display:inline-flex`, so its own name appears in the output as a value;
     * `bg-positive` generates a colour variable and does not.
     */
    const isCssKeyword = (token) =>
      new RegExp(`:\\s*${escapeRe(token)}\\b`).test(css);

    const findings = [];
    for (const c of candidates) {
      if (scanned) {
        for (const token of c.tokens)
          if (!matched.has(token) && known.has(namespace(token)))
            findings.push({ file, line: c.line, token, reason: "unknown" });
      } else if (
        c.tokens.every((t) => matched.has(t)) &&
        !c.tokens.every(isCssKeyword)
      ) {
        findings.push({
          file,
          line: c.line,
          token: c.text,
          reason: "unscanned",
        });
      }
    }
    return findings;
  };
}
