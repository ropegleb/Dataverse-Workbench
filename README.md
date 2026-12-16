<img src="Dataverse-Workbench-Layers/icons/icon128.png" width="72" alt="Dataverse Workbench Layers logo">

# Dataverse Workbench

A read-only Chrome extension for Dynamics 365 and Power Apps model-driven apps on Dataverse Online. Open **Advanced Find** from a signed-in app, build filters, inspect the matching records and export data locally. The workspace stays bound to the source tab and account.

![Advanced Find on synthetic account data](docs/images/workspace.png)

## Install and start

This is a local build candidate. No release or Chrome Web Store listing is implied. Live tenant validation is pending.

1. Obtain the extension ZIP and matching SHA-256 file from an approved distribution. For a local build use `npm ci` and `npm run package` with Node 24.14.0.
2. Verify the checksum and extract the ZIP. Open `chrome://extensions`, enable Developer mode where allowed and click **Load unpacked**. Pick the directory containing `manifest.json`. Local builds can load `dist/` directly.
3. Sign in to a supported model-driven app on its organization domain. Click the extension and select **Advanced Find**. Keep the source tab open.
4. Use the gear for English or Russian and light, dark or system appearance. Use **Saved** for explicit local saves. **History** is opt-in.

[Installation, updating and removal](docs/INSTALL.md) · [Limitations](docs/LIMITATIONS.md) · [Manual acceptance checks](docs/verification.md)

## Find recently created customers

Choose **Accounts** and one of your views, or start from a custom query. Under **Filters**, add **Status → Equals → Active** and **Created on → Last X days → 30**. Keep **AND** to require both. Use **Columns** to add account name, owner, status reason and the account ID. Select **Run** or press Ctrl+Enter.

For a contact email condition, choose **Related table**, select the 1:N contacts relationship, leave the join on Inner and add **Email → Ends with → @example.com** inside that link. To require either of two additional conditions, add a group under the parent AND and choose OR. A parent with multiple matching children can appear multiple times. Distinct applies to the whole projection, including linked values.

Click a header to sort. Shift-click another to add a sort. Click a cell for full values or to copy the record URL. Use **Technical** for logical names and raw values. Drag the separator to change the filter area or maximize results. **Export** offers selected rows on this page, current page or all pages in XLSX, CSV or JSON. Business data in a downloaded file is your responsibility.

![Nested group and linked contacts with technical values](docs/images/nested.png)

## Capabilities

- Independent tabs, duplication, local saves, system and personal views, history of up to 30 distinct queries
- Search by display, schema or logical table name. Select related entities, linked columns, filter groups, date behavior, choices, lookups and numeric ranges
- Editable FetchXML with highlighting, file import, copy, download, validation, XML-only execution and aggregate columns. OData links are limited to translatable queries
- Paging, cancellation, sortable and resizable columns, pinning, column display modes, copy IDs and local export

![Russian dark theme](docs/images/dark-ru.png)

## Privacy and compatibility

Chrome desktop 120+ is the manifest target. Verification uses the Chromium bundled with Playwright. The connection requires HTTPS, an organization host such as `<org>.crm4.dynamics.com` and the app's `/main.aspx` path. On-premises installations, embedded frames, maker portals and custom proxy domains are outside this scope. Discovery does not grant read permission.

| Permission | Purpose |
| --- | --- |
| activeTab | Read the invoked tab's address and obtain a temporary grant on that origin |
| scripting | Run the fixed read adapter in the source tab's isolated top frame |
| storage | Keep the connection binding in Chrome session storage across extension page reloads |

No permanent host grants, separate server, analytics, cloud history or credential extraction. Saved XML and optional history can contain private filters. [Privacy details](PRIVACY.md) · [Security reporting](SECURITY.md)

## Troubleshooting

- **Disconnected** — open the actual organization app tab and invoke the extension there. Sign in again if needed. To recover an existing workspace, launch from the same organization and user and use Reconnect in the old workspace.
- **403** — ask the administrator to check read access for the primary and related tables. Metadata visibility alone is insufficient.
- **429** — allow throttling to clear. For large searches, narrow filters or reduce linked columns. Short transient retries are automatic.
- **XML only** — keep editing the XML or restore the last builder model. Review the XML before replacing it. Imported paging attributes control their own result window.
- **Changed results** — run again before paging. Export uses the last successful result query.

## Быстрый старт

Распакуйте ZIP в постоянную папку. В Chrome откройте `chrome://extensions`, включите режим разработчика, если это разрешено, и нажмите **Загрузить распакованное расширение**. Выберите папку с `manifest.json`. При локальной сборке это `dist`.

Откройте приложение Dynamics 365 или Power Apps и войдите в систему. Нажмите значок расширения и выберите **Расширенный поиск**. Язык и тема меняются через шестерёнку. Выберите таблицу, столбцы и условия, затем нажмите **Запустить** или Ctrl+Enter. Оставьте исходную вкладку открытой. Сохранённые запросы и история могут содержать персональные данные. История по умолчанию отключена.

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
