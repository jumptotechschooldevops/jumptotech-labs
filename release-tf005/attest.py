"""Sign test evidence or verify an operator-signed production bundle. No key from .env."""
import hashlib
import json
from pathlib import Path
import re
import subprocess as sp
import sys

ROOT = Path(__file__).resolve().parents[1]
TRUST = Path('/etc/jumptotech/terraform-release.pem')
PROFILES = {'standard': ['local', 'random'], 'tf014': ['kubernetes']}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def manifest(bundle, revision, ids, purpose):
    require(re.fullmatch('[0-9a-f]{40}', revision), 'full Git SHA required')
    require(len(ids) == len(set(ids)) == 2, 'distinct images required')
    record = dict(schema=1, purpose=purpose, revision=revision, images=ids, files={})
    catalog = sorted((ROOT / 'labs/terraform').glob('*/lab.yaml'))
    codes = [re.findall(r'^id: (TF-[0-9]{3})$', f.read_text(), re.M) for f in catalog]
    require(codes == [[f'TF-{i:03}'] for i in range(1, 51)], 'exact Terraform catalog required')
    files = record['files']
    for f in catalog:
        files[str(f.relative_to(ROOT))] = hashlib.sha256(f.read_bytes()).hexdigest()
    for file in ['commits', 'binaries.sha256']:
        files[file] = hashlib.sha256((ROOT / 'release-tf004' / file).read_bytes()).hexdigest()
    for (profile, providers), image in zip(PROFILES.items(), ids):
        require(re.fullmatch('sha256:[a-f0-9]{64}', image), profile)
        folder = bundle / profile
        require((folder / 'image-id.txt').read_text().split() == [image, 'linux/amd64'], profile)
        files[profile+'/trivy-version.txt'] = hashlib.sha256((folder/'trivy-version.txt').read_bytes()).hexdigest()
        for kind in ['image', 'providers']:
            names = ['usr/local/bin/terraform'] if kind == 'image' else [
                'terraform-provider-' + name for name in providers]
            for suffix in ['.json', '.cdx.json', '.rescan.json', '.base.cdx.json', '.base.json']:
                path = folder / (kind + suffix)
                raw = path.read_bytes()
                files[str(path.relative_to(bundle))] = hashlib.sha256(raw).hexdigest()
                doc = json.loads(raw)
                if suffix.endswith('.cdx.json'):
                    require(doc['bomFormat'] == 'CycloneDX' and doc['components'], path)
                    continue
                results = doc['Results']
                require(results and not any(r.get('Vulnerabilities') for r in results), path)
                if kind == 'image':
                    if suffix == '.json':
                        require(doc['ArtifactName'] == image, path)
                    require(any(
                        r['Type'] == 'alpine' and r.get('Packages') for r in results), path)
                go = [r for r in results if r.get('Type') == 'gobinary']
                require(sorted(r['Target'] for r in go) == names, path)
                for binary in go:
                    deps = {p['Name']: p.get('Version') for p in binary['Packages']}
                    require(deps['stdlib'] == 'v1.27.5' and deps['golang.org/x/net'] == 'v0.64.0', path)
                    if suffix == '.base.json':
                        require(all(deps.values()), path)
                        module = 'github.com/hashicorp/' + binary['Target'].split('/')[-1]
                        if binary['Target'] in ('terraform-provider-local','terraform-provider-random'):
                            module = 'github.com/terraform-providers/' + binary['Target']
                        version = {'terraform':'v1.17.3', 'terraform-provider-local':'v2.9.1',
                                   'terraform-provider-random':'v3.9.1','terraform-provider-kubernetes':'v3.6.0'}
                        require(deps[module] == version[module.split('/')[-1]], path)
                    if 'kubernetes' in binary['Target']:
                        require(deps['github.com/getkin/kin-openapi'] == 'v0.149.0'
                                and deps['golang.org/x/mod'] == 'v0.42.0', path)
    return json.dumps(record, sort_keys=True, separators=(',', ':')).encode() + b'\n'


def verify(bundle, revision, ids, key, purpose):
    data = manifest(bundle, revision, ids, purpose)
    require(data == (bundle / 'manifest.json').read_bytes(), 'manifest mismatch')
    sp.run(['openssl', 'dgst', '-sha256', '-verify', str(key), '-signature',
            str(bundle / 'manifest.sig')], input=data, check=True)


if __name__ == '__main__':
    action, revision, standard, tf014, *args = sys.argv[1:]
    ids = [standard, tf014]
    if action == 'production':
        require(not args and TRUST.is_file() and not TRUST.is_symlink(), 'missing trust anchor')
        for path in [TRUST, *TRUST.parents]:
            require(path.stat().st_uid == 0 and not path.stat().st_mode & 0o022
                    and not path.is_symlink(), 'unsafe production key path')
        require(sp.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'],
                                text=True).strip() == revision, 'wrong checkout')
        sp.run(['git','-C',str(ROOT),'diff','--quiet','HEAD','--'], check=True)
        # git diff excludes untracked inputs, including ignored setup files.
        require(not sp.check_output(['git', '-C', str(ROOT), 'ls-files', '--others',
                                     '-z', '--', 'labs/terraform/']),
                'untracked Terraform catalog input')
        verify(Path('/etc/jumptotech/tf-releases') / revision, revision, ids, TRUST, 'production')
    elif action in ('test-manifest', 'production-manifest'):
        folder, = args
        sys.stdout.buffer.write(manifest(Path(folder), revision, ids, action.split('-')[0]))
    else:
        raise SystemExit('unknown operation')
