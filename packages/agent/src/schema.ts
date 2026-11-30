/**
 * The subset of JSON Schema that action inputs use. It's small on purpose:
 * enough to describe and check an agent's arguments, no `$ref`, no formats.
 * A schema with any other keyword is refused when its node registers, so
 * nothing in a schema is silently ignored.
 */
export interface HvAgentJsonSchema {
  type?: HvAgentJsonType | HvAgentJsonType[];
  title?: string;
  description?: string;
  enum?: readonly unknown[];
  const?: unknown;
  properties?: Record<string, HvAgentJsonSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  items?: HvAgentJsonSchema;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  default?: unknown;
  /** The value is secret: redacted in the history, in `allow` and `confirm` requests and in the dialog. */
  writeOnly?: boolean;
  /** Same as `writeOnly`. */
  secret?: boolean;
}

export type HvAgentJsonType =
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "object"
  | "array"
  | "null";

const KEYWORDS = new Set<string>([
  "type",
  "title",
  "description",
  "enum",
  "const",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "default",
  "writeOnly",
  "secret",
]);

const TYPES = new Set<string>([
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
  "null",
]);

/** Keys that are never accepted in input objects, whatever the schema says. */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const own = <T>(record: Record<string, T> | undefined, key: string) =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

type ValueType = HvAgentJsonType | "non-finite number" | "undefined" | "other";

const typeOf = (value: unknown): ValueType => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "non-finite number";
    return Number.isInteger(value) ? "integer" : "number";
  }
  if (typeof value === "string") return "string";
  if (typeof value === "boolean") return "boolean";
  if (isPlainObject(value)) return "object";
  if (value === undefined) return "undefined";
  return "other";
};

const matchesType = (value: unknown, type: HvAgentJsonType) => {
  const actual = typeOf(value);
  if (type === "number") return actual === "number" || actual === "integer";
  return actual === type;
};

const show = (value: unknown) => JSON.stringify(value) ?? String(value);

const isFiniteNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Checks a schema itself: unknown keywords, wrong keyword types. Returns one
 * message per problem, empty when the schema is usable. The bridge refuses
 * (in development, throws on) actions whose schema has problems.
 */
export function checkHvAgentSchema(schema: unknown, path = "input"): string[] {
  if (!isPlainObject(schema)) return [`${path}: a schema must be an object`];
  const problems: string[] = [];
  for (const key of Object.keys(schema)) {
    if (!KEYWORDS.has(key)) {
      problems.push(`${path}: unsupported keyword "${key}"`);
    }
  }
  const { type, properties, items, required, enum: options } = schema;
  if (type !== undefined) {
    const types = Array.isArray(type) ? type : [type];
    if (types.length === 0 || !types.every((t) => TYPES.has(t as string))) {
      problems.push(`${path}: unknown type ${show(type)}`);
    }
  }
  for (const key of [
    "minItems",
    "maxItems",
    "minimum",
    "maximum",
    "minLength",
    "maxLength",
  ]) {
    if (schema[key] !== undefined && !isFiniteNumber(schema[key])) {
      problems.push(`${path}: ${key} must be a finite number`);
    }
  }
  if (options !== undefined && !Array.isArray(options)) {
    problems.push(`${path}: enum must be an array`);
  }
  if (
    required !== undefined &&
    !(Array.isArray(required) && required.every((k) => typeof k === "string"))
  ) {
    problems.push(`${path}: required must be an array of strings`);
  }
  if (properties !== undefined) {
    if (!isPlainObject(properties)) {
      problems.push(`${path}: properties must be an object`);
    } else {
      for (const [key, property] of Object.entries(properties)) {
        if (FORBIDDEN_KEYS.has(key)) {
          problems.push(`${path}: property "${key}" isn't allowed`);
        }
        problems.push(...checkHvAgentSchema(property, `${path}.${key}`));
      }
    }
  }
  if (items !== undefined) {
    problems.push(...checkHvAgentSchema(items, `${path}[]`));
  }
  return problems;
}

/**
 * Checks `value` against `schema`. Returns one message per problem, empty
 * when the value is valid. Paths read like `input.rows[2]`.
 *
 * Fails closed: only plain JSON values match (no `NaN`, `Infinity`, class
 * instances or functions), only own properties count, and `__proto__`,
 * `constructor` and `prototype` keys are always refused.
 */
export function validateHvAgentInput(
  schema: HvAgentJsonSchema,
  value: unknown,
  path = "input",
): string[] {
  const errors: string[] = [];
  const actual = typeOf(value);

  if (actual === "non-finite number" || actual === "other") {
    return [`${path} must be a JSON value, got ${actual}`];
  }

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => matchesType(value, type))) {
      return [`${path} must be ${types.join(" or ")}, got ${actual}`];
    }
  }

  if (schema.enum && !schema.enum.some((option) => option === value)) {
    errors.push(
      `${path} must be one of ${schema.enum.map(show).join(", ")}, got ${show(value)}`,
    );
  }

  if (Object.hasOwn(schema, "const") && schema.const !== value) {
    errors.push(`${path} must be ${show(schema.const)}`);
  }

  if (typeof value === "string") {
    if (schema.minLength != null && value.length < schema.minLength) {
      errors.push(`${path} must have at least ${schema.minLength} characters`);
    }
    if (schema.maxLength != null && value.length > schema.maxLength) {
      errors.push(`${path} must have at most ${schema.maxLength} characters`);
    }
  }

  if (typeof value === "number") {
    if (schema.minimum != null && value < schema.minimum) {
      errors.push(`${path} must be >= ${schema.minimum}`);
    }
    if (schema.maximum != null && value > schema.maximum) {
      errors.push(`${path} must be <= ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) {
      errors.push(`${path} must have at least ${schema.minItems} items`);
    }
    if (schema.maxItems != null && value.length > schema.maxItems) {
      errors.push(`${path} must have at most ${schema.maxItems} items`);
    }
    value.forEach((item, index) => {
      errors.push(
        ...validateHvAgentInput(schema.items ?? {}, item, `${path}[${index}]`),
      );
    });
  }

  if (isPlainObject(value)) {
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key) || value[key] === undefined) {
        errors.push(`${path}.${key} is required`);
      }
    }
    for (const key of Object.keys(value)) {
      const item = value[key];
      const property = own(schema.properties, key);
      if (FORBIDDEN_KEYS.has(key)) {
        errors.push(`${path}.${key} is not allowed`);
      } else if (property) {
        if (item !== undefined) {
          errors.push(
            ...validateHvAgentInput(property, item, `${path}.${key}`),
          );
        }
      } else if (schema.additionalProperties === false) {
        const known = Object.keys(schema.properties ?? {});
        errors.push(
          `${path}.${key} is not allowed${known.length ? ` (allowed: ${known.join(", ")})` : ""}`,
        );
      } else if (item !== undefined) {
        errors.push(...validateHvAgentInput({}, item, `${path}.${key}`));
      }
    }
  }

  return errors;
}

/**
 * A fresh copy of a valid `value` with only what `schema` declares: declared
 * properties (all own properties when the schema allows more), array items,
 * and primitives as they are. What `run` receives, so it never sees
 * prototype tricks or keys the schema doesn't name.
 */
export function rebuildHvAgentInput(
  schema: HvAgentJsonSchema,
  value: unknown,
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => rebuildHvAgentInput(schema.items ?? {}, item));
  }
  if (!isPlainObject(value)) return value;
  const result: Record<string, unknown> = {};
  const keys =
    schema.properties && schema.additionalProperties === false
      ? Object.keys(schema.properties)
      : Object.keys(value);
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key) || !Object.hasOwn(value, key)) continue;
    if (value[key] === undefined) continue;
    result[key] = rebuildHvAgentInput(
      own(schema.properties, key) ?? {},
      value[key],
    );
  }
  return result;
}

export const REDACTED = "[redacted]";

/**
 * A copy of `value` with the secret parts replaced by `"[redacted]"`: the
 * properties marked `writeOnly` or `secret` in `schema`, and the top-level
 * properties named in `secretKeys`.
 */
export function redactHvAgentInput(
  schema: HvAgentJsonSchema | undefined,
  value: unknown,
  secretKeys: readonly string[] = [],
): unknown {
  if (schema?.writeOnly || schema?.secret) {
    return value === undefined ? undefined : REDACTED;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactHvAgentInput(schema?.items, item));
  }
  if (!isPlainObject(value)) return value;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    result[key] = secretKeys.includes(key)
      ? REDACTED
      : redactHvAgentInput(own(schema?.properties, key), value[key]);
  }
  return result;
}

/** Whether `value` is an object with no own keys, the only input an action without a schema takes. */
export const isEmptyInput = (value: unknown) =>
  value === undefined ||
  (isPlainObject(value) && Object.keys(value).length === 0);

export { isPlainObject };
