# Two-host release verification

Use two disposable native Linux x86_64 machines with independently established provenance, different machine IDs and independent reviewers. A hash of machine-id does not prove hardware provenance. No emulation, production accounts, cloud credentials, private answers, shared caches or remote Docker endpoints. Use clean checkouts with history back to 0503267b. Match OS, Docker Engine with containerd store, default local BuildKit with OCI export and rewrite-timestamp support, Node 22.23.2, PostgreSQL 16 tools on PATH, Python 3.10+, Git, jq, curl, unzip, OpenSSL and GNU utilities. Use non-root accounts. Pin the same host tool versions on both machines.

From each checkout root, set RC and TREE from independent review, PAIR_ID to the same 8–14 digits and BUILD_INDEX to 1 or 2. Export all four. Run:

    bash release-tf022/build.sh

The only outbound downloads are public dependencies, source verification and vulnerability data. Use an empty Docker configuration. Destroy the disposable environment after collecting only _004/{proof,standard.tar,tf014.tar}. Keep artifacts private. Do not include the module cache or source workspace. On each reviewer's separate trusted signing host, verify the two export hashes from the parent of proof and verify SHA256SUMS from inside proof. Review build records, fresh scanner DB date and physical host provenance. Sign outside the builder with separate RSA keys:

    openssl dgst -sha256 -sign "$KEY" -out proof.sig proof/SHA256SUMS

On a trusted clean checkout run the following with absolute paths. Each directory contains proof, proof.sig and both tar files. Supply independently authenticated public keys.

    python3 -B release-tf022/pair.py "$RC" "$A" "$B" "$KEY1_PUB" "$KEY2_PUB"

Compare canonical OCI identities including all layers, plus normalized SBOMs. Archive byte hashes are verified per host because tar headers can differ. Stop on any mismatch. Never reuse a test manifest as a production signature. Follow release-tf005 signing procedure on the exact approved final revision, using docker save by ID and archive.py. Repeat affected checks on any changed input.

## Acceptance

Run python3 release-tf022/coverage.py to emit the UI matrix. Collect a redacted JSON object keyed by lab ID from the trusted private acceptance runner. Each row needs revision, tree (lab tree), image (ID), setup and requirements (ordered boolean arrays), and steps (each named step mapped to a boolean). Use true only for an observed successful assertion including expected failures. Retain the original signed observations privately for independent review. No solutions belong here.

    python3 release-tf022/coverage.py "$RESULTS" "$STANDARD_ID" "$TF014_ID"

## Future operator procedure

Keep production.sh outside the changing checkout. Run only from /srv/jumptotech-labs during approved external access freeze. Require reviewed local origin/main and objects, no unexpected changes, sufficient capacity, external backup hook, signed production bundle, approval for each action. Export NEW, TREE and EXTERNAL_FREEZE equal to NEW for the freeze acknowledgement. Run one phase at a time after separate approval using APPROVE="$phase:$NEW" bash /absolute/path/production.sh "$phase". Environment variables are interlocks, not authorization.

1. preflight prints the private evidence directory. Export it as E. Never share E or commit it. It contains a protected .env copy.
2. backup requires BACKUP_COPY_HOOK, S and K (approved IDs), FP (SHA256 of public DER). It pauses launches, stops API, backs up and verifies a networkless restore. Keep S, K and FP for subsequent phases.
3. switch requires REMOTE_COPY_SHA256 independently confirmed at the destination with its sidecar for this backup. Keep all writes frozen. The PostgreSQL container must remain unchanged.
4. accept checks health, API and catalog before opening launches for restricted smoke. External access stays closed until independent login, rights, history and sandbox checks pass and the owner authorizes opening.
5. rollback with E restores original application images and configuration without replacing PostgreSQL. If API is down require independent operator confirmation of zero sessions and sandbox inventory before setting INDEPENDENT_ZERO_SESSIONS to NEW. Any failed guard requires manual review under continued freeze. Never restore over active data. Check for new attempts and retained rights after rollback.

Local guard tests use python3 -B release-tf022/test.py. Only run database.sh from a clean isolated test account after npm ci --ignore-scripts --no-audit.
