// Run inside the release Linux container. gh is a local stub; never contacts GitHub.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const workflow=fs.readFileSync('.github/workflows/release.yml','utf8');
function step(name){
 const section=workflow.split(`      - name: ${name}\n`)[1]?.split(/\n      - /)[0];
 assert(section,'Missing step '+name);
 const command=section.split('        run: |\n')[1];assert(command);
 return {section,command:command.split('\n').map(line=>line.replace(/^          /,'')).join('\n')};
}
const publish=step('Publish release'),notify=step('Notify dev-ops');
assert(workflow.indexOf('name: Validate deployable archive')<workflow.indexOf('name: Publish release'));
assert(workflow.indexOf('name: Publish release')<workflow.indexOf('name: Notify dev-ops'));
for(const s of [publish,notify])assert(s.section.includes("github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')"),'Manual runs must never publish or dispatch, including when run against a tag');
assert(notify.section.includes("steps.publish.outcome == 'success'"));
assert(notify.section.includes('${{ secrets.DEVOPS_DISPATCH_TOKEN }}'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dispatch-check-'));
try{
 const gh=path.join(dir,'gh'),log=path.join(dir,'calls.jsonl');
 fs.writeFileSync(gh,`#!/usr/bin/env node
import('node:fs').then(fs=>{const a=process.argv.slice(2);fs.appendFileSync(process.env.MOCK_LOG,JSON.stringify(a)+'\\n');if(a[0]==='api'&&process.env.FAIL_DISPATCH==='1')process.exitCode=1;if(a[0]==='release'&&a[1]==='upload'&&process.env.FAIL_UPLOAD==='1')process.exitCode=1;});
`);fs.chmodSync(gh,0o755);
 const run=(command,env={})=>spawnSync('bash',['-c',command],{encoding:'utf8',env:{...process.env,PATH:dir+':'+process.env.PATH,MOCK_LOG:log,GITHUB_REF_NAME:'v9.8.7-rc.1',GH_TOKEN:'offline-placeholder',...env}});
 let r=run(notify.command);assert.equal(r.status,0,r.stderr);
 const args=JSON.parse(fs.readFileSync(log,'utf8').trim());
 assert.equal(args[0],'api');assert.equal(args[1],'repos/bonshad2026/devops-stage/dispatches');
 const fields=Object.fromEntries(args.flatMap((arg,i)=>arg==='-f'?[args[i+1].split(/=(.*)/s).slice(0,2)]:[]));
 const payload={event_type:fields.event_type,client_payload:{project:fields['client_payload[project]'],version:fields['client_payload[version]']}};
 assert.deepEqual(payload,{event_type:'release',client_payload:{project:'content-creator',version:'9.8.7-rc.1'}});
 fs.writeFileSync(log,'');r=run(notify.command,{GH_TOKEN:''});assert.notEqual(r.status,0);assert.match(r.stdout,/::error::/);assert.equal(fs.readFileSync(log,'utf8'),'');
 r=run(notify.command,{FAIL_DISPATCH:'1'});assert.notEqual(r.status,0,'Dispatch failure must fail the step');
 fs.writeFileSync(log,'');r=run(publish.command+'\n'+notify.command,{FAIL_UPLOAD:'1'});assert.notEqual(r.status,0);assert(!fs.readFileSync(log,'utf8').includes('dispatches'),'Failed upload must stop before dispatch');
 console.log('Release workflow checks passed: actual-version payload, secret requirement, dispatch failure, upload failure and dry-run gates; zero network calls.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
