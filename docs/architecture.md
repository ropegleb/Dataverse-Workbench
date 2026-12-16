# Architecture

## Launch and connection

Manifest V3 has two React entry pages and a local export worker. The action popup checks the active tab once. It stores a binding in chrome.storage.session and opens an extension tab with a random handle. The workspace resolves that handle on startup. No background service worker, externally connectable endpoint, page message listener or dynamic code loader is required.

[Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) grants temporary origin access after invocation. [Chrome scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting) targets frame 0 in the isolated world. src/bridge.ts accepts a closed union of operations and constructs its own relative v9.2 GET paths. The frame verifies origin and path. WhoAmI checks organization and user before each operation and again after a row response. The adapter aborts a running fetch by its request UUID. Closing or changing the source interrupts the binding. Recovery requires explicit selection of Reconnect and a matching authenticated environment.

The client uses [metadata queries](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/query-metadata-web-api) for sets, keys, names, typed attributes, options and relationships. Cached definitions are keyed by identity and language within a workspace for 15 minutes. Refresh invalidates the cache. The signed-in user's security roles determine results.

## Advanced Find

- src/find/query.ts contains a DOM-independent application model and a portable XML parser using xmldom. It walks child elements, allowlists supported shapes and rejects declarations and entity definitions. Unsupported markup stays in the original string. The builder never silently converts an unknown filter into a broader query.
- The editor keeps the last representable model and the XML draft separately. Each query tab owns its draft, result snapshot, paging cookies, display settings and cancellation controller. The visual builder edits a cloned model. Results are only replaced after a successful, current request.
- [Linked entities](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/fetchxml/join-tables) have aliases. Filters within a link constrain matching rows. Choosing an alias-qualified field in the parent filter evaluates it after the join. N:N uses a metadata-supplied intersect entity.
- [Paging](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/fetchxml/page-results) adds a primary key tiebreaker for regular projections. Aggregate and distinct queries preserve their projection. The grid can open only returned, valid parent identifiers.
- Export projects raw and formatted values into inert strings or numbers. XLSX uses OOXML inline strings. CSV prefixes potentially executable values. The worker constructs files in memory.
- The Vite dev branch imports src/fixtures.ts. Production builds eliminate it. Browser tests load the extracted production ZIP, invoke the action through Chromium DevTools, and fulfill HTTPS requests locally.

## Add a built-in tool

1. Create a module with a default React component taking ToolProps from src/registry.ts. Use its read-only client and language, useT for labels, and shared styling and dialogs.
2. Register a unique id, both localized names, a Fluent icon, availability predicate, required client methods and a lazy import in tools. The launcher and header use available() to filter this registry.
3. Keep domain-specific logic in the tool directory. Extend the shared transport only with narrowly typed, validated read operations. Scope any private storage with scope(client.env).
4. Extend the test-only registration example in tests/workbench.test.ts and exercise the packaged launcher. Do not ship unfinished entries.
