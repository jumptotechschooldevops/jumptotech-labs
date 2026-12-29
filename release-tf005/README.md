# Terraform release verification

See MAINTENANCE-RU.md and SSM-RU.md for owner decisions and the separate production process.
Use a private Linux or Docker Desktop workstation. No access to a cloud account is needed.
The clean Linux rebuild uses a read-only module mirror, a pinned Go archive and an empty compiler cache.
Archive is excluded because only the two Kubernetes-preserving profiles are candidates.

For a local test, use a fresh evidence directory following the scan and rescan steps in SSM-RU.md.
With B set to its absolute path and S and K set to the verified image IDs, run these before any production signing.
Keep the test output separate from production evidence. The disposable key is never exported.

~~~bash
docker image save -o "$B/images.tar" "$S" "$K"
python3 -B release-tf005/test_sign.py "$B" "$B/images.tar"
openssl dgst -sha256 -verify "$B/public.pem" -signature "$B/manifest.sig" "$B/manifest.json"
docker build -t jtt-tf005-hosttest:local - <release-tf005/hosttest.Dockerfile
bash release-tf005/test-gate.sh "$B"
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges \
  -v "$PWD/Makefile:/src/Makefile:ro" -v "$PWD/scripts:/src/scripts:ro" \
  -w /src jtt-tf005-hosttest:local bash scripts/test-production-host-scripts.sh
~~~

The test-gate fixture uses an ephemeral Git repository and trust directory inside an offline container.
The host fixture mocks external services. These tests do not authorize any live release.
The deployment profile requires a distinct operator-installed public key, a production-purpose manifest and exact candidate SHA.
Run the capacity test with all five local slots free. No parallel suites should use this stack.
