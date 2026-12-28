# HATRIX Operations Desk — an open agentic website for small-company operations

A small Arabic-first site for owners and managers of startups and small companies whose work keeps getting late.
It lists the desk's services (diagnosis, sourced research report, one automated process, Arabic dashboard,
small business system) with what you receive and how it is accepted. No prices are published: they follow a diagnosis.

Two agents run in the visitor's browser on the visitor's own LLM key, following the
[Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md):

| Agent | Tools |
| --- | --- |
| `hatrix_desk` (front) | `website_get_services`, `ops_analyst`, the partner network **Sabqa** |
| `ops_analyst` | `website_check_orders` (late orders in a pasted table), `website_draft_sop` (SOP draft from the visitor's steps) |

All three site actions only read. The assistant cannot send messages, book meetings, quote prices or store data.

**Live:** https://hatrix-desk.pages.dev/

## Linked site: Sabqa

When a visitor is hiring or training someone for operations, data or automation work, the desk asks
**Sabqa — مكتبة المجالات** (`sabqa_guide`) which skills and portfolio projects that person should show.

- The partner is `https://ahmedhtmdahi-ship-it.github.io/sabqa-agentic/sabqa_guide`, on another origin than this site,
  so the browser keeps the visitor's key away from it and the consent card is shown.
- To work locally, put a local Sabqa address in `hatrix_desk.hocon` (tools and `link_labels`), in `agent-manifest.json`
  `allowed_peers` and in `data/services.json`, then rebuild with `build_network.mjs`.
- The consent card shows Sabqa's label, its host and the first 140 characters of the request before any contact.
  **Always allow** skips the card for that host until the page is reloaded.
- A request names a role only. The assistant is told never to put names, emails, phone numbers or booking codes in it;
  the runtime does not filter it, so the visitor checks it on the card.
- Sabqa's network runs in this browser on the visitor's key, with only the reads Sabqa's bridge shares. A call costs
  more than the card's token estimate.

## Check it

```shell
node --test "tests/*.test.mjs"
node conformance/check_site.mjs http://localhost:8081/ --local-site --scripted-only   # from cognizant-ai-labs/agentic-web
```

## License

Apache-2.0. The `runtime/` folder keeps its own license (`runtime/LICENSE.txt`). Example tables are fictional.
