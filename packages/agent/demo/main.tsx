import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { css } from "@emotion/css";
import {
  HvContainer,
  HvGrid,
  HvProvider,
  theme,
} from "@pentaho/uikit-react-core";

import {
  createHvAgentBridge,
  getHvModelContext,
  HvAgentProvider,
  registerHvAgentTools,
} from "../src";
import { AgentActivity, UsersScreen } from "./UsersScreen";
import { installWebMcpShim } from "./webmcp-shim";

// A browser without WebMCP gets the demo's stand-in host.
if (!getHvModelContext()) installWebMcpShim();

const bridge = createHvAgentBridge({
  // The app decides what agents may do at all. Here a browser's agent can't set
  // column filters directly; it uses the Role filter, as a person would.
  allow: (request) =>
    !(request.agent === "webmcp" && request.action === "setFilter"),
});

const page = css({ paddingBlock: theme.space.md });

function App() {
  useEffect(() => registerHvAgentTools(bridge), []);

  return (
    <HvProvider>
      <HvAgentProvider bridge={bridge}>
        <HvContainer maxWidth="xl" className={page}>
          <HvGrid container spacing={2}>
            <HvGrid size={{ xs: 12, lg: 9 }}>
              <UsersScreen />
            </HvGrid>
            <HvGrid size={{ xs: 12, lg: 3 }}>
              <AgentActivity />
            </HvGrid>
          </HvGrid>
        </HvContainer>
      </HvAgentProvider>
    </HvProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
