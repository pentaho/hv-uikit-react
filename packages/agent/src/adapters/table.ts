import {
  HvAgentActionError,
  type HvAgentActions,
  type HvAgentJson,
} from "../types";
import { useHvAgent, type HvAgentNodeHandle } from "../useHvAgent";

interface TableRowLike<D> {
  id: string;
  original: D;
  isSelected?: boolean;
}

/** The parts of a `useHvTable` instance the adapter reads and calls. */
export interface HvAgentTableLike<D extends object> {
  rows: TableRowLike<D>[];
  preFilteredRows?: TableRowLike<D>[];
  page?: TableRowLike<D>[];
  selectedFlatRows?: TableRowLike<D>[];
  pageCount?: number;
  state: {
    pageIndex?: number;
    pageSize?: number;
    globalFilter?: any;
    filters?: { id: string; value: any }[];
    sortBy?: { id: string; desc?: boolean }[];
  };
  allColumns?: {
    id?: string;
    Header?: unknown;
    canFilter?: boolean;
    canSort?: boolean;
  }[];
  gotoPage?(pageIndex: number): void;
  setGlobalFilter?(value: any): void;
  setFilter?(columnId: string, value: any): void;
  setSortBy?(sortBy: { id: string; desc?: boolean }[]): void;
  toggleRowSelected?(rowId: string, set?: boolean): void;
  toggleAllRowsSelected?(value?: boolean): void;
}

export interface UseHvAgentTableOptions<D extends object> {
  id: string;
  label: string;
  description?: string;
  /** Every table action needs a person: `true` or the sentence they see. */
  confirm?: boolean | string;
  /** Leaves the table out of what the agent sees. */
  hidden?: boolean;
  /** How a row is named to the agent (and in confirmations). Defaults to the row's first text value. */
  rowLabel?: (row: D) => string;
  /** How many rows to list in the state. Defaults to 20. */
  maxRows?: number;
}

const defaultRowLabel = (row: object) => {
  const text = Object.values(row).find((value) => typeof value === "string");
  return typeof text === "string" ? text : undefined;
};

const headerOf = (column: { id: string; Header?: unknown }) =>
  typeof column.Header === "string" ? column.Header : column.id;

/**
 * Makes a `useHvTable` instance agent-visible: rows summary, page, filters,
 * sort and selection as state, and, for the plugins the table uses, the
 * actions `selectRows`, `clearSelection`, `setPage`, `search`, `setFilter` and `sortBy`.
 *
 * @example
 * const table = useHvTable({ columns, data }, useHvGlobalFilter, useHvPagination, useHvRowSelection);
 * const { ref } = useHvAgentTable(table, { id: "users-table", label: "Users", rowLabel: (user) => user.name });
 * return <HvTableContainer ref={ref}>...</HvTableContainer>;
 */
export function useHvAgentTable<D extends object>(
  table: HvAgentTableLike<D>,
  {
    id,
    label,
    description,
    confirm,
    hidden,
    rowLabel,
    maxRows = 20,
  }: UseHvAgentTableOptions<D>,
): HvAgentNodeHandle {
  const nameOf = (row: TableRowLike<D>) =>
    (rowLabel ? rowLabel(row.original) : defaultRowLabel(row.original)) ??
    row.id;

  const { state } = table;
  const rows = table.rows;
  const visible = (table.page ?? rows).slice(0, maxRows);
  const selected =
    table.selectedFlatRows ?? rows.filter((row) => row.isSelected);
  // The selection, expand and actions columns that the Hv plugins add are UI, not data.
  const columns = (table.allColumns ?? []).filter(
    (column): column is typeof column & { id: string } =>
      !!column.id && !column.id.startsWith("_hv_"),
  );
  const filterable = columns
    .filter((column) => column.canFilter !== false)
    .map((column) => column.id);
  const sortable = columns
    .filter((column) => column.canSort !== false)
    .map((column) => column.id);

  /** Rows by id, else by label. A label that names several rows is ambiguous: use ids. */
  const findRows = (refs: string[]) => {
    const missing: string[] = [];
    const ambiguous: string[] = [];
    const found = refs.map((ref) => {
      const byId = rows.find((row) => row.id === ref);
      if (byId) return byId;
      const lower = ref.toLowerCase();
      const named = rows.filter((row) => nameOf(row).toLowerCase() === lower);
      if (named.length > 1) {
        ambiguous.push(
          `"${ref}" names ${named.length} rows: ${named.map((row) => row.id).join(", ")}`,
        );
      }
      if (named.length === 0) missing.push(ref);
      return named[0];
    });
    if (ambiguous.length > 0) {
      throw new HvAgentActionError(
        "ambiguous",
        `${ambiguous.join("; ")}. Use row ids.`,
        ambiguous,
      );
    }
    if (missing.length > 0) {
      const names = rows.slice(0, 20).map(nameOf);
      throw new Error(
        `No row ${missing.map((ref) => `"${ref}"`).join(", ")} in ${label}. Rows: ${names.join(", ")}${rows.length > names.length ? "..." : ""}.`,
      );
    }
    return found as TableRowLike<D>[];
  };

  const actions: HvAgentActions = {};

  if (table.toggleRowSelected) {
    actions.selectRows = {
      label: "Select rows",
      description:
        "Selects rows by id, or by label when only one row has it. mode replace (default) clears the selection first; add and remove change it.",
      input: {
        type: "object",
        properties: {
          rows: { type: "array", items: { type: "string" }, minItems: 1 },
          mode: { type: "string", enum: ["replace", "add", "remove"] },
        },
        required: ["rows"],
        additionalProperties: false,
      },
      run: ({
        rows: refs,
        mode = "replace",
      }: {
        rows: string[];
        mode?: string;
      }) => {
        const targets = findRows(refs);
        if (mode === "replace") table.toggleAllRowsSelected?.(false);
        targets.forEach((row) =>
          table.toggleRowSelected?.(row.id, mode !== "remove"),
        );
        return {
          [mode === "remove" ? "unselected" : "selected"]: targets.map(nameOf),
        };
      },
    };
    actions.clearSelection = {
      label: "Clear selection",
      description: "Unselects every row.",
      run: () => {
        table.toggleAllRowsSelected?.(false);
      },
    };
  }

  if (table.gotoPage && table.pageCount != null) {
    actions.setPage = {
      label: "Go to page",
      description: `Shows page n, from 1 to ${table.pageCount}.`,
      input: {
        type: "object",
        properties: {
          page: {
            type: "integer",
            minimum: 1,
            maximum: Math.max(1, table.pageCount),
          },
        },
        required: ["page"],
        additionalProperties: false,
      },
      run: ({ page }: { page: number }) => {
        table.gotoPage?.(page - 1);
        return { page };
      },
    };
  }

  if (table.setGlobalFilter) {
    actions.search = {
      label: "Search",
      description:
        "Keeps the rows with this text in any column. An empty string shows all rows.",
      input: {
        type: "object",
        properties: { value: { type: "string" } },
        required: ["value"],
        additionalProperties: false,
      },
      run: ({ value }: { value: string }) => {
        table.setGlobalFilter?.(value || undefined);
      },
    };
  }

  if (table.setFilter && filterable.length > 0) {
    actions.setFilter = {
      label: "Filter column",
      description:
        "Filters one column by a value. null removes that column's filter.",
      input: {
        type: "object",
        properties: {
          column: { type: "string", enum: filterable },
          value: { type: ["string", "number", "boolean", "null"] },
        },
        required: ["column", "value"],
        additionalProperties: false,
      },
      run: ({
        column,
        value,
      }: {
        column: string;
        value: string | number | boolean | null;
      }) => {
        table.setFilter?.(column, value ?? undefined);
      },
    };
  }

  if (table.setSortBy && sortable.length > 0) {
    actions.sortBy = {
      label: "Sort",
      description:
        "Sorts by one column, ascending unless desc is true. column null removes the sort.",
      input: {
        type: "object",
        properties: {
          column: { type: ["string", "null"], enum: [...sortable, null] },
          desc: { type: "boolean" },
        },
        required: ["column"],
        additionalProperties: false,
      },
      run: ({
        column,
        desc = false,
      }: {
        column: string | null;
        desc?: boolean;
      }) => {
        table.setSortBy?.(column ? [{ id: column, desc }] : []);
      },
    };
  }

  const pageIndex = state.pageIndex ?? 0;

  return useHvAgent({
    id,
    role: "table",
    label,
    description,
    confirm,
    hidden,
    state: {
      rowCount: rows.length,
      ...(table.preFilteredRows &&
        table.preFilteredRows.length !== rows.length && {
          totalRows: table.preFilteredRows.length,
        }),
      ...(table.pageCount != null && {
        page: pageIndex + 1,
        pageCount: table.pageCount,
        pageSize: state.pageSize,
      }),
      columns: columns.map((column) => ({
        id: column.id,
        header: headerOf(column),
      })),
      ...(state.globalFilter && { search: String(state.globalFilter) }),
      ...(state.filters?.length && {
        filters: state.filters.map(({ id: column, value }) => ({
          column,
          value: value as HvAgentJson,
        })),
      }),
      ...(state.sortBy?.length && {
        sortBy: state.sortBy.map(({ id: column, desc }) => ({
          column,
          desc: !!desc,
        })),
      }),
      selected: {
        count: selected.length,
        rows: selected.slice(0, maxRows).map(nameOf),
      },
      visibleRows: visible.map((row) => ({
        id: row.id,
        label: nameOf(row),
        selected: !!row.isSelected,
      })),
    },
    actions,
  });
}
