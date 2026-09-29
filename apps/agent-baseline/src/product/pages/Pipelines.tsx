import { useMemo, useState } from "react";
import {
  HvEmptyState,
  HvInput,
  HvOption,
  HvSelect,
  HvTable,
  HvTableBody,
  HvTableCell,
  HvTableContainer,
  HvTableHead,
  HvTableRow,
  HvTag,
  HvTypography,
} from "@pentaho/uikit-react-core";
import { Search } from "@pentaho/uikit-react-icons";

import { pipelines, statusLabel, type Pipeline } from "../data";

type Filter = "all" | Pipeline["status"];

/** Semantic tags rather than coloured text: the state is readable without colour. */
const STATUS_TAG: Record<
  Pipeline["status"],
  "positive" | "warning" | "negative"
> = {
  healthy: "positive",
  degraded: "warning",
  failed: "negative",
};

export function Pipelines() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Filter>("all");

  const rows = useMemo(
    () =>
      pipelines.filter(
        (p) =>
          (status === "all" || p.status === status) &&
          p.name.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [query, status],
  );

  return (
    <div className="flex flex-col gap-md">
      <HvTypography variant="title3" component="h1">
        Pipelines
      </HvTypography>

      <div className="flex gap-sm items-end flex-wrap">
        <HvInput
          label="Search"
          placeholder="Filter by name"
          value={query}
          onChange={(_evt, value) => setQuery(value)}
          className="w-260px"
        />
        <HvSelect
          label="Status"
          value={status}
          onChange={(_evt, value) => setStatus(value as Filter)}
          className="w-180px"
        >
          <HvOption value="all">All</HvOption>
          <HvOption value="healthy">Healthy</HvOption>
          <HvOption value="degraded">Degraded</HvOption>
          <HvOption value="failed">Failed</HvOption>
        </HvSelect>
      </div>

      {rows.length === 0 ? (
        <HvEmptyState
          icon={<Search />}
          title="No pipelines match"
          message="Clear the search or pick a different status."
        />
      ) : (
        <HvTableContainer>
          <HvTable>
            <HvTableHead>
              <HvTableRow>
                <HvTableCell>Name</HvTableCell>
                <HvTableCell>Owner</HvTableCell>
                <HvTableCell>Status</HvTableCell>
                <HvTableCell>Last run</HvTableCell>
                <HvTableCell align="right">Records</HvTableCell>
              </HvTableRow>
            </HvTableHead>
            <HvTableBody>
              {rows.map((p) => (
                <HvTableRow key={p.id}>
                  <HvTableCell>{p.name}</HvTableCell>
                  <HvTableCell>{p.owner}</HvTableCell>
                  <HvTableCell>
                    <HvTag
                      type="semantic"
                      color={STATUS_TAG[p.status]}
                      label={statusLabel[p.status]}
                    />
                  </HvTableCell>
                  <HvTableCell>{p.lastRun}</HvTableCell>
                  <HvTableCell align="right">
                    {p.records.toLocaleString("en-GB")}
                  </HvTableCell>
                </HvTableRow>
              ))}
            </HvTableBody>
          </HvTable>
        </HvTableContainer>
      )}
    </div>
  );
}
