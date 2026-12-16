# Local implementation report

| Area | Implemented | Evidence and remaining checks |
| --- | --- | --- |
| Chrome extension | MV3 popup, registry, full workspace, Layers icons, bundled dependencies and local worker | Chromium loaded the extracted archive and invoked the real action. The registry test adds a second tool only in tests. |
| Connection | Temporary access, validated app host, top frame, session handle, organization and user checks, GET reads, cancellation, retries and explicit reconnect | Browser automation intercepted all Dataverse traffic locally. No live environment was available. |
| Workspace | Independent tabs, duplicate, rename, dirty prompt, local saves, delete and opt-in history, system and personal views | Browser test saves and reopens a query, checks isolation and handles denied access. Real view variations require tenant testing. |
| Discovery | Table names and keys from metadata, localized fields, typed options, lookup targets and relationship definitions, expiring cache and refresh | Simulated metadata exercises the transport. Large catalogs, N:N and polymorphic lookups need tenant verification. |
| Builder | Recursive filters, alias-aware conditions, three relationship directions, inner and outer links, distinct, projection and multi-sort | Round-trip tests cover intersect joins and post-join conditions. Browser test exercises a contact join, nested OR, group creation and column changes. |
| Values | Type-aware operators and inputs, relative dates, multi-value filters, target selection and debounced lookup, raw, formatted and both modes | Automated checks include leap days, invalid dates, false, zero, GUIDs and technical display. See the manual matrix for time zones. |
| XML and aggregation | Highlighted editor, import, download, copy, last representable model, XML-only fallback, group/date/count/distinct and numeric functions | Unit tests and browser checks cover escaping, rejection of declarations, unknown clauses and grouped count. Dataverse remains the final query validator. |
| OData | Metadata-derived Web API URL for supported single-table queries | Tests cover escaping and explicit refusal. See limitations for unsupported clauses. |
| Results | Cookie paging, query snapshots, stale suppression, cancellation, sticky header, resize, pin, visibility, selection, preview, copy and record links | Browser checks include two pages, late responses, source closure, no record links for aggregate rows and reopening the correct organization. |
| Export | Local worker, selected/page/all scopes, three formats, progress, cancellation and partial result handling | Unit tests inspect all formats. Chromium downloads and inspects XLSX. Desktop Excel and large live exports are unverified. |
| Design | English and Russian, system/light/dark themes, keyboard controls, resizable query area and maximized grid | Inspected synthetic screenshots at 1366 × 768, 1280 × 720, 1920 × 1080 and 740 × 720. Full accessibility audit outstanding. |
| Distribution | Local package, SHA-256, version ordering tests, pinned CI actions and tag workflow, installation and privacy documentation | Local commands below. No push, tag, hosted workflow, release or store submission. License remains proposed. |

## Local checks

Run npm ci, npm run typecheck, npm run lint, npm test, npm run package and npm run smoke. The suite contains 42 unit and integration cases plus a packaged Chromium scenario. The smoke test requires the Chromium installed by npx playwright install chromium. It captures [desktop](images/workspace.png), [Russian dark](images/dark-ru.png), [raw values](images/raw.png), [narrow](images/narrow.png), [XML diagnostics](images/xml-error.png) and [nested query](images/nested.png) views.

The browser scenario loads a system view, then imports a deterministic nested query, returns to the builder, sorts and pages, opens the source record, saves and reopens the query, changes a relative filter in FetchXML and exports all pages. Its synthetic server exercises responses and paging. It does not independently establish Dataverse filter semantics. Use the [live checklist](verification.md) before deployment.
