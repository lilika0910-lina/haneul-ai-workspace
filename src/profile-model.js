// 맞춤 프로필(P0-1): 기기 localStorage 또는 호스팅 Private Blob에만 저장합니다.
// 공개 피드·GitHub 저장소·공개 링크에는 절대 포함하지 않습니다.
export const MATCH_PROFILE_FIELDS = Object.freeze([
  ['name','이름',80],
  ['major','전공',120],
  ['skills','핵심 역량',1200],
  ['desiredFields','희망 분야',600],
  ['industries','관심 산업',600],
  ['regions','희망 지역',300],
  ['intro','한 줄 소개',600]
]);
export const MATCH_PROFILE_MAX_BYTES = 20_000;
export const MATCH_PROFILE_NOTICE = '맞춤 프로필은 이 기기(브라우저) 또는 로그인한 비공개 저장소에만 저장됩니다. 공개 피드, GitHub 저장소, 공개 링크에는 절대 업로드하지 않습니다.';
export const blankMatchProfile = () => ({schemaVersion:1,...Object.fromEntries(MATCH_PROFILE_FIELDS.map(([key])=>[key,'']))});
export function validateMatchProfile(input) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('맞춤 프로필 형식을 확인해 주세요.');
  if(input.schemaVersion!==undefined&&input.schemaVersion!==1)throw Error('맞춤 프로필 버전을 확인해 주세요.');
  const out=blankMatchProfile();
  for(const [key,label,max] of MATCH_PROFILE_FIELDS){
    const value=input[key]??'';
    if(typeof value!=='string'||value.length>max)throw Error(label+'은(는) '+max+'자 이하로 입력해 주세요.');
    out[key]=value;
  }
  if(new TextEncoder().encode(JSON.stringify(out)).byteLength>MATCH_PROFILE_MAX_BYTES-512)throw Error('맞춤 프로필 저장 용량을 넘었습니다. 내용을 줄여 주세요.');
  return out;
}
export function isBlankMatchProfile(data) {
  return !MATCH_PROFILE_FIELDS.some(([key])=>String(data?.[key]??'').trim());
}
export function filledMatchProfileFields(data) {
  return MATCH_PROFILE_FIELDS.filter(([key])=>String(data?.[key]??'').trim()).map(([key])=>key);
}
