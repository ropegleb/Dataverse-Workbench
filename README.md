<img src="Dataverse-Workbench-Layers/icons/icon128.png" width="72" alt="Dataverse Workbench Layers logo">

# Dataverse Workbench

A Chrome extension for Dynamics 365 and Power Apps model-driven apps on Dataverse Online. Open **Advanced Find** from a signed-in app, build filters, inspect the matching records and export data locally. The workspace stays bound to the source tab and account.

![Advanced Find on synthetic account data](docs/images/workspace.png)

## Install and start

The extension is distributed as an unpacked Chrome extension through [GitHub Releases](https://github.com/ropegleb/Dataverse-Workbench/releases/latest). Live tenant validation is pending.

1. Under **Assets**, download `dataverse-workbench-v1.2.0.zip` and its matching `.sha256` file from [v1.2.0](https://github.com/ropegleb/Dataverse-Workbench/releases/tag/v1.2.0). The GitHub source archives contain the project files. For a local build use `npm ci` and `npm run package` with Node 24.14.0.
2. Verify the checksum and extract the ZIP. Open `chrome://extensions`, enable Developer mode where allowed and click **Load unpacked**. Pick the directory containing `manifest.json`. Local builds can load `dist/` directly.
3. Sign in to a supported model-driven app on its organization domain. Click the extension and select **Advanced Find**. Keep the source tab open.
4. Use the gear for English or Russian and light, dark or system appearance. Use **Saved** for explicit local saves. **History** is opt-in.

[Installation, updating and removal](docs/INSTALL.md) · [Limitations](docs/LIMITATIONS.md) · [Manual acceptance checks](docs/verification.md)

## Administration

Open the extension on a Dynamics tab and choose [Administration](docs/images/admin-ru.png). The seven tools share an in-page dialog. Choose another tool in the sidebar or press Escape to return to Dynamics. The panel only reads data. It never assigns roles, grants access, edits rows, cancels jobs or changes tracing settings.

| Tool | How to use it |
| --- | --- |
| [Environment Info](docs/images/environment-ru.png) | Copy the environment URL, Web API URL, organization, environment, tenant and application IDs, version and current user details. |
| [System Jobs](docs/images/jobs-ru.png) | Filter by name, status, table, message, time or correlation ID. Open a job to inspect its owner, timings and errors. |
| [Plugin Trace Log Viewer](docs/images/traces-ru.png) | Inspect exceptions, trace text, depth and duration. Jump to jobs with the same correlation ID. Enable 15-second refresh while monitoring a visible tab. |
| [User Inspector](docs/images/user-ru.png) | Search by name, email or GUID. Review profile settings, direct roles, teams and privileges. |
| [Compare Users](docs/images/users-ru.png) | Pick two users and inspect differences across those four categories. Turn off **Differences only** to see shared entries. |
| [Check Record Access](docs/images/access-ru.png) | On a saved record, choose a user. Workbench requests the server's [record rights](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/reference/retrieveprincipalaccess?view=dataverse-latest). An unavailable result is separate from a denial. |
| [Record Compare](docs/images/compare-ru.png) | On a saved record, choose another row from the same table by name prefix, GUID or same-environment URL. Compare readable saved values including raw choice codes and polymorphic lookup targets. |

The journals start with the latest 100 matches for the past day and can load up to 500. Use narrower filters for older events. Follow **Same correlation** to isolate one operation. Related events may have expired or may never have been recorded.

Microsoft documents a [team privilege depth limitation](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/reference/retrieveuserprivileges?view=dataverse-latest). Team privileges can be reported at Basic depth. Use **Check Record Access** for a specific record. Field security, business rules and table-level create access are separate checks.

## Record tools

Open a record and click the Workbench icon. The [compact launcher](docs/images/launcher-ru.png) works in English and Russian. Advanced Find and user selection also work on list pages.

**All Fields** and **Option Sets** open over the current Dynamics form. Switch between them in the dialog, press Escape to return to the form, or select **New tab** for a separate inspector. Both views show saved data. Changes you have not saved stay on the form.

| Action | Result |
| --- | --- |
| [Logical names](docs/images/logical-ru.png) / Clear names | Show a badge below each supported field label. Click a badge to copy the logical name. Clear removes the badges. |
| God Mode | Toggle visibility, disabled controls and client-side required fields where the form API and field permissions allow. Switching off restores the previous settings. This does not save a record. |
| Copy URL / Record ID | Copy an app-aware record URL or view and copy the GUID. |
| [All Fields](docs/images/fields-ru.png) | Search Web API names and saved values, hide empty rows and open referenced records. Formatted values, lookup targets and navigation properties appear alongside their API keys. |
| [Option Sets](docs/images/options-ru.png) | Jump to any choice column from the left menu. Search labels and codes. Saved choices have a check mark. On a new record this shows metadata only. |

### Impersonate a user

Save your work first. Choose **Impersonate**, find an enabled user by name or email and confirm **Start and reload**. Turn off any other impersonation session on this tab first. Workbench checks the effective user with WhoAmI and, if it returns your own ID, the Dataverse current-user filter. A successful switch reloads the tab without its browser cache. The [popup](docs/images/delegation-ru.png), extension badge and source tab indicate the active session. Choose **Stop** in the same popup to end it. Switching users disconnects workspaces bound to that tab.

**This affects matching Web API requests from the entire source tab, including saves made in Dynamics.** Use an authorized test environment. The caller needs the [Dataverse delegation privilege](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/impersonate-another-user-web-api). Effective access is the intersection of both users' rights. This is API delegation. The signed-in account, cached UI and other endpoints can still reflect the original user. New tabs use their own identity.

## Find recently created customers

Choose **Accounts** and one of your views, or start from a custom query. Under **Filters**, add **Status → Equals → Active** and **Created on → Last X days → 30**. Keep **AND** to require both. Use **Columns** to add account name, owner, status reason and the account ID. Select **Run** or press Ctrl+Enter.

For a contact email condition, choose **Related table**, select the one-to-many contacts relationship, leave **Has a match · filter only** selected and add **Email → Ends with → @example.com** inside that link. To require either of two additional conditions, add a group under the parent AND and choose OR.

## Show account fields next to contacts

Open **Contacts → Columns → Lookup fields**. Search for the lookup by its display or logical name, then choose the account target of **Company Name** (`parentcustomerid`). Use **Add column** to select the account name and city. Click **Done → Run**. Contacts with no account still appear with blank account fields.

The picker lists direct many-to-one relationships of the main table. For a lookup with multiple possible targets, choose the target you need. Fields selected through the same lookup and target share one outer join. The join appears in FetchXML and stays separate from filter cards. **Clear filters** keeps these columns. Removing the last column for a lookup removes its generated join.

![Lookup fields in the Russian column editor](docs/images/lookup-columns-ru.png)

## Choose how related rows are counted

Suppose three contacts have four, two and zero matching phone calls respectively. Select **Contacts → Related table → Phone calls** and check the relationship fields. The standard Regarding relationship matches the contact ID to the call's Regarding field.

| Mode | Result for these contacts | Call columns |
| --- | --- | --- |
| Has a match · filter only | 2 contacts with calls | Unavailable |
| No matches | 1 contact without calls | Unavailable |
| One row per match | 6 rows, one for each call | Available |
| All rows, including unmatched | 7 rows, including the contact without calls | Available |

New one-to-many and many-to-many links default to filter only. Saved joins keep their mode. The pencil edits the FetchXML alias.

**Find contacts without calls.** Choose **No matches** on the Phone calls card. Leave the card empty to exclude any contact with a call. Add a date condition inside the card to exclude only contacts with calls in that period. For example, a contact whose last call was a year ago still qualifies when the condition is Last 30 days.

**Show the subject of each call.** Click **Choose columns** on the Phone calls card, then **Add column → Subject → Done**. The same source selector is available under **Columns** for fields, groupings and calculations. Adding a field from a filter-only link switches it to one row per match on Done. Cancel discards both changes. Switching back to a filter asks before removing related fields and sorting.

**Filter the result.** For detail links with a top-level AND, expand **After join** on the card to filter the joined rows. Conditions within nested groups or a top-level OR stay in their original groups. Use the source selector in their field picker. Remove after-join conditions before switching to filter only or No matches.

**Remove duplicates** (Distinct) merges rows with identical values in every selected column. Selecting only City gives a list of cities. Adding Account ID keeps different accounts separate even if the cities match. Hover over or focus the question mark for an example.

## Work with results

Click the primary name to open the record in a new tab. The three icons on the left of each [record row](docs/images/row-actions-ru.png) copy its GUID, copy its link or open it. Each action applies only to that row, even when several rows are selected. These actions require a reliable primary ID and are unavailable for summaries and XML-only results. Click other cells to inspect and copy values.

Click a header to sort. Shift-click another to add a sort. The copy icon in the header or **Columns** copies the underlying logical field name, even for an aliased or related field. In XML-only results it copies the returned key.

Use **Technical** to switch between display and technical names. Choose **Formatted**, **Raw** or **Both** independently to change how values appear. Individual column overrides in **Display columns** take precedence.

Drag the separator to change the filter area or maximize results. **Export** offers selected rows on this page, current page or all pages in XLSX, CSV or JSON. Business data in a downloaded file is your responsibility.

![Nested group and linked contacts with technical values](docs/images/nested.png)

## Export for updates in Dynamics

1. Run a detail query with editable fields from the primary table. For example, select Email and Business Phone on Contacts. To find contacts with calls, use the filter-only relationship mode.
2. Choose **Export → For Dynamics import**. Select the current page, selected rows or all pages. Check which columns are marked **Editable** or **For reference**, then choose **Download XLSX**.
3. Edit only the fields marked **Editable** in the export preview. Keep the original headers, worksheet structure and hidden columns A–C. Those columns carry the [record ID, row checksum and modification time](https://community.dynamics.com/blogs/post/?postid=bc8c009d-9704-4c69-9af8-bef695c0acfc).
4. Use [Import from Excel](https://learn.microsoft.com/en-us/power-apps/user/import-data) in the same Dynamics environment. Check the target table and mapping before submitting. Test with one disposable record first. Workbench never submits an import.

Dynamics reads current values at download time. The workbook contains one row per primary ID. The workbook includes read-only fields on the primary table, such as Contact Full Name, and projected lookup fields, such as the parent company's City. These fields provide context in Excel. [Import from Excel](https://learn.microsoft.com/en-us/power-apps/user/import-data#limitations) only updates editable fields on the primary record. A writable lookup on that record can be edited separately. A [join that can repeat records](docs/images/export-join-ru.png) must be changed or removed first. Use standard export for summaries or detail reports.

This mode requires an active view, Excel export privileges and the internal Dynamics [ExportToExcel action](https://www.burgersandbytes.nl/blog/20250912-exporttoexcel/). Availability varies by environment. The extension checks record IDs and service cells before saving the original bytes. Hidden helper columns and gaps in the sheet do not count as visible fields. When the visible column count differs, [review the actual headers](docs/images/export-review-ru.png) and choose **Save original XLSX** or **Back**. It never generates a replacement checksum. See [limits](docs/LIMITATIONS.md).

![Dynamics export with editable and reference fields](docs/images/export-dynamics-ru.png)

## Summarize records

Open **Columns → Summaries**. The initial calculation counts matching rows. Choose **Add grouping → Owner** to count rows per owner. Choose **Add calculation → Annual revenue** and select Sum or Average. Check the preview, click **Done**, then **Run**. To avoid counting a parent more than once after a join, add the parent ID as a calculation, choose **Count unique values** and remove the row count. Switch back to **Individual rows** to restore your detail columns.

![Grouping and calculations in Russian](docs/images/summary-ru.png)

## Capabilities

- Independent tabs, duplication, local saves, system and personal views, history of up to 30 distinct queries
- Search by display, schema or logical table name. Select related entities, linked columns, filter groups, date behavior, choices, lookups and numeric ranges
- Editable FetchXML with highlighting, file import, copy, download, validation, XML-only execution and aggregate columns. OData links are limited to translatable queries
- Paging, cancellation, sortable and resizable columns, pinning, column display modes, per-row record actions and local export

![Russian dark theme](docs/images/dark-ru.png)

## Privacy and compatibility

Chrome desktop 120+ is the manifest target. Verification uses the Chromium bundled with Playwright. The connection requires HTTPS, an organization host such as `<org>.crm4.dynamics.com` and the app's `/main.aspx` path. On-premises installations, embedded frames, maker portals and custom proxy domains are outside this scope. Discovery does not grant read permission.

| Permission | Purpose |
| --- | --- |
| activeTab | Read the invoked tab's address and obtain a temporary grant on that origin |
| scripting | Read through the isolated top frame and apply user-requested form actions via the page client API |
| storage | Keep session bindings and delegation status across extension page reloads |
| declarativeNetRequestWithHostAccess | Set CallerObjectId or MSCRMCallerID for Web API fetch, XHR and frame requests in the selected source tab during delegation |

No permanent host grants, separate server, analytics, cloud history or credential extraction. Saved XML and optional history can contain private filters. [Privacy details](PRIVACY.md) · [Security reporting](SECURITY.md)

## Troubleshooting

- **Impersonation failed** — check the [popup diagnostic](docs/images/delegation-error-ru.png). If Dataverse identifies a privilege issue, ask the administrator to check `prvActOnBehalfOfAnotherUser` for the signed-in caller. HTTP 403 alone does not establish the cause. If WhoAmI returns a different user, check for another active delegation session on this tab. The request ID and error code can help administrators investigate.

- **Disconnected** — open the actual organization app tab and invoke the extension there. Sign in again if needed. To recover an existing workspace, launch from the same organization and user and use Reconnect in the old workspace.
- **403** — ask the administrator to check read access for the primary and related tables. Metadata visibility alone is insufficient.
- **429** — allow throttling to clear. For large searches, narrow filters or reduce linked columns. Short transient retries are automatic.
- **XML only** — keep editing the XML or restore the last builder model. Review the XML before replacing it. Imported paging attributes control their own result window.
- **Changed results** — run again before paging. Export uses the last successful result query.

## Быстрый старт

Распакуйте ZIP в постоянную папку. В Chrome откройте `chrome://extensions`, включите режим разработчика, если это разрешено, и нажмите **Загрузить распакованное расширение**. Выберите папку с `manifest.json`. При локальной сборке это `dist`.

Откройте приложение Dynamics 365 или Power Apps и войдите в систему. Нажмите значок расширения и выберите **Расширенный поиск**. Язык и тема меняются через шестерёнку. Выберите таблицу, столбцы и условия, затем нажмите **Запустить** или Ctrl+Enter. Оставьте исходную вкладку открытой. Сохранённые запросы и история могут содержать персональные данные. История по умолчанию отключена.

Для отчёта по сотрудникам откройте **Столбцы → Итоги → Добавить группировку** и выберите ответственного. По умолчанию подсчитываются строки. Чтобы узнать общую выручку, нажмите **Добавить расчёт**, выберите поле выручки и функцию **Сумма**. Нажмите **Готово → Запустить**.

## Development

Use the version in `.nvmrc`. Run `npm ci`, then `npm run dev` to explore the synthetic harness. It illustrates interactions with a subset of Dataverse behavior. The packaged extension has no fixture path.

```sh
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run package
npm run smoke
```

[Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Release guide](docs/release.md) · [Changelog](CHANGELOG.md) · [Implementation report](docs/status.md)

Independent project. Microsoft does not sponsor or endorse it. The owner-supplied Layers artwork is used throughout. [MIT proposal for owner review](LICENSE.proposed). Dependency notices are bundled in `THIRD_PARTY.txt`.
