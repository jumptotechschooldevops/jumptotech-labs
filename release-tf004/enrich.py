"""Supplement, never replace, raw SBOMs with the base versions of local builds."""
import json,hashlib
from pathlib import Path
import sys
output=Path(sys.argv[1]) if len(sys.argv)>1 else Path('evidence')
versions={}
for n,v,sha,tree in map(str.split,Path('../release-tf004/commits').read_text().splitlines()):
    module=Path('src',n,'go.mod').read_text().split('module ',1)[1].splitlines()[0]
    versions[module]=(n,v,sha)
for product in (['standard','tf014'] if len(sys.argv)>1 else ['standard','tf014','archive']):
 for kind in ['image','providers']:
    stem=output/product/kind
    doc=json.loads(stem.with_suffix('.cdx.json').read_text())
    doc['version']=doc.get('version',1)+1
    seen=[]
    for c in doc['components']:
        name=c['name']
        if not c.get('purl','').startswith('pkg:golang/') or c.get('version'): continue
        full='github.com/hashicorp/terraform'+name[1:] if name.startswith('./internal/') else name
        n,v,sha=versions['github.com/hashicorp/terraform' if name.startswith('./internal/') else name]
        seen.append(name)
        c['name']=full
        c['version']=v
        c['purl']='pkg:golang/'+full+'@'+v
        c.setdefault('properties',[]).extend([{'name':'jtt:upstream-base','value':sha},{'name':'jtt:modified','value':'true'},{'name':'jtt:binary-sha256','value':hashlib.sha256(Path('bin',n).read_bytes()).hexdigest()}])
    print(product,kind,len(seen))
    assert seen
    stem.with_suffix('.base.cdx.json').write_text(json.dumps(doc,indent=2))
