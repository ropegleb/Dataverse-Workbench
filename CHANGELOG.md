# Dataverse Workbench 1.2.0

- Add a bilingual Administration panel with Environment Info, System Jobs, Plugin Trace Log Viewer, User Inspector, Compare Users, Check Record Access and Record Compare.
- Link logs by correlation ID and support optional 15-second refresh.
- Compare readable saved data, direct roles, teams and returned privileges. Distinguish failed access checks from missing grants.

## 1.1.3

- Apply the caller header using tab-specific Chrome session rules throughout verification. Limit verification to one exact read-only endpoint at a time.
- Check the Dataverse current-user filter if WhoAmI reports the original owner. Reject denials and unexpected identities.
- Include Web API frame requests in the active rule and bypass the browser cache on reload.

## 1.1.2

- Distinguish access denials, session changes, unexpected identities and Chrome rule failures in the impersonation dialog. Include available error codes and request IDs without displaying the raw service response.
- Verify the selected user with MSCRMCallerID if CallerObjectId is ignored or explicitly unsupported. Do not retry an access denial or an unrelated identity.
- Verify the originating account and organization before starting a session.

## 1.1.1

- Open All Fields and Option Sets over the current form, with optional detachment to a new tab.
- Display compact Web API properties, annotations, lookup links and searchable choice groups with quick navigation.
- Add clickable logical name badges below supported labels with copy feedback and automatic restoration after re-rendering.

## 1.1.0

- Replaced the single launch button with a compact bilingual menu. Added reversible logical labels, God Mode, record links and IDs.
- Added searchable All Fields and Option Sets inspectors with saved values, lookup IDs and selected choice codes.
- Added opt-in per-tab Dataverse delegation, WhoAmI checks, visible identity indicators, Stop and automatic cleanup. This uses the declarativeNetRequestWithHostAccess permission.
- Added a packaged Chromium test with a synthetic form and a local HTTPS server.

## 1.0.11

- Fixed false Dynamics export failures when a workbook contains extra hidden columns or gaps between fields.
- Added a review of the actual headers when the visible field count differs. You can save the original XLSX after the ID and service cell checks pass.

## 1.0.10

- Dynamics export now includes read-only fields and lookup columns for reference. The dialog distinguishes editable fields from reference values.
- Page and selection exports keep lookup joins and the original filter groups. Checks for duplicate or mismatched IDs still apply.
- Workbook validation now handles implicit cell coordinates, custom worksheet paths and additional reference sheets. The dialog identifies specific validation failures.

## 1.0.9

- Added a separate Excel export for Dynamics re-import, with a preview of editable primary fields and exclusions.
- Added checks for multiplying joins, duplicate or missing IDs, incomplete files and missing hidden service columns. Workbench keeps the original workbook from Dynamics.

## 1.0.8

- Replaced bulk ID copying with per-row actions to copy the GUID, copy the record link or open the record. Click the primary name in any column position to open the same record in a new tab.
- Added logical field name copying to result headers and the column editor. Copying leaves sorting unchanged.
- Separated the Technical switch from the Formatted, Raw and Both value selector. Row selection remains available for export.

## 1.0.7

- Added a searchable Lookup fields source in Columns for direct many-to-one relationships. Select target fields without creating filter cards.
- Lookup projections use outer joins, preserve rows with empty lookups and survive Clear filters. Removing the last field removes the generated join.

## 1.0.6

- The table picker now wraps display and logical names on separate lines. Schema names remain searchable and appear on hover.
- Scrolling through long lists reveals additional matches beyond the first 120.

## 1.0.5

- Choose the main table or a specific relationship before adding a column, grouping or calculation. Each relationship opens its own field list from Choose columns.
- Added No matches for finding records without matching related rows. Conditions inside the relationship narrow which rows count as matches.
- The relationship card now shows simple post-join filters. Complex groups retain their original scope. Related grid headings include the source table.

## 1.0.4

- Related table names now wrap on their own line. The relationship type and field appear below the name. Search still matches logical table names and relationship schema names.

## 1.0.3

- Added filter-only relationships for finding parent records without multiplying rows. New one-to-many and many-to-many relationships default to this mode. Existing inner and outer joins keep their behavior.
- Added a searchable relationship selector, join field labels and a dedicated FetchXML alias editor. The column picker hides fields inside filter-only relationships.
- Moved the duplicate removal explanation to the question mark next to the checkbox. Relationship modes also have contextual help.

## 1.0.2

- Expanded FetchXML to OData filter conversion, including OlderThanXMonths, relative and fiscal dates, sets, ranges, hierarchy and identity functions. Conversion messages explain why an exact URL is unavailable.
- View identifiers are removed from local XML, including XML-only queries. Source views are unchanged.
- Choice fields display localized labels and codes. Relationship controls describe which parent rows to keep.
- The column editor now separates individual rows and summaries. It explains duplicate removal and previews the grouped result columns. Changes apply on Done.
- Save, rename, confirmations and notices use application dialogs. Chrome still controls the warning when leaving a tab with unsaved work.

## 1.0.1

System and personal views with savedqueryid or userqueryid open in the visual builder when their clauses are supported. View XML is indented, linked metadata loads before validation, and changing views clears previous results. Reload the unpacked extension and reopen Advanced Find to use this build.

## 1.0.0

Initial local release candidate for desktop Chrome. Includes the signed-in app launcher, Advanced Find workspace, visual filters, related entities, FetchXML, conservative OData conversion, aggregation, technical values and local XLSX, CSV and JSON export. English and Russian interfaces include light, dark and system themes.

Extract the extension ZIP and use Load unpacked on chrome://extensions where policy allows. See INSTALL.md. Live Dataverse validation remains outstanding. See LIMITATIONS.md before deployment.
