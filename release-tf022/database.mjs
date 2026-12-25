const catalog=rev=>exec('git','ls-tree','-r','--name-only',rev,'labs/terraform')
 .split('\n').filter(f=>f.endsWith('/lab.yaml')).map(f=>f.split('/')[2].slice(0,6).toUpperCase())
import assert from 'node:assert/strict'
import {execFileSync as run} from 'node:child_process'
const root=process.cwd(),tmp=process.env.TMPDIR
const {migrate}=await import(root+'/services/progress/src/postgres/migrator.ts')
const pg=(await import(root+'/node_modules/pg/lib/index.js')).default
const open=async(database='postgres')=>{const c=new pg.Client({database,host:tmp,user:'fixture',statement_timeout:12000});await c.connect();return c}
let a=await open()
const test=(name,flag)=>{assert(flag,name);console.log('PASS',name)}
const migrateOn=(c,dir)=>migrate({session:f=>f(c)},{dir})
const sql=root+'/services/progress/migrations/',stage=tmp+"/services/progress/migrations"
const exec=(cmd,...args)=>run(cmd,args,{encoding:'utf8'})
const fingerprint=db=>exec('psql','-XqAt','-v','ON_ERROR_STOP=1','-d',db,'-f','scripts/db-restore-drill/fingerprint.sql')
await migrateOn(a,stage)
exec('psql','-Xq','-v','ON_ERROR_STOP=1','-d','postgres','-f','scripts/db-restore-drill/seed.sql')
const add=async(ids)=>a.query("insert into lab_progress(student_id,lab_id,track,status,attempt_count,completion_count,first_completed_at,last_completed_at,first_attempt_at,updated_at) select 'drill-student-003',i,'terraform','COMPLETED',2,1,now(),now(),now(),now() from unnest($1::text[]) i",[ids])
const old=catalog('0503267b0ea615e8ed63e2fa90dcb85280a2206f')
const all=catalog('HEAD')
const added=all.filter(code=>!old.includes(code))
test('exact catalog delta',old.length===13 && added.length===37 && all.length===50)
const history=async c=>(await c.query('select * from lab_progress where lab_id=any($1::text[]) order by student_id, lab_id',[old])).rows
await add(old)
const saved=await history(a)
assert.equal(saved.length,13)
const before=fingerprint('postgres')
test('upgrade unchanged',(await migrateOn(a,sql)).applied.length===0 && before===fingerprint('postgres'))
await add(added)
assert.deepEqual(await history(a),saved)
const after=fingerprint('postgres')
for(const table of ['students','users','user_roles','access_entitlements','lab_attempts']){
 const row=before.split('\n').find(x=>x.startsWith('table '+table+' '))
 test(table,row && after.includes(row))
}
exec('pg_dump','-Fc','-f',tmp+'/snapshot','postgres')
exec('createdb','copy')
exec('pg_restore','-e','-d','copy',tmp+'/snapshot')
const copy=await open('copy')
test('restore',after===fingerprint('copy'))
test('rollback preserves new progress',(await migrateOn(copy,stage)).applied.length===0 && after===fingerprint('copy'))
assert.deepEqual(await history(copy),saved)
console.log('PASS historical rows 13/13')
await copy.query("update users set role='STUDENT' where role='INSTRUCTOR'")
assert.notEqual(after,fingerprint('copy'))
console.log('PASS role drift detected')
await Promise.all([a.end(),copy.end()])
