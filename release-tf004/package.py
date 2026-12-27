"""Emit deterministic provider ZIPs and separate offline Docker build contexts."""
from pathlib import Path
import hashlib, shutil, zipfile, json
r=Path.cwd()
profiles={"standard":["local","random"],"tf014":["kubernetes"],"archive":["archive"]}
versions={n:v[1:] for n,v in (s.split() for s in (r/'sources').read_text().splitlines())}
base=(r.parent/'infrastructure/docker/sandbox-terraform.Dockerfile').read_text()
base=base[base.index('FROM alpine:'):base.index('FROM runtime AS tf014')]
base=base.replace('COPY --from=tools /usr/local/bin/terraform','COPY terraform').replace('    terraform version','    CHECKPOINT_DISABLE=1 terraform version')
for profile,providers in profiles.items():
    ctx=r/'contexts'/profile
    ctx.mkdir(parents=True,exist_ok=False)
    shutil.copy2(r/'bin/terraform',ctx/'terraform')
    licenses=ctx/'licenses'
    licenses.mkdir()
    shutil.copy2(r/'src/terraform/LICENSE',licenses/'terraform.LICENSE')
    pins=[]
    for provider in providers:
        name='terraform-provider-'+provider
        version=versions[name]
        parent=ctx/'mirror/registry.terraform.io/hashicorp'/provider
        parent.mkdir(parents=True)
        archive=parent/f'{name}_{version}_linux_amd64.zip'
        with zipfile.ZipFile(archive,'w') as z:
            for f,src,mode in [(name+'_v'+version,r/'bin'/name,0o100755),('LICENSE.txt',r/'src'/name/'LICENSE',0o100644)]:
                item=zipfile.ZipInfo(f,(1980,1,1,0,0,0))
                item.external_attr=mode<<16
                item.create_system=3
                z.writestr(item,src.read_bytes(),compress_type=zipfile.ZIP_STORED)
        pins.append(hashlib.sha256(archive.read_bytes()).hexdigest()+'  '+str(archive.relative_to(ctx/'mirror')))
        shutil.copy2(r/'src'/name/'LICENSE',licenses/(provider+'.LICENSE'))
    (ctx/'SHA256SUMS').write_text('\n'.join(pins)+'\n')
    req={p:{'source':'hashicorp/'+p,'version':versions['terraform-provider-'+p]} for p in providers}
    (ctx/'check.tf.json').write_text(json.dumps({'terraform':{'required_providers':req}},sort_keys=True))
    (ctx/'Dockerfile').write_text(base+"""
COPY mirror /opt/terraform/mirror
COPY licenses /usr/share/licenses/jtt-experimental
COPY SHA256SUMS check.tf.json /opt/check/
RUN --network=none set -eu; test "$(id -u)" = 1001; cd /opt/terraform/mirror; sha256sum -c /opt/check/SHA256SUMS; d=$(mktemp -d); cd "$d"; cp /opt/check/check.tf.json .; terraform init -backend=false -input=false; terraform providers schema -json >/dev/null; cd /; rm -rf "$d"
LABEL io.jtt.terraform.profile="experimental-004-"""+profile+'"\n')
