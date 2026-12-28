// Registers the desk's operations with the agent runtime (agent-manifest.json actions.module).
import { ACTIONS } from "./actions-common.js";

export function registerActions(actions) {
  for (const def of Object.values(ACTIONS)) actions.register({ ...def });
}
