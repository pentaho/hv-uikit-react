import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  HvProvider,
  useHvFilters,
  useHvGlobalFilter,
  useHvPagination,
  useHvRowSelection,
  useHvSortBy,
  useHvTable,
} from "@pentaho/uikit-react-core";

import { createHvAgentBridge } from "../bridge";
import { HvAgentProvider } from "../HvAgentProvider";
import { HvAgentButton, HvAgentInput, HvAgentSearchInput } from "./fields";
import { useHvAgentTable } from "./table";

type User = { id: string; name: string; role: string };

const users: User[] = Array.from({ length: 12 }, (_, index) => ({
  id: `u${index + 1}`,
  name: `User ${index + 1}`,
  role: index % 3 === 0 ? "Admin" : "Viewer",
}));

const columns = [
  { Header: "Name", accessor: "name" },
  { Header: "Role", accessor: "role" },
] as const;

const twins: User[] = [
  { id: "a1", name: "Ana", role: "Admin" },
  { id: "a2", name: "Ana", role: "Viewer" },
];

function UsersTable({ data = users }: { data?: User[] }) {
  const table = useHvTable<User>(
    {
      columns: columns as any,
      data,
      getRowId: (row: User) => row.id,
      initialState: { pageSize: 5 },
    } as any,
    useHvFilters,
    useHvGlobalFilter,
    useHvSortBy,
    useHvPagination,
    useHvRowSelection,
  );
  const { ref } = useHvAgentTable(table, {
    id: "users",
    label: "Users",
    rowLabel: (user) => user.name,
  });
  return (
    <div ref={ref}>
      <span data-testid="selected">{table.selectedFlatRows?.length ?? 0}</span>
    </div>
  );
}

const renderWith = (ui: React.ReactNode) => {
  const bridge = createHvAgentBridge();
  render(
    <HvProvider>
      <HvAgentProvider bridge={bridge}>{ui}</HvAgentProvider>
    </HvProvider>,
  );
  return bridge;
};

describe("useHvAgentTable", () => {
  it("summarizes the table and offers the actions its plugins support", () => {
    const bridge = renderWith(<UsersTable />);
    const [node] = bridge.query({ role: "table" });
    expect(node.actions.map((action) => action.name)).toEqual([
      "selectRows",
      "clearSelection",
      "setPage",
      "search",
      "setFilter",
      "sortBy",
    ]);
    expect(node.state).toMatchObject({
      rowCount: 12,
      page: 1,
      pageCount: 3,
      pageSize: 5,
      columns: [
        { id: "name", header: "Name" },
        { id: "role", header: "Role" },
      ],
      selected: { count: 0, rows: [] },
    });
    expect((node.state.visibleRows as unknown[]).length).toBe(5);
  });

  it("searches, filters, pages, sorts and selects", async () => {
    const bridge = renderWith(<UsersTable />);
    const state = () => bridge.query({ id: "users" })[0].state;

    await act(() =>
      bridge.act({ id: "users", action: "search", input: { value: "User 1" } }),
    );
    expect(state()).toMatchObject({
      rowCount: 4,
      totalRows: 12,
      search: "User 1",
    });
    await act(() =>
      bridge.act({ id: "users", action: "search", input: { value: "" } }),
    );

    await act(() =>
      bridge.act({
        id: "users",
        action: "setFilter",
        input: { column: "role", value: "Admin" },
      }),
    );
    expect(state()).toMatchObject({
      rowCount: 4,
      filters: [{ column: "role", value: "Admin" }],
    });
    await act(() =>
      bridge.act({
        id: "users",
        action: "setFilter",
        input: { column: "role", value: null },
      }),
    );

    await act(() =>
      bridge.act({ id: "users", action: "setPage", input: { page: 2 } }),
    );
    expect(state()).toMatchObject({ page: 2 });
    expect(
      await bridge.act({ id: "users", action: "setPage", input: { page: 9 } }),
    ).toMatchObject({
      error: { code: "invalid_input" },
    });

    await act(() =>
      bridge.act({
        id: "users",
        action: "sortBy",
        input: { column: "name", desc: true },
      }),
    );
    expect(state()).toMatchObject({ sortBy: [{ column: "name", desc: true }] });

    const result = await act(() =>
      bridge.act({
        id: "users",
        action: "selectRows",
        input: { rows: ["User 2", "u5"] },
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      result: { selected: ["User 2", "User 5"] },
    });
    expect(state()).toMatchObject({
      selected: {
        count: 2,
        rows: expect.arrayContaining(["User 2", "User 5"]),
      },
    });
    expect(screen.getByTestId("selected")).toHaveTextContent("2");

    await act(() =>
      bridge.act({
        id: "users",
        action: "selectRows",
        input: { rows: ["User 2"], mode: "remove" },
      }),
    );
    expect(state()).toMatchObject({ selected: { count: 1 } });

    expect(
      await bridge.act({
        id: "users",
        action: "selectRows",
        input: { rows: ["Nobody"] },
      }),
    ).toMatchObject({
      error: {
        code: "failed",
        message: expect.stringContaining('No row "Nobody" in Users'),
      },
    });
  });

  it("refuses a row label that names several rows as ambiguous", async () => {
    const bridge = renderWith(<UsersTable data={twins} />);
    expect(
      await bridge.act({
        id: "users",
        action: "selectRows",
        input: { rows: ["Ana"] },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "ambiguous", details: ['"Ana" names 2 rows: a1, a2'] },
    });
    expect(
      await act(() =>
        bridge.act({
          id: "users",
          action: "selectRows",
          input: { rows: ["a2"] },
        }),
      ),
    ).toMatchObject({ ok: true, result: { selected: ["Ana"] } });
  });

  it("types setFilter's value as a JSON scalar", async () => {
    const bridge = renderWith(<UsersTable />);
    const [node] = bridge.query({ id: "users" });
    expect(
      node.actions.find((action) => action.name === "setFilter")?.input
        ?.properties?.value,
    ).toEqual({ type: ["string", "number", "boolean", "null"] });
    expect(
      await bridge.act({
        id: "users",
        action: "setFilter",
        input: { column: "role", value: { $ne: 1 } },
      }),
    ).toMatchObject({ error: { code: "invalid_input" } });
  });
});

describe("field and button wrappers", () => {
  it("types into an input as a person would", async () => {
    const onChange = vi.fn();
    const bridge = renderWith(
      <>
        <HvAgentInput agent={{ id: "name" }} label="Name" onChange={onChange} />
        <HvAgentSearchInput
          agent={{ id: "search" }}
          aria-label="Search users"
        />
        <HvAgentInput
          agent={{ id: "pw" }}
          label="Password"
          type="password"
          defaultValue="hunter2"
        />
      </>,
    );
    expect(bridge.query({ role: "search" })).toMatchObject([
      { id: "search", label: "Search users" },
    ]);
    await act(() =>
      bridge.act({ id: "name", action: "setValue", input: { value: "Ana" } }),
    );
    expect(onChange).toHaveBeenCalledWith(expect.anything(), "Ana");
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Ana");
    expect(bridge.query({ id: "name" })[0].state.value).toBe("Ana");
    expect(bridge.query({ id: "pw" })[0].state.value).toBe("[redacted]");
  });

  it("presses a button through its onClick, refuses a disabled one, and gates a marked one", async () => {
    function Buttons() {
      const [count, setCount] = useState(0);
      return (
        <>
          <span data-testid="count">{count}</span>
          <HvAgentButton
            agent={{ id: "inc" }}
            onClick={() => setCount((value) => value + 1)}
          >
            Increment
          </HvAgentButton>
          <HvAgentButton agent={{ id: "off" }} disabled>
            Off
          </HvAgentButton>
          <HvAgentButton
            agent={{ id: "wipe" }}
            data-agent-confirm="Wipes the count"
            onClick={() => setCount(0)}
          >
            Wipe
          </HvAgentButton>
        </>
      );
    }
    const bridge = renderWith(<Buttons />);
    expect(
      await act(() => bridge.act({ id: "inc", action: "press" })),
    ).toMatchObject({ ok: true });
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(await bridge.act({ id: "off", action: "press" })).toMatchObject({
      error: { code: "disabled" },
    });
    expect(bridge.query({ id: "wipe" })[0].actions[0].confirm).toBe(
      "Wipes the count",
    );

    const wiped = bridge.act({ id: "wipe", action: "press" });
    const dialog = await screen.findByRole("alertdialog");
    expect(screen.getByRole("heading", { name: "Wipe?" })).toBeInTheDocument();
    // The title names the button already; no "Target: Wipe" line repeats it.
    expect(dialog).not.toHaveTextContent("Target");
    fireEvent.click(screen.getByRole("button", { name: "Wipe" }));
    expect(await wiped).toMatchObject({ ok: true });
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });

  it("offers no input actions on a read-only field, and copies maxLength into the schema", () => {
    const bridge = renderWith(
      <>
        <HvAgentInput agent={{ id: "ro" }} label="Locked" readOnly />
        <HvAgentInput
          agent={{ id: "short" }}
          label="Code"
          maxCharQuantity={4}
        />
      </>,
    );
    const [locked] = bridge.query({ id: "ro" });
    expect(locked.actions).toEqual([]);
    expect(locked.state).toMatchObject({ readOnly: true });
    const [code] = bridge.query({ id: "short" });
    expect(code.actions[0].input?.properties?.value).toEqual({
      type: "string",
      maxLength: 4,
    });
    expect(code.state).toMatchObject({ maxLength: 4 });
  });

  it("treats a password's value as secret everywhere", async () => {
    const confirm = vi.fn(async () => true);
    const bridge = createHvAgentBridge({ confirm });
    render(
      <HvProvider>
        <HvAgentProvider bridge={bridge} confirmDialog={false}>
          <HvAgentInput
            agent={{ id: "pw", confirm: "Changes the password" }}
            label="Password"
            type="password"
          />
        </HvAgentProvider>
      </HvProvider>,
    );
    await act(() =>
      bridge.act({ id: "pw", action: "setValue", input: { value: "s3cret" } }),
    );
    expect(screen.getByLabelText("Password")).toHaveValue("s3cret");
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ input: { value: "[redacted]" } }),
    );
    expect(bridge.history()[0].input).toEqual({ value: "[redacted]" });
    expect(JSON.stringify(bridge.snapshot())).not.toContain("s3cret");
  });

  it("takes id, label, description, confirm and hidden in one agent prop", () => {
    const bridge = renderWith(
      <>
        <HvAgentButton
          agent={{
            id: "save",
            label: "Save draft",
            description: "Saves the draft.",
            confirm: "Overwrites the draft",
          }}
        >
          Save
        </HvAgentButton>
        <HvAgentButton agent={{ id: "ghost", hidden: true }}>
          Ghost
        </HvAgentButton>
      </>,
    );
    expect(bridge.snapshot()).toMatchObject([
      {
        id: "save",
        label: "Save draft",
        actions: [
          {
            name: "press",
            description: "Saves the draft.",
            confirm: "Overwrites the draft",
          },
        ],
      },
    ]);
  });
});
