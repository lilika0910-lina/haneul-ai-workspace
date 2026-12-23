import {EXPERIENCE_FIELDS,JOB_FIELDS,makeExperienceRow,newExperienceData,validateExperienceData} from './experience-model.js';
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLSX_MIME=MIME;
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const xmlHead='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xml=s=>String(s??'').replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const u16=(v,n,x)=>v.setUint16(n,x,true),u32=(v,n,x)=>v.setUint32(n,x,true);
const concat=parts=>{const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let i=0;for(const x of parts){out.set(x,i);i+=x.length;}return out;};
export function crc32(bytes){
 let x=0xffffffff;for(const b of bytes){x^=b;for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0);}
 return (x^0xffffffff)>>>0;
}
// OOXML is a ZIP container. Store-mode output uses valid CRCs and a central directory.
export function zipStore(files){
 const local=[],central=[];let offset=0,centralSize=0;
 for(const [name,content] of Object.entries(files)){
  const n=encoder.encode(name),data=typeof content==='string'?encoder.encode(content):content,crc=crc32(data);
  const l=new Uint8Array(30+n.length),lv=new DataView(l.buffer);
  u32(lv,0,0x04034b50);u16(lv,4,20);u16(lv,6,0x800);u16(lv,12,0x21);u32(lv,14,crc);u32(lv,18,data.length);u32(lv,22,data.length);u16(lv,26,n.length);l.set(n,30);
  const c=new Uint8Array(46+n.length),cv=new DataView(c.buffer);
  u32(cv,0,0x02014b50);u16(cv,4,20);u16(cv,6,20);u16(cv,8,0x800);u16(cv,14,0x21);u32(cv,16,crc);u32(cv,20,data.length);u32(cv,24,data.length);u16(cv,28,n.length);u32(cv,42,offset);c.set(n,46);
  local.push(l,data);central.push(c);offset+=l.length+data.length;centralSize+=c.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);
 u32(v,0,0x06054b50);u16(v,8,central.length);u16(v,10,central.length);u32(v,12,centralSize);u32(v,16,offset);
 return concat([...local,...central,end]);
}
const cell=(value,row,col,header=false)=>`<c r="${String.fromCharCode(65+col)}${row}" s="${header?1:2}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
function worksheet(headers,rows,widths){
 return xmlHead+`<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${headers.map((h,i)=>cell(h,1,i,true)).join('')}</row>${rows.map((r,i)=>`<row r="${i+2}" ht="48" customHeight="1">${r.map((v,j)=>cell(v,i+2,j)).join('')}</row>`).join('')}</sheetData></worksheet>`;
}
export function createExperienceXlsx(input){
 const data=validateExperienceData(input);
 return zipStore({
 '[Content_Types].xml':xmlHead+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':xmlHead+`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
 'xl/workbook.xml':xmlHead+`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="경험 정리" sheetId="1" r:id="rId1"/><sheet name="직무 정리" sheetId="2" r:id="rId2"/></sheets></workbook>`,
 'xl/_rels/workbook.xml.rels':xmlHead+`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
 'xl/styles.xml':xmlHead+`<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF274666"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
 'xl/worksheets/sheet1.xml':worksheet(['경험명','WHY','WHAT','HOW(상황 포함)','결과','역량'],data.experiences.map(r=>EXPERIENCE_FIELDS.map(([k])=>r[k])),[24,35,35,65,42,35]),
 'xl/worksheets/sheet2.xml':worksheet(['직무명','업무 내용','지식기술','인성태도'],data.jobs.map(r=>JOB_FIELDS.map(([k])=>r[k])),[25,62,46,46])
 });
}
const MAX_FILE=4*1024*1024,MAX_XML=6*1024*1024,MAX_TOTAL=15*1024*1024;
export async function readZipFile(input){
 const b=input instanceof Uint8Array?input:new Uint8Array(input);if(b.length<22||b.length>MAX_FILE)throw Error('4MB 이하의 .xlsx 파일을 선택해 주세요.');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),g16=n=>v.getUint16(n,true),g32=n=>v.getUint32(n,true);
 let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(g32(i)===0x06054b50&&i+22+g16(i+20)===b.length){end=i;break;}
 if(end<0||g16(end+4)!==0||g16(end+6)!==0||g16(end+8)!==g16(end+10))throw Error('일반 XLSX 파일을 확인해 주세요.');
 const count=g16(end+10),start=g32(end+16),centralSize=g32(end+12);
 if(count>150||start+centralSize>end)throw Error('XLSX 구조가 너무 복잡하거나 손상되었습니다.');
 const entries=new Map();let off=start,total=0;
 for(let i=0;i<count;i++){
  if(off+46>start+centralSize||g32(off)!==0x02014b50)throw Error('손상된 XLSX 디렉터리입니다.');
  const flags=g16(off+8),method=g16(off+10),crc=g32(off+16),compressed=g32(off+20),size=g32(off+24),nl=g16(off+28),extra=g16(off+30),comment=g16(off+32),lo=g32(off+42);
  if(off+46+nl+extra+comment>start+centralSize)throw Error('손상된 XLSX 항목입니다.');
  const name=decoder.decode(b.subarray(off+46,off+46+nl));
  if(flags&1||![0,8].includes(method)||size>MAX_XML||(total+=size)>MAX_TOTAL||entries.has(name)||lo+30>start||g32(lo)!==0x04034b50)throw Error('지원하지 않는 XLSX 구조입니다.');
  const dataOffset=lo+30+g16(lo+26)+g16(lo+28);if(dataOffset+compressed>start)throw Error('손상된 XLSX 압축 데이터입니다.');
  entries.set(name,{method,crc,size,data:b.subarray(dataOffset,dataOffset+compressed)});
  off+=46+nl+extra+comment;
 }
 return {names:[...entries.keys()],async read(name){
  const e=entries.get(name);if(!e)throw Error('XLSX 구성 요소를 찾을 수 없습니다.');
  let bytes=e.data;
  if(e.method===8){
   if(typeof DecompressionStream!=='function')throw Error('이 브라우저는 XLSX 가져오기를 지원하지 않습니다. 최신 Chrome을 이용해 주세요.');
   let reader;try{reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();}catch{throw Error('이 브라우저의 XLSX 압축 해제 기능을 사용할 수 없습니다. 최신 Chrome을 이용해 주세요.');}
   const parts=[];let n=0;
   for(;;){const{value,done}=await reader.read();if(done)break;n+=value.length;if(n>e.size||n>MAX_XML){await reader.cancel();throw Error('XLSX 압축 크기가 허용 범위를 넘었습니다.');}parts.push(value);}
   bytes=concat(parts);
  }
  if(bytes.length!==e.size||crc32(bytes)!==e.crc)throw Error('XLSX 데이터 검증에 실패했습니다.');
  return decoder.decode(bytes);
 }};
}
const elements=(node,name)=>[...node.getElementsByTagNameNS('*',name)];
function parseXml(raw){
 if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('지원하지 않는 XLSX XML입니다.');
 const doc=new DOMParser().parseFromString(raw,'application/xml');
 if(elements(doc,'parsererror').length)throw Error('XLSX XML을 읽지 못했습니다.');
 return doc;
}
function rowMatrix(doc,shared){
 const matrix=[];
 for(const row of elements(doc,'row')){
  const ri=Number(row.getAttribute('r')||matrix.length+1)-1;
  if(!Number.isInteger(ri)||ri<0||ri>999)continue;
  const cells=[];
  for(const c of elements(row,'c')){
   const ref=c.getAttribute('r')||'',letters=ref.match(/^[A-Z]+/)?.[0];if(!letters)continue;
   const ci=[...letters].reduce((n,s)=>n*26+s.charCodeAt(0)-64,0)-1;if(ci<0||ci>39)continue;
   // Formulae/macros are never evaluated. Only text/cached primitive cell values.
   const v=elements(c,'v')[0]?.textContent||'',kind=c.getAttribute('t');
   cells[ci]=kind==='s'?(shared[Number(v)]||''):kind==='inlineStr'?elements(c,'t').map(t=>t.textContent).join(''):v;
  }
  matrix[ri]=cells;
 }
 return matrix;
}
const norm=s=>String(s||'').replace(/[\s·()_\-.]/g,'').toUpperCase();
function headerMap(row,kind){
 const keys=kind==='experiences'?['name','why','what','how','result','skills']:['name','duties','knowledge','attitude'];
 const recognizers=kind==='experiences'?[/^경험명$/,/^WHY/,/^WHAT/,/^HOW/,/^결과/,/^역량/]:[/^직무명$/,/^업무내용/,/지식기술/,/인성태도/];
 const map={};for(let i=0;i<keys.length;i++){const j=row.findIndex(v=>recognizers[i].test(norm(v)));if(j<0)return null;map[keys[i]]=j;}
 return map;
}
export function importExperienceMatrices(matrices,idFactory){
 const data=newExperienceData();let recognized=false;
 for(const matrix of matrices){
  for(const kind of ['experiences','jobs']){
   let found=-1,map=null;
   for(let i=0;i<matrix.length;i++){if(matrix[i]&&(map=headerMap(matrix[i],kind))){found=i;break;}}
   if(found<0)continue;recognized=true;
   let previousName='';
   for(const cells of matrix.slice(found+1)){
    if(!cells)continue;const rec=makeExperienceRow(kind,idFactory());
    for(const [k,j] of Object.entries(map))rec[k]=String(cells[j]??'').trim();
    if(!Object.keys(map).some(k=>rec[k]))continue;
    if(kind==='experiences'){if(rec.name)previousName=rec.name;else rec.name=previousName;}
    data[kind].push(rec);
   }
  }
  // Original user's vertical job template: retain nonempty values if present.
  if(!data.jobs.length&&matrix.some(row=>row?.some(c=>norm(c)==='직무정리'))){
   recognized=true;const rec=makeExperienceRow('jobs',idFactory());
   const content=(row,start)=>row.slice(start).filter(Boolean).map(String).join('\n').trim();
   for(let i=0;i<matrix.length;i++){
    const row=matrix[i];if(!row)continue;const label=norm(row[0]);
    if(label==='직무정리')rec.name=content(row,1);
    if(label==='업무내용'){
     let parts=[content(row,1)];
     for(let j=i+1;j<matrix.length;j++){const next=matrix[j];if(!next)continue;if(norm(next[0])==='필요역량')break;parts.push(content(next,0));}
     rec.duties=parts.filter(Boolean).join('\n');
    }
    if(label==='필요역량'){
     const knowledge=row.findIndex(c=>norm(c)==='지식기술'),attitude=row.findIndex(c=>norm(c)==='인성태도');
     for(let j=i+1;j<matrix.length;j++){const next=matrix[j];if(!next)continue;if(knowledge>=0&&next[knowledge])rec.knowledge+=(rec.knowledge?'\n':'')+next[knowledge];if(attitude>=0&&next[attitude])rec.attitude+=(rec.attitude?'\n':'')+next[attitude];}
    }
   }
   if(JOB_FIELDS.some(([k])=>rec[k]))data.jobs.push(rec);
  }
 }
 if(!recognized)throw Error('경험명/WHY/WHAT/HOW/결과/역량 또는 직무 정리 열을 찾을 수 없습니다.');
 return validateExperienceData(data);
}
export async function readExperienceXlsx(bytes,idFactory){
 const zip=await readZipFile(bytes),wb=parseXml(await zip.read('xl/workbook.xml')),rels=parseXml(await zip.read('xl/_rels/workbook.xml.rels'));
 const targets=new Map(elements(rels,'Relationship').filter(r=>r.getAttribute('Type')?.endsWith('/worksheet')&&r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 const shared=zip.names.includes('xl/sharedStrings.xml')?elements(parseXml(await zip.read('xl/sharedStrings.xml')),'si').map(x=>elements(x,'t').map(t=>t.textContent).join('')):[];
 const matrices=[];
 for(const sheet of elements(wb,'sheet').slice(0,20)){
  const t=targets.get(sheet.getAttributeNS(rel,'id')||sheet.getAttribute('r:id'));
  if(typeof t!=='string')continue;
  const p=t.startsWith('/')?t.slice(1):t.startsWith('xl/')?t:'xl/'+t;
  if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(p)||!zip.names.includes(p))continue;
  matrices.push(rowMatrix(parseXml(await zip.read(p)),shared));
 }
 return importExperienceMatrices(matrices,idFactory);
}
