import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeOpportunities,filterItems,VIEWS} from '../src/model.js';
import {matchType} from '../src/fit.js';
import {category} from '../src/calendar.js';
test('startup and policy records are separate from contests and jobs',()=>{
  const base={id:'sample-program',kind:'program',category:'startup',organization:'기관',title:'창업보육',location:'전북',track:'입주',deadline:'2027-01-30',tags:['창업'],sourceUrl:'https://example.com/program',verifiedAt:'2026-12-21'};
  const records=normalizeOpportunities([base,{...base,id:'policy-one',category:'policy'},{...base,id:'contest-one',kind:'contest',category:'contest'}]);
  const found=filterItems(records,{kind:'program'},undefined,'2026-12-21');
  assert.equal(found.length,2);
  assert.deepEqual(found.map(matchType).sort(),['policy','startup']);
  assert.ok(found.every(x=>category(x)==='program'));
  assert.equal(filterItems(records,{kind:'contest'},undefined,'2026-12-21').length,1);
  assert.ok(VIEWS.some(([id])=>id==='programs'));
});
