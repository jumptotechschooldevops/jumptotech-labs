from pathlib import Path
import re,hashlib,json,shutil
out=Path('evidence/licenses')
out.mkdir(exist_ok=True)
rows={}
for f in sorted(Path('evidence').glob('*.used')):
 for line in f.read_text().splitlines():
  parts=line.split()
  if not parts: continue
  module=parts[0]
  v=parts[1] if len(parts)>1 else 'local'
  key=module+'@'+v
  if key not in rows:
   if len(parts)>2:
    base=Path('gopath/pkg/mod')/re.sub('[A-Z]',lambda m:'!'+m[0].lower(),key)
   else:
    base=Path('src')/f.stem
   assert base.is_dir(),base
   files=[p for p in base.iterdir() if re.match(r'^(licen[sc]e|copying|notice|copyright|patents)([._-].*)?$',p.name,re.I) and p.is_file() and not p.is_symlink()]
   records={}
   for p in files:
    dest=out/key/p.name
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(p,dest)
    records[p.name]=hashlib.sha256(dest.read_bytes()).hexdigest()
   rows[key]=dict(files=records,products=[])
  rows[key]['products'].append(f.stem)
print('entries',len(rows),'missing',[k for k,v in rows.items() if not v['files']])
shutil.copyfile('tools/go/LICENSE',out/'LICENSE')
Path('evidence/license-index.json').write_text(json.dumps(rows,sort_keys=True,indent=2))
