# 0026. The asset protocol scope is never revoked

Date: 2026-12-06 · Status: accepted

## Context

`allow_assets` adds the open campaign's `assets` folder to the Tauri asset protocol scope. Tauri has no way to remove an allowed path. `forbid_directory` is permanent and wins over allow, so forbidding a folder would block it when the same campaign is opened again.

## Decision

Keep the scope as it is: the folders of every campaign opened in this run stay readable through `asset:` until the app exits. The app is offline and only the GM's own content runs in it. A custom protocol that serves only the open campaign would remove the limit, but it touches the CSP, the frontend and startup.

## Consequences

After opening campaign A and then B, scripts in the webview could still read A's images. This matters only if a campaign could run hostile script, which the CSP and the import checks (ADR 0021) already guard against.
