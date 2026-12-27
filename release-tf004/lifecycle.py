"""Run the existing session lifecycle with a local, private set of extra solutions."""
import subprocess, pathlib, json, os, re
root = pathlib.Path(__file__).resolve().parent.parent
source=root/'apps/api/test/catalog-runtime-integration.test.ts'
tmp=source.with_name('tf004-runtime.test.ts')
answers=json.loads((root/'_004/private-solutions.json').read_text())
original=source.read_text()
existing=set(re.findall(r"^  '(TF-\d{3})':",original,re.M))
expected={f'TF-{i:03}' for i in range(1,51)}
if set(answers)&existing or set(answers)|existing != expected:
    raise SystemExit('Need exactly one trusted solution per Terraform lab')
marker='const SOLUTIONS: Record<string, string> = {'
patch=',\n'.join(json.dumps(k)+':'+json.dumps(v) for k,v in answers.items())
test=original.replace(marker, marker+'\n'+patch+',\n')
test=test.replace('console.log(`[catalog-runtime] skipped','throw new Error(`[catalog-runtime] skipped')
test=test.replace('if (solution) {','if (!solution) throw Error(labId); if (solution) {')
env=dict(os.environ, RUNTIME_OWNER_ID='jtt-tf004-rt',JTT_TEST_RUN_ID='tf004local',RUN_INTEGRATION_TESTS='1',TERRAFORM_SANDBOX_IMAGE='jumptotech/lab-terraform:tf004-0c3366da')
with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
    f.write(test)
try:
    result=subprocess.run(['node_modules/.bin/vitest','run','--root','apps/api','test/'+tmp.name,'-t','TF-[0-9]{3} starts','--maxConcurrency=3','--reporter=verbose'],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    print(result.stdout)
    result.check_returncode()
    assert set(re.findall(r'\[catalog-runtime\] (TF-\d{3}) .*"solved":',result.stdout))==expected
    assert '50 passed' in result.stdout
finally:
    tmp.unlink()
