# Packaging and release

Use Node from .nvmrc. Run npm ci, npm run typecheck, npm run lint, npm test, npx playwright install chromium, npm run package and npm run smoke. Inspect dist/manifest.json, THIRD_PARTY.txt and the image set. scripts/package.mjs accepts an allowlist of distribution files, scans for development sentinels, verifies the archive and writes a ZIP and SHA-256 digest under artifacts. The ZIP root contains the manifest. The browser check extracts it into a fresh directory.

## Version policy

Use vMAJOR.MINOR.PATCH, optionally followed by -beta.N or -rc.N. package.json and the lockfile carry the corresponding version without v. The tag must match the package version. [Chrome numeric versions](https://developer.chrome.com/docs/extensions/reference/manifest/version) use the first three decimal components and a fourth stage number. Components are 0 through 65535. Preview N is 1 through 29999.

| Tag | Manifest version | GitHub channel |
| --- | --- | --- |
| v1.0.0-beta.1 | 1.0.0.1 | Prerelease |
| v1.0.0-rc.1 | 1.0.0.30001 | Prerelease |
| v1.0.0 | 1.0.0.65535 | Stable |
| v1.1.0-beta.1 | 1.1.0.1 | Prerelease |

version_name preserves the human-readable package version. For local validation set RELEASE_TAG to the proposed tag and run npm run package. Mismatches fail before publication. Update CHANGELOG.md and docs/LIMITATIONS.md for each version. Only an owner-approved tag push should trigger the separate release workflow. It validates, tests and uses GitHub CLI to attach the ZIP, checksum, change notes, installation guide and limitations. Previews explicitly disable latest. Regular master and PR checks upload CI artifacts only.

## Chrome Web Store

A store listing requires separate authorization. Review the proposed license, artwork rights, privacy disclosures, permission rationale, screenshots and support channel. Submit the verified ZIP with its manifest at the root through the publisher dashboard. Use a separate preview channel for beta testing if necessary. Do not advance the stable listing to an unreleased higher version intended only for testers.

## Managed deployment

Coordinate with the Chrome administrator. Choose the approved store ID and enterprise ExtensionSettings policy or the organization's supported signed distribution mechanism. Test update policy and activeTab access with a pilot organizational unit before rollout. Keep signing keys and update infrastructure outside this repository. Developer mode may be disabled by policy.
