# Install a distribution ZIP

1. Check your organization's extension policy. Use a trusted versioned ZIP and the corresponding .sha256 file. Compare the SHA-256 digest with Get-FileHash on Windows or sha256sum on Linux. A checksum verifies integrity. Obtain it through a trusted channel.
2. Extract to a permanent local directory. Confirm manifest.json is at its root.
3. In desktop Chrome open chrome://extensions. If allowed, enable Developer mode, choose Load unpacked and select that directory.
4. Pin Dataverse Workbench. Open the authenticated Dynamics 365 or Power Apps organization tab, click the extension and launch Advanced Find. Select a table and run a small query.

## Update

Save pending work. Verify the new ZIP, replace the extracted files in the same directory and click Reload for the extension. Reopen the app and invoke the extension again. Moving an unpacked directory may change its extension ID and separate it from previous local storage.

## Remove

Clear Saved and History from the workspace if required. Choose Remove on chrome://extensions and remove the extracted folder. Delete exported files separately according to policy. Managed installations require your administrator.
