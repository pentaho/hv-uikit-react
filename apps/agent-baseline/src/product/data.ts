/** Stand-in for the API this console would call. Shaped like a real response. */
export interface Pipeline {
  id: string;
  name: string;
  owner: string;
  status: "healthy" | "degraded" | "failed";
  lastRun: string;
  records: number;
}

export const pipelines: Pipeline[] = [
  {
    id: "plp-1042",
    name: "Sensor ingest — EU",
    owner: "M. Duarte",
    status: "healthy",
    lastRun: "14 min ago",
    records: 1_284_930,
  },
  {
    id: "plp-1039",
    name: "Telemetry rollup",
    owner: "A. Ferreira",
    status: "degraded",
    lastRun: "38 min ago",
    records: 402_118,
  },
  {
    id: "plp-1031",
    name: "Billing export",
    owner: "R. Nakamura",
    status: "healthy",
    lastRun: "1 h ago",
    records: 88_004,
  },
  {
    id: "plp-1027",
    name: "Asset reconciliation",
    owner: "M. Duarte",
    status: "failed",
    lastRun: "3 h ago",
    records: 0,
  },
  {
    id: "plp-1019",
    name: "Archive compaction",
    owner: "S. Oliveira",
    status: "healthy",
    lastRun: "6 h ago",
    records: 5_610_442,
  },
];

export const statusLabel: Record<Pipeline["status"], string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  failed: "Failed",
};
