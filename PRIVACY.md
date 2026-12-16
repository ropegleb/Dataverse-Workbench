# Privacy

The extension reads Dataverse through the signed-in source tab and existing Dataverse permissions. Chrome supplies cookies to same-origin requests. No code reads credentials, impersonates users, sends telemetry or uploads data to an extension server. The extension does not modify Dataverse records or views.

- **Memory** holds result rows, metadata, paging cookies and draft queries. Closing the workspace discards them. Opening a record creates a normal browser navigation that can enter browser history.
- **Chrome session storage** holds a random handle mapped to source tab ID, origin, organization ID and user ID for the browser session. The workspace URL contains only a tool identifier and opaque handle.
- **Extension local storage** holds language and theme, explicitly saved query names and FetchXML and, when enabled, up to 30 recent distinct queries. Keys include the origin, organization and user. Queries may contain identifiers and sensitive conditions. These values are neither encrypted by the extension nor synchronized through Chrome sync. Avoid shared browser profiles.
- **Clear data** in Saved and History using Delete or Clear list. Turning history off stops new entries. Clear existing history separately. Uninstalling removes extension storage.
- **Exports and clipboard** leave the extension when requested. Manage exported files, copied values, downloaded XML and URL sharing under your organization's rules. Browser, network and Dataverse administrators may have their own logs.

See [Security](SECURITY.md) for private reporting.
