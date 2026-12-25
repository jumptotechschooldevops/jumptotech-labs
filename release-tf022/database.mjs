import fs from 'node:fs'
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
const add=async(lo,hi)=>a.query("insert into lab_progress(student_id,lab_id,track,status,attempt_count,completion_count,first_completed_at,last_completed_at,first_attempt_at,updated_at) select 'drill-student-003','TF-'||lpad(i::text,3,'0'),'terraform','COMPLETED',2,1,now(),now(),now(),now() from generate_series($1::int,$2::int) i",[lo,hi])
await add(1,13)
const before=fingerprint('postgres')
test('upgrade unchanged',(await migrateOn(a,sql)).applied.length===0 && before===fingerprint('postgres'))
await add(14,50)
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
await copy.query("update users set role='STUDENT' where role='INSTRUCTOR'")
assert.notEqual(after,fingerprint('copy'))
console.log('PASS role drift detected')
await Promise.all([a.end(),copy.end()])
