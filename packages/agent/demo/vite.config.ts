import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The demo app: `npm run demo -w packages/agent`, then open the printed URL.
export default defineConfig({
  root: import.meta.dirname,
  resolve: { conditions: ["@uikit/source"] },
  plugins: [react()],
});
