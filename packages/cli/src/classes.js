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

/**
 * A checker bound to the project's config, or null when there is none.
 *
 * Collection and reporting are separate because the decision needs the whole
 * run: a token is only worth reporting if the project uses that namespace
 * successfully elsewhere. `nextra-code` is a class someone wrote on purpose;
 * `text-md` is a mistake, and the difference is that `text-sm` resolves.
 */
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

  const skipped = iconPrefixes(config);
  const skip = (token) => skipped.some((prefix) => token.startsWith(prefix));
  const candidates = [];

  const collect = (source, file) => {
    const scanned = SCANNED.test(file);
    const pattern = scanned ? CLASS_ATTR : STRING_VALUE;
    for (const m of source.matchAll(pattern)) {
      const text = m[1] ?? m[2] ?? "";
      const tokens = tokensIn(text).filter((t) => !skip(t));
      if (tokens.length === 0) continue;
      // Outside a scanned file, a bare word is far more likely to be prose or a
      // CSS value than a class. A hyphen is the cheapest thing that separates
      // them, and costs only single-token utilities nobody writes in a .ts.
      if (!scanned && !tokens.some((t) => t.includes("-"))) continue;
      const at = m.index + m[0].indexOf(text);
      candidates.push({
        file,
        line: lineAt(source, at),
        text,
        tokens,
        scanned,
      });
    }
  };

  const report = async () => {
    const unique = [...new Set(candidates.flatMap((c) => c.tokens))];
    if (unique.length === 0) return [];
    const { matched, css } = await uno.generate(unique.join(" "), {
      preflights: false,
    });

    // Namespaces the project demonstrably uses. `text-md` is reported because
    // `text-sm` resolved somewhere; `nextra-code` is not, because no `nextra-*`
    // ever does. This calibrates against the code being checked instead of an
    // allow-list somebody has to maintain.
    const live = new Set([...matched].map(namespace));

    /**
     * Whether a token is also a plain CSS keyword. `inline-flex` generates
     * `display:inline-flex`, so its own name appears in the output as a value;
     * `bg-positive` generates a colour variable and does not.
     */
    const isCssKeyword = (token) =>
      new RegExp(`:\\s*${escapeRe(token)}\\b`).test(css);

    const findings = [];
    for (const c of candidates) {
      if (c.scanned) {
        for (const token of c.tokens)
          if (!matched.has(token) && live.has(namespace(token)))
            findings.push({ ...c, token, reason: "unknown" });
      } else if (
        c.tokens.every((t) => matched.has(t)) &&
        !c.tokens.every(isCssKeyword)
      ) {
        findings.push({ ...c, token: c.text, reason: "unscanned" });
      }
    }
    return findings;
  };

  return { collect, report };
}
