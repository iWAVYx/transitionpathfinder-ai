# Isolated Document Worker Review

The protected identity job reported an opaque key. The installed worker compares the Authorization header with its own service-role value. A read-only GET using the isolated project's available legacy token also returned 401. No live document work started.

The frozen application, database and canonical worker stay unchanged. This temporary staging build adds an acceptance path only on the exact isolated backend. It is **excluded from production**. Deploying, restoring or running the protected test requires separate authorization.

## Before Deployment

1. Verify the installed four files against the frozen release candidate. Preserve the verified originals as rollback input. Confirm the gateway JWT check is enabled, document admission is paused, the queue has drained, and both websites match the frozen fingerprint.
2. Run `node tests/database/r5-reference/check-staging-worker.mjs` with the cached Deno dependencies. Build into an absent absolute directory with `node tests/database/r5-reference/staging-worker.mjs <directory>`. The builder checks input hashes and the reviewed output hash. Only index.ts changes.
3. Target only the isolated ai-job-processor. Keep JWT verification enabled. Download the resulting files and compare all four hashes before the protected check.

## Authentication and Limits

The new path requires the server-only key named supabase in the platform-provided key dictionary and a verified session for the existing Family QA account. A key name is not proof that the GitHub credential matches. The authenticated GET must return the exact method refusal before creating a student. If authentication fails, stop. Never try keys in sequence or disclose their values.

The caller sends the secret in apikey only from the protected job. The browser never receives it. The existing worker checks still require a specific queued document summary with zero attempts. The new path also checks that the verified user triggered the job. Only the pre-existing service credential is used internally. The original worker entry point remains separately pinned.

## Closure

Keep admission paused on uncertainty and reconcile receipts, storage, activity and provider outcomes before any restoration. Restore the verified original worker when the isolated acceptance window closes. Confirm the gateway check, all four original hashes, paused controls and zero outstanding work. Record the separate worker identity alongside results. This test cannot prove production authentication.
