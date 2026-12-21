import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateSources,filterSources} from '../src/sources.js';

const registry=JSON.parse(await readFile(new URL('../data/sources.json',import.meta.url),'utf8'));
const valid=validateSources(registry);

test('source registry has all five scopes and stays manual until explicitly approved',()=>{
  assert.ok(valid.length>=12);
  assert.ok(valid.every(s=>s.collectionEnabled===false&&s.url.startsWith('https://')));
  for(const kind of ['intern','entry','contest','startup','policy']){
    const matched=filterSources(valid,kind);
    assert.ok(matched.length>0);
    assert.ok(matched.every(s=>s.kinds.includes(kind)));
  }
  assert.ok(filterSources(valid,'entry','employer').every(s=>s.group==='employer'&&s.kinds.includes('entry')));
  assert.equal(filterSources(valid,'contest','public').length,0);
  const priorities=filterSources(valid).map(s=>s.priority);
  assert.deepEqual(priorities,[...priorities].sort());
});
test('reject duplicates, unsafe links, invalid dates/scopes, and automatic activation',()=>{
  const s=registry.sources[0];
  for(const changed of [{url:'javascript:alert(1)'},{url:'https://user:pw@example.com'},{checkedAt:'2026-02-31'},{kinds:['career']},{collectionEnabled:true},{group:'unknown'}]){
    assert.throws(()=>validateSources({schemaVersion:1,sources:[{...s,...changed}]}));
  }
  assert.throws(()=>validateSources({schemaVersion:1,sources:[s,{...s,id:'different'}]}));
  assert.throws(()=>validateSources({schemaVersion:1,sources:[s,s]}));
  assert.throws(()=>validateSources({schemaVersion:2,sources:[s]}));
});
