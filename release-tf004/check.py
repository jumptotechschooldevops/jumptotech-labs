"""Check completeness independently of scanner exit codes. A pass is scoped to these reports."""
from pathlib import Path
import json,collections,sys
def require(ok,desc):
    if not ok: raise ValueError(desc)
def load(f): return json.loads(f.read_text())
high=0
for profile,plugins in [('standard',['local','random']),('tf014',['kubernetes']),('archive',['archive'])]:
    directory=Path('evidence',profile)
    for kind in ['image','providers']:
        for ext in ['','.base']:
            f=directory/(kind+ext+'.json')
            data=load(f)
            results=data['Results']
            binaries=[r for r in results if r.get('Type')=='gobinary']
            expected=['usr/local/bin/terraform'] if kind=='image' else ['terraform-provider-'+x for x in plugins]
            require(sorted(r['Target'] for r in binaries)==expected,f)
            if kind=='image': require(any(r.get('Type')=='alpine' and len(r.get('Packages',[]))>0 for r in results),f)
            for r in binaries:
                deps={p['Name']:p.get('Version') for p in r['Packages']}
                require(deps.get('stdlib')=='v1.27.5' and deps.get('golang.org/x/net')=='v0.64.0',r['Target'])
                if 'kubernetes' in r['Target']:
                    require(deps.get('github.com/getkin/kin-openapi')=='v0.149.0' and deps.get('golang.org/x/mod')=='v0.42.0',r['Target'])
                if ext: require(all(deps.values()),f)
            counts=collections.Counter(v['Severity'] for r in results for v in r.get('Vulnerabilities',[]))
            print(f,dict(counts),len(binaries))
            high+=counts['HIGH']+counts['CRITICAL']
sys.exit(1 if high else 0)
