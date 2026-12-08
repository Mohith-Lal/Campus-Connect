import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory=mkdtempSync(join(tmpdir(),'campus-faculty-requests-'))
process.env.DB_PATH=join(temporaryDirectory,'requests.db');process.env.NODE_ENV='test';process.env.JWT_SECRET='campus-connect-test-jwt-secret'
const [{default:app},{default:db},{seedAllData}]=await Promise.all([import('../src/app.js'),import('../src/config/db.js'),import('../db/seed.js')])
let server,baseUrl,studentToken,studentTwoToken,facultyToken,otherFacultyToken,facultyId
async function login(email,password){const response=await fetch(`${baseUrl}/api/auth/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});return response.json()}
function headers(token){return {authorization:`Bearer ${token}`,'content-type':'application/json'}}
async function json(path,token,method='GET',body){const response=await fetch(`${baseUrl}/api${path}`,{method,headers:headers(token),...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,body:response.status===204?null:await response.json()}}
before(async()=>{await seedAllData();facultyId=db.prepare("SELECT id FROM faculty WHERE user_id=(SELECT id FROM users WHERE email='mamatha@gmail.com')").get().id;server=app.listen(0);await once(server,'listening');baseUrl=`http://127.0.0.1:${server.address().port}`;studentToken=(await login('24ug1bycs1001@bmsit.in','Student@123')).token;studentTwoToken=(await login('24ug1bycs1002@bmsit.in','Student@123')).token;facultyToken=(await login('mamatha@gmail.com','Faculty@123')).token;otherFacultyToken=(await login('arnab@gmail.com','Faculty@123')).token})
after(async()=>{server.close();await once(server,'close');db.close();rmSync(temporaryDirectory,{recursive:true,force:true})})

test('students create private pending requests and faculty can accept only addressed requests',async()=>{
  const created=await json('/faculty-requests/requests',studentToken,'POST',{faculty_id:facultyId,reason:'Discuss project',request_type:'normal',requested_mode:'asap',additional_message:''})
  assert.equal(created.status,201);assert.equal(created.body.status,'pending');assert.match(created.body.public_id,/^FAR-/)
  const own=await json('/faculty-requests/requests/mine',studentToken)
  assert.ok(own.body.some(item=>item.public_id===created.body.public_id))
  const anotherStudent=await json(`/faculty-requests/requests/${created.body.public_id}`,studentTwoToken)
  assert.equal(anotherStudent.status,404)
  const incoming=await json('/faculty-requests/requests/incoming',facultyToken)
  assert.equal(incoming.status,200);assert.ok(incoming.body.some(item=>item.public_id===created.body.public_id))
  const otherIncoming=await json('/faculty-requests/requests/incoming',otherFacultyToken)
  assert.equal(otherIncoming.status,200);assert.equal(otherIncoming.body.some(item=>item.public_id===created.body.public_id),false)
  const forbiddenResponse=await json(`/faculty-requests/requests/${created.body.public_id}/respond`,otherFacultyToken,'PUT',{action:'rejected'})
  assert.equal(forbiddenResponse.status,404)
  const accepted=await json(`/faculty-requests/requests/${created.body.public_id}/respond`,facultyToken,'PUT',{action:'accepted'})
  assert.equal(accepted.status,200);assert.equal(accepted.body.status,'accepted');assert.ok(accepted.body.meeting_at)
  const duplicate=await json(`/faculty-requests/requests/${created.body.public_id}/respond`,facultyToken,'PUT',{action:'rejected',message:'later'})
  assert.equal(duplicate.status,409)
  const notices=await json('/faculty-requests/notifications',studentToken)
  assert.ok(notices.body.some(item=>item.request_id===created.body.id&&item.kind==='faculty_response'))
})

test('urgent requests follow the same save, faculty inbox and notification flow',async()=>{
  const created=await json('/faculty-requests/requests',studentTwoToken,'POST',{faculty_id:facultyId,reason:'Urgent project issue',request_type:'urgent',requested_mode:'asap',additional_message:''})
  assert.equal(created.status,201);assert.equal(created.body.request_type,'urgent');assert.equal(created.body.status,'pending')
  const incoming=await json('/faculty-requests/requests/incoming',facultyToken)
  assert.ok(incoming.body.some(item=>item.public_id===created.body.public_id&&item.student_identifier))
  const notice=await json('/faculty-requests/notifications',facultyToken)
  assert.ok(notice.body.some(item=>item.request_id===created.body.id&&item.kind==='faculty_request'))
})

test('request validation and role access are enforced',async()=>{
  const invalid=await json('/faculty-requests/requests',studentToken,'POST',{faculty_id:facultyId,reason:' ',request_type:'urgent',requested_mode:'preferred'})
  assert.equal(invalid.status,400)
  const facultyCreate=await json('/faculty-requests/requests',facultyToken,'POST',{faculty_id:facultyId,reason:'x',request_type:'urgent',requested_mode:'asap'})
  assert.equal(facultyCreate.status,403)
})
