import {readFile,writeFile} from 'node:fs/promises';
import {normalizeOpportunities} from '../src/model.js';
const input=new URL('../data/imports.json',import.meta.url);
const output=new URL('../data/opportunities.json',import.meta.url);
const raw=JSON.parse(await readFile(input,'utf8'));
const items=normalizeOpportunities(raw);
const previous=JSON.parse(await readFile(output,'utf8'));
const same=previous.schemaVersion===1&&JSON.stringify(previous.items)===JSON.stringify(items);
if(!same){
  if(process.argv.includes('--check')){console.error('공고 데이터 불일치. npm run refresh를 실행하세요.');process.exitCode=1;}
  else{await writeFile(output,JSON.stringify({schemaVersion:1,updatedAt:new Date().toISOString(),items},null,2)+'\n');console.log('공고 데이터 갱신: '+items.length+'건');}
}else console.log('공고 데이터 검증 완료: '+items.length+'건 (변경 없음)');
