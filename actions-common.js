// Action definitions shared by the page (site-actions.js) and the bridge (bridge/bridge-actions.js).
// All three only read: they compute from what the caller sends, or return the public services list.
import { App } from "./script.js";

export const ACTIONS = {
  get_services: {
    name: "get_services",
    description: "Read the desk's services (id, name, who it is for, what you receive, how it is accepted, limits), the note that prices come after a diagnosis, the contact line, the partner Sabqa's page link, and what this site does not do. Call it before answering what the desk offers.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => App.page.getServices(),
  },
  check_orders: {
    name: "check_orders",
    description: "Count late orders in a table the visitor pasted, with the header id, created, due, done (dates YYYY-MM-DD; done empty when open), as of a date. Returns totals, on-time rate, open and overdue orders with their ids, and skipped rows. Changes nothing and stores nothing. Pass the table text unchanged.",
    effect: "read",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["csv", "as_of"],
      properties: {
        csv: { type: "string", maxLength: 200000, description: "The table exactly as the visitor pasted it." },
        as_of: { type: "string", maxLength: 10, description: "The day to count overdue orders against: YYYY-MM-DD or day/month/year." },
      },
    },
    execute: (a) => App.page.checkOrders(a.csv, a.as_of),
  },
  draft_sop: {
    name: "draft_sop",
    description: "Turn a process the visitor described into a short SOP draft in Markdown: title, trigger, owner role and numbered steps. Changes nothing. Use the visitor's own steps; never add steps they did not give.",
    effect: "read",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["title", "steps"],
      properties: {
        title: { type: "string", maxLength: 120, description: "The process name." },
        trigger: { type: "string", maxLength: 200, description: "When the process starts, if the visitor said." },
        owner: { type: "string", maxLength: 80, description: "The role that owns it, never a person's name." },
        steps: { type: "array", minItems: 2, maxItems: 30, items: { type: "string", maxLength: 300 }, description: "The steps in order." },
      },
    },
    execute: (a) => App.page.draftSop(a.title, a.trigger, a.owner, a.steps),
  },
};
