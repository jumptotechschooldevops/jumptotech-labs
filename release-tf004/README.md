# TF-004 • local experiment only

The starting tree is 0c3366da2634bb50ef23f7219067eaa9c61d50f8. Use an isolated, clean macOS arm64 checkout with Bash, jq, Python 3, Git, patch, curl, unzip, Docker Desktop with linux/amd64 emulation, Node and npm. No cloud credentials are needed. Run only in a local test environment. Production preflight must reject these profiles without the independent release approval and signatures introduced in release-tf005.

The scripts consolidate the recorded build steps. The build target is linux/amd64. The Go toolchain and Trivy downloads are SHA-256 pinned. Source tag, commit and tree identifiers are in commits. Upstream status comes from the public GitHub commit verification API. Patches are local and unsigned. Do not present these programs as official builds. Original provider sources are MPL 2.0. The OpenAPI patch adapts the Kubernetes provider to kin-openapi 0.149.0. The Terraform base is BUSL 1.1. Read the exact license files and notices before considering any distribution.

Run from the repository root on a separate clean builder. The first command deliberately refuses to reuse _004. The image builds reject existing tags.

~~~bash
bash release-tf004/build.sh
cd _004
bash ../release-tf004/repeat.sh
bash ../release-tf004/images.sh
bash ../release-tf004/archive-probe.sh
bash ../release-tf004/archive-negative.sh
~~~

The second compilation starts with an empty compiler cache and freshly exported trees, reusing verified module downloads with GOPROXY=off. The original run also compared build context files. APK indexes and Docker metadata are time-dependent. No claim of reproducible OCI digests is made. The Go hashes are specific to this toolchain, flags and patches.

Raw scans and CycloneDX output cover both the image and extracted executable files. The .base.cdx.json files add upstream base versions for modified main modules. The raw SBOMs remain unchanged. scan-terraform-sandbox.sh is reused for the archive-only alternative via a local copy with an archive-only allowlist. No exclusions are added. check.py verifies module visibility, expected versions and absence of Critical and High reports. This is only a technical check.

For local regression tests use npm ci and the repository's Vitest suites. The extra private exercise solutions used by lifecycle.py are stored only in _004/private-solutions.json on the original workstation. They are intentionally excluded from Git and evidence archives. Run only with reviewed test input, while no other integration suite uses this runtime owner. The script creates a temporary test from the unchanged original and deletes only that temporary file. No generated answer or runtime state belongs in a student image.

~~~bash
python3 release-tf004/lifecycle.py
~~~

archive.tf is a standalone schema experiment. It is not registered in the catalog. A different exercise context would require a revised TF-014 prompt, HCL and plan checks, image routing and regression fixtures. Nothing here authorizes replacing the approved image set.
