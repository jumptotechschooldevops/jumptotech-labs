"""Verify an untagged, content-addressed Docker save without extracting or running it."""
import hashlib
import json
import re
import sys
import tarfile


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify_archive(path, ids):
    require(len(set(ids)) == 2 and len(ids) == 2, 'expected distinct image IDs')
    with tarfile.open(path, 'r:') as tar:
        blobs = {}
        seen = set()
        for entry in tar:
            name = entry.name
            require(name not in seen, 'duplicate member')
            seen.add(name)
            if entry.isdir() and name in ('blobs', 'blobs/sha256'):
                continue
            require(entry.isfile(), 'unexpected entry type')
            if name in ('index.json', 'manifest.json', 'oci-layout'):
                continue
            require(re.fullmatch(r'blobs/sha256/[0-9a-f]{64}', name), 'unexpected member')
            digest = hashlib.sha256()
            with tar.extractfile(entry) as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                    digest.update(chunk)
            require(name.endswith('/'+digest.hexdigest()), 'invalid blob')
            blobs['sha256:'+digest.hexdigest()] = entry

        def read(item):
            require(tar.getmember(item).size <= 8388608, 'oversized metadata')
            return json.load(tar.extractfile(item))

        roots = read('index.json')['manifests']
        require(sorted(r['digest'] for r in roots) == sorted(ids), 'incorrect OCI identities')
        require(all(set(r.get('annotations', {})) <= {'org.opencontainers.image.created'} for r in roots), 'unexpected image naming')
        visited = set()
        configs = {}
        for root in roots:
            index = read(blobs[root['digest']].name)
            visited.add(root['digest'])
            runtime = []
            for desc in index.get('manifests', [root]):
                visited.add(desc['digest'])
                manifest = read(blobs[desc['digest']].name)
                refs = [manifest['config'], *manifest['layers']]
                for ref in refs:
                    require(blobs[ref['digest']].size == ref['size'], 'missing or short blob')
                    visited.add(ref['digest'])
                config_data = read(blobs[manifest['config']['digest']].name)
                platform = desc.get('platform', config_data)
                if platform['os'] == 'unknown':
                    require(desc['annotations']['vnd.docker.reference.type'] == 'attestation-manifest',
                            'unexpected auxiliary image')
                    continue
                require((platform['os'],platform['architecture']) == ('linux','amd64'), 'foreign platform')
                require((config_data['os'],config_data['architecture']) == ('linux','amd64'), 'config platform')
                runtime.append(manifest)
            require(len(runtime) == 1, 'expected one executable per index')
            image = runtime[0]
            config = blobs[image['config']['digest']].name
            require(config not in configs, 'duplicate executable image')
            configs[config] = [blobs[layer['digest']].name for layer in image['layers']]
        require(visited == set(blobs), 'unreferenced blob')
        legacy = read('manifest.json')
        require(len(legacy) == 2 and not any(r.get('RepoTags') for r in legacy), 'unexpected legacy tags')
        require({r['Config']:r['Layers'] for r in legacy} == configs, 'legacy manifest mismatch')
        print('PASS: untagged OCI identities, linux/amd64, legacy mapping and',len(blobs),'verified blobs')


if __name__ == '__main__':
    verify_archive(sys.argv[1], sys.argv[2:])
