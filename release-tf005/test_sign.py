"""Private test key lives only for the duration of the test."""
from pathlib import Path
import subprocess as sp
import tempfile
import shutil
import sys
from attest import manifest, verify
from archive import verify_archive

base = Path(sys.argv[1]).resolve()
rev = sp.check_output(['git','rev-parse','HEAD'], text=True).strip()
ids = [(base / name / 'image-id.txt').read_text().split()[0] for name in ['standard','tf014']]


def refused(label, fn):
    try:
        fn()
    except (ValueError, sp.CalledProcessError, FileNotFoundError):
        print('REJECTED:', label)
        return
    raise SystemExit('Unexpected acceptance: ' + label)


with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    for profile in ['standard','tf014']:
        shutil.copytree(base/profile, work/profile)
    private = work/'key'
    public = work/'public.pem'
    sp.run(['openssl','genrsa','-out',private,'3072'],check=True)
    sp.run(['openssl','rsa','-in',private,'-pubout','-out',public],check=True)
    data = manifest(work,rev,ids,'test')
    (work/'manifest.json').write_bytes(data)
    sp.run(['openssl','dgst','-sha256','-sign',private,'-out',work/'manifest.sig'],input=data,check=True)

    def check():
        verify(work,rev,ids,public,'test')

    check()
    if len(sys.argv) == 3:
        archive = Path(sys.argv[2]).resolve(strict=True)
        verify_archive(archive,ids)
        signature = base/'images.tar.sig'
        sp.run(['openssl','dgst','-sha256','-sign',private,'-out',signature,archive],check=True)
        sp.run(['openssl','dgst','-sha256','-verify',public,'-signature',signature,archive],check=True)
        refused('substituted archive',lambda: sp.run(
            ['openssl','dgst','-sha256','-verify',public,'-signature',signature,work/'manifest.json'],check=True))
    for item in ['manifest.json','manifest.sig','standard/image.cdx.json','tf014/providers.json']:
        path = work/item
        original = path.read_bytes()
        path.write_bytes(original+b' ' if item != 'manifest.sig' else bytes([original[0]^1])+original[1:])
        refused(item,check)
        path.write_bytes(original)
    refused('different commit',lambda: verify(work,'a'*40,ids,public,'test'))
    refused('swapped profiles',lambda: verify(work,rev,ids[::-1],public,'test'))
    refused('test used as production',lambda: verify(work,rev,ids,public,'production'))
    for item in ['manifest.json','manifest.sig','public.pem']:
        shutil.copyfile(work/item,base/item)
    print('PASS: signature and negative cases',rev)
