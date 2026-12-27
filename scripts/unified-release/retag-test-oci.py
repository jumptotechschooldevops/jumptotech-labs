#!/usr/bin/env python3
"""Stream a single already-verified local OCI archive with an unused test tag."""
import hashlib
import io
import json
import re
import sys
import tarfile


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def retag(source, output, expected, tag):
    require(re.fullmatch(r'jumptotech/r017-(standard|tf014):[a-f0-9]{10}', tag),
            'unsafe OCI tag')
    with tarfile.open(source) as archive:
        files = archive.getmembers()
        require(len({entry.name for entry in files}) == len(files), 'duplicate archive path')
        for entry in files:
            known_blob = re.fullmatch(r'blobs/sha256/[a-f0-9]{64}', entry.name)
            require((entry.isfile() and (known_blob or entry.name in ('index.json', 'oci-layout')))
                    or (entry.isdir() and entry.name in ('blobs', 'blobs/sha256')),
                    'unexpected OCI archive member')
        index = json.load(archive.extractfile('index.json'))
        manifests = index['manifests']
        require(len(manifests) == 1 and manifests[0]['digest'] == expected,
                'unexpected OCI image digest')
        manifests[0]['annotations'] = {
            'org.opencontainers.image.ref.name': tag,
            'io.containerd.image.name': 'docker.io/' + tag,
        }
        manifest_path = 'blobs/' + expected.replace(':', '/')
        manifest_bytes = archive.extractfile(manifest_path).read()
        require('sha256:' + hashlib.sha256(manifest_bytes).hexdigest() == expected,
                'OCI manifest checksum differs from the approved image')
        manifest = json.loads(manifest_bytes)
        blobs = [manifest['config'], *manifest['layers']]
        for descriptor in blobs:
            require(re.fullmatch(r'sha256:[a-f0-9]{64}', descriptor['digest']), 'invalid OCI descriptor')
            entry = archive.getmember('blobs/' + descriptor['digest'].replace(':', '/'))
            require(entry.size == descriptor['size'], 'OCI descriptor size mismatch')
            with archive.extractfile(entry) as data:
                require('sha256:' + hashlib.file_digest(data, 'sha256').hexdigest() == descriptor['digest'],
                        'OCI blob checksum mismatch')
        raw = json.dumps(index, separators=(',', ':')).encode()
        legacy = json.dumps([{
            'Config': 'blobs/' + manifest['config']['digest'].replace(':', '/'),
            'RepoTags': [tag],
            'Layers': ['blobs/' + layer['digest'].replace(':', '/') for layer in manifest['layers']],
        }]).encode()
        with tarfile.open(fileobj=output, mode='w|') as dest:
            for entry in files:
                if entry.name == 'index.json':
                    rewritten = tarfile.TarInfo('index.json')
                    rewritten.size = len(raw)
                    rewritten.mode = 0o644
                    dest.addfile(rewritten, io.BytesIO(raw))
                else:
                    dest.addfile(entry, archive.extractfile(entry) if entry.isfile() else None)
            compat = tarfile.TarInfo('manifest.json')
            compat.size = len(legacy)
            compat.mode = 0o644
            dest.addfile(compat, io.BytesIO(legacy))


if __name__ == '__main__':
    source, expected, tag = sys.argv[1:]
    retag(source, sys.stdout.buffer, expected, tag)
