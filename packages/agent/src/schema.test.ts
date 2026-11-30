import { describe, expect, it } from "vitest";

import {
  checkHvAgentSchema,
  rebuildHvAgentInput,
  redactHvAgentInput,
  validateHvAgentInput,
  type HvAgentJsonSchema,
} from "./schema";

const schema: HvAgentJsonSchema = {
  type: "object",
  properties: {
    rows: { type: "array", items: { type: "string" }, minItems: 1 },
    mode: { type: "string", enum: ["replace", "add"] },
    page: { type: "integer", minimum: 1, maximum: 3 },
  },
  required: ["rows"],
  additionalProperties: false,
};

describe("validateHvAgentInput", () => {
  it("accepts valid input", () => {
    expect(
      validateHvAgentInput(schema, { rows: ["a"], mode: "add", page: 2 }),
    ).toEqual([]);
  });

  it("reports every problem with a path", () => {
    expect(
      validateHvAgentInput(schema, {
        rows: [1],
        mode: "x",
        page: 1.5,
        extra: true,
      }),
    ).toEqual([
      "input.rows[0] must be string, got integer",
      'input.mode must be one of "replace", "add", got "x"',
      "input.page must be integer, got number",
      "input.extra is not allowed (allowed: rows, mode, page)",
    ]);
  });

  it("checks required, bounds and types", () => {
    expect(validateHvAgentInput(schema, {})).toEqual([
      "input.rows is required",
    ]);
    expect(validateHvAgentInput(schema, { rows: [], page: 9 })).toEqual([
      "input.rows must have at least 1 items",
      "input.page must be <= 3",
    ]);
    expect(validateHvAgentInput(schema, "nope")).toEqual([
      "input must be object, got string",
    ]);
    expect(validateHvAgentInput({ type: ["string", "null"] }, null)).toEqual(
      [],
    );
  });

  it("doesn't let inherited keys pass additionalProperties: false", () => {
    for (const key of ["__proto__", "constructor", "toString", "prototype"]) {
      const input = JSON.parse(`{"rows": ["a"], "${key}": {"x": 1}}`);
      expect(validateHvAgentInput(schema, input)).toEqual([
        expect.stringContaining(`input.${key} is not allowed`),
      ]);
    }
    // Forbidden even where extra keys are allowed.
    expect(
      validateHvAgentInput(
        { type: "object" },
        JSON.parse('{"__proto__": {"admin": true}}'),
      ),
    ).toEqual(["input.__proto__ is not allowed"]);
    // A required key must be the object's own.
    expect(
      validateHvAgentInput({ type: "object", required: ["toString"] }, {}),
    ).toEqual(["input.toString is required"]);
  });

  it("requires finite numbers and plain JSON values", () => {
    for (const value of [Number.NaN, Infinity, -Infinity]) {
      expect(validateHvAgentInput({ type: "number" }, value)).toEqual([
        "input must be a JSON value, got non-finite number",
      ]);
      expect(validateHvAgentInput({}, value)).toHaveLength(1);
    }
    expect(validateHvAgentInput({ type: "object" }, new Date())).toEqual([
      "input must be a JSON value, got other",
    ]);
    expect(validateHvAgentInput({ type: "array" }, [() => 1])).toEqual([
      "input[0] must be a JSON value, got other",
    ]);
  });

  it("rebuilds input from the declared keys only", () => {
    const input = { rows: ["a"], mode: "add" };
    const rebuilt = rebuildHvAgentInput(schema, input);
    expect(rebuilt).toEqual(input);
    expect(rebuilt).not.toBe(input);
    expect(
      rebuildHvAgentInput(
        { type: "object" },
        JSON.parse('{"a": 1, "__proto__": {"x": 1}}'),
      ),
    ).toEqual({ a: 1 });
  });

  it("redacts writeOnly, secret and named fields", () => {
    expect(
      redactHvAgentInput(
        {
          type: "object",
          properties: {
            a: { type: "string", writeOnly: true },
            b: { type: "string", secret: true },
            list: { type: "array", items: { type: "string", secret: true } },
          },
        },
        { a: "1", b: "2", c: "3", d: "4", list: ["x"] },
        ["c"],
      ),
    ).toEqual({
      a: "[redacted]",
      b: "[redacted]",
      c: "[redacted]",
      d: "4",
      list: ["[redacted]"],
    });
  });
});

describe("checkHvAgentSchema", () => {
  it("accepts the supported subset", () => {
    expect(checkHvAgentSchema(schema)).toEqual([]);
  });

  it("refuses unknown keywords and bad values, so nothing is silently ignored", () => {
    expect(
      checkHvAgentSchema({
        type: "object",
        pattern: "^a",
        properties: {
          n: { type: "decimal", minimum: Number.NaN },
          list: { type: "array", items: { format: "email" } },
        },
        required: "n",
      }),
    ).toEqual([
      'input: unsupported keyword "pattern"',
      "input: required must be an array of strings",
      'input.n: unknown type "decimal"',
      "input.n: minimum must be a finite number",
      'input.list[]: unsupported keyword "format"',
    ]);
  });
});
