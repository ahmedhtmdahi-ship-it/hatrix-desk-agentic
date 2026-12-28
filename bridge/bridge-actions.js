// The actions this site shares with other agent sites. All three only read: the public services list, and
// checks that compute only from what the caller sends. They hold no visitor data, so every site may call them.
import { ACTIONS } from "../actions-common.js";

export function registerActions(actions) {
  for (const def of Object.values(ACTIONS)) actions.register({ ...def, availability: "bridge", callerOrigins: ["*"] });
}
