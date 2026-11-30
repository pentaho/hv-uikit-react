import { useEffect, useMemo, useState } from "react";
import { css } from "@emotion/css";
import {
  HvPagination,
  HvSection,
  HvSelect,
  HvTable,
  HvTableBody,
  HvTableCell,
  HvTableContainer,
  HvTableHead,
  HvTableHeader,
  HvTableRow,
  HvTag,
  HvTypography,
  theme,
  useHvFilters,
  useHvGlobalFilter,
  useHvPagination,
  useHvRowSelection,
  useHvTable,
  type HvTableColumnConfig,
} from "@pentaho/uikit-react-core";

import {
  HvAgentButton,
  HvAgentNode,
  HvAgentSearchInput,
  useHvAgent,
  useHvAgentBridge,
  useHvAgentTable,
  type HvAgentHistoryEntry,
} from "../src";
import { makeUsers, userRoles, type User, type UserRole } from "./users";

const classes = {
  toolbar: css({
    display: "flex",
    alignItems: "center",
    gap: theme.space.sm,
  }),
  list: css({
    display: "flex",
    flexDirection: "column",
    gap: theme.space.xs,
  }),
};

const columns: HvTableColumnConfig<User>[] = [
  { Header: "Name", accessor: "name" },
  { Header: "Email", accessor: "email" },
  { Header: "Role", accessor: "role" },
  { Header: "Status", accessor: "status" },
];

/** App code registering its own node: the role filter, with one action. */
function RoleFilter({
  value,
  onChange,
}: {
  value: UserRole | null;
  onChange: (value: UserRole | null) => void;
}) {
  const { ref } = useHvAgent({
    id: "role-filter",
    role: "filter",
    label: "Role",
    state: { value, options: userRoles },
    actions: {
      setValue: {
        label: "Filter by role",
        description: "Shows only users with this role; null shows every role.",
        input: {
          type: "object",
          properties: {
            value: { type: ["string", "null"], enum: [...userRoles, null] },
          },
          required: ["value"],
          additionalProperties: false,
        },
        run: ({ value: role }: { value: UserRole | null }) => onChange(role),
      },
    },
  });

  return (
    <HvSelect
      ref={ref}
      aria-label="Role"
      placeholder="All roles"
      value={value}
      onChange={(_event, role) => onChange(role ?? null)}
      options={userRoles.map((role) => ({ value: role, label: role }))}
    />
  );
}

export function UsersScreen() {
  const [users, setUsers] = useState(makeUsers);
  const [role, setRole] = useState<UserRole | null>(null);

  const table = useHvTable<User>(
    {
      columns,
      data: users,
      getRowId: (user: User) => user.id,
      autoResetFilters: false,
      autoResetGlobalFilter: false,
      autoResetSelectedRows: false,
      initialState: { pageSize: 8 },
    },
    useHvFilters,
    useHvGlobalFilter,
    useHvPagination,
    useHvRowSelection,
  );

  const agentTable = useHvAgentTable(table, {
    id: "users-table",
    label: "Users",
    rowLabel: (user) => user.name,
    maxRows: 10,
  });

  const { setFilter } = table;
  useEffect(() => setFilter?.("role", role ?? undefined), [role, setFilter]);

  const selected = table.selectedFlatRows?.map((row) => row.original) ?? [];
  const names = selected.map((user) => user.name).join(", ");
  const who =
    selected.length === 0
      ? "the selected users"
      : `${selected.length} user${selected.length === 1 ? "" : "s"} (${names})`;

  const deactivateLabel =
    selected.length === 0
      ? "Deactivate"
      : `Deactivate ${selected.length} user${selected.length === 1 ? "" : "s"}`;

  const deactivate = () => {
    const ids = new Set(selected.map((user) => user.id));
    setUsers((current) =>
      current.map((user) =>
        ids.has(user.id) ? { ...user, status: "Inactive" } : user,
      ),
    );
    table.toggleAllRowsSelected?.(false);
  };

  return (
    <HvAgentNode
      agent={{ id: "users-screen", role: "region", label: "User management" }}
    >
      <HvSection
        title={<HvTypography variant="title3">Users</HvTypography>}
        actions={
          <div className={classes.toolbar}>
            <HvAgentSearchInput
              agent={{ id: "user-search" }}
              aria-label="Search users"
              placeholder="Search users"
              onChange={(_event, value) =>
                table.setGlobalFilter?.(value || undefined)
              }
            />
            <RoleFilter value={role} onChange={setRole} />
            <HvAgentButton
              agent={{
                id: "deactivate",
                label: deactivateLabel,
                description: "Deactivates the selected users.",
                confirm: `Deactivates ${who}. They lose access until an admin reactivates them.`,
              }}
              variant="secondarySubtle"
              disabled={selected.length === 0}
              onClick={deactivate}
            >
              Deactivate
            </HvAgentButton>
          </div>
        }
      >
        <HvTypography variant="caption1">
          {`${table.rows.length} users · ${selected.length} selected`}
        </HvTypography>
        <HvTableContainer ref={agentTable.ref}>
          <HvTable {...table.getTableProps()}>
            <HvTableHead {...table.getTableHeadProps?.()}>
              {table.headerGroups.map((headerGroup) => (
                <HvTableRow
                  {...headerGroup.getHeaderGroupProps()}
                  key={headerGroup.getHeaderGroupProps().key}
                >
                  {headerGroup.headers.map((col) => (
                    <HvTableHeader
                      {...col.getHeaderProps()}
                      key={col.getHeaderProps().key}
                    >
                      {col.render("Header")}
                    </HvTableHeader>
                  ))}
                </HvTableRow>
              ))}
            </HvTableHead>
            <HvTableBody {...table.getTableBodyProps()}>
              {table.page.map((row) => {
                table.prepareRow(row);
                const { key, ...rowProps } = row.getRowProps();
                return (
                  <HvTableRow key={key} {...rowProps}>
                    {row.cells.map((cell) => (
                      <HvTableCell
                        {...cell.getCellProps()}
                        key={cell.getCellProps().key}
                      >
                        {cell.render("Cell")}
                      </HvTableCell>
                    ))}
                  </HvTableRow>
                );
              })}
            </HvTableBody>
          </HvTable>
        </HvTableContainer>
        <HvPagination {...table.getHvPaginationProps?.()} />
      </HvSection>
    </HvAgentNode>
  );
}

/** What agents did on this screen, from the bridge's history. */
export function AgentActivity() {
  const bridge = useHvAgentBridge();
  const [entries, setEntries] = useState<HvAgentHistoryEntry[]>([]);

  useEffect(
    () => bridge?.subscribe(() => setEntries(bridge.history())),
    [bridge],
  );

  const recent = useMemo(() => entries.toReversed(), [entries]);

  return (
    <HvSection
      title={<HvTypography variant="title4">Agent activity</HvTypography>}
    >
      {recent.length === 0 && (
        <HvTypography variant="caption1">No agent actions yet.</HvTypography>
      )}
      <div className={classes.list}>
        {recent.map((entry) => (
          <div key={entry.seq} className={classes.toolbar}>
            <HvTag
              label={entry.outcome}
              color={entry.outcome === "ok" ? "positive" : "negative"}
            />
            <HvTypography variant="caption1">
              {`${entry.agent}: ${entry.action} on ${entry.label ?? entry.id}${entry.confirm ? (entry.outcome === "ok" ? " · approved by a person" : " · needed a person") : ""}`}
            </HvTypography>
          </div>
        ))}
      </div>
    </HvSection>
  );
}
