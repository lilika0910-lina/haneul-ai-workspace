// Read consistent private content and an authoritative revision from storage metadata.
// The get() SDK derives etag from the delivery HTTP response, which can omit/alter it.
// A mismatching tag is only accepted after an uncached read bracketed by equal head() revisions.
const opts=()=>({access:'private',useCache:false,abortSignal:AbortSignal.timeout(8000)});
const tag=v=>typeof v==='string'&&v.trim()&&!/^W\//i.test(v)?v:null;
async function cancel(data){try{await data?.stream?.cancel();}catch{}}
export async function readVersionedBlob(store,pathname){
 const read=()=>store.get(pathname,opts());
 const saved=await read();
 if(!saved)return null;
 if(!saved.stream)throw Error('Missing private blob content');
 const observed=tag(saved.blob?.etag);
 if(typeof store.head!=='function'){
  if(!observed){await cancel(saved);throw Error('Missing private blob revision');}
  return {revision:observed,value:await new Response(saved.stream).json()};
 }
 const head=async(ref)=>{const data=await store.head(ref,{abortSignal:AbortSignal.timeout(8000)});const etag=tag(data?.etag);if(!etag)throw Error('Missing authoritative blob revision');return etag;};
 const reference=saved.blob?.url||pathname;
 let revision;
 try{revision=await head(reference);}catch(e){await cancel(saved);throw e;}
 if(observed===revision)return {revision,value:await new Response(saved.stream).json()};
 await cancel(saved);
 for(let i=0;i<3;i++){
  const newer=await read();
  if(!newer)return null;
  if(!newer.stream)throw Error('Missing private blob content');
  let after;
  try{after=await head(newer.blob?.url||reference);}catch(e){await cancel(newer);throw e;}
  if(revision===after)return {revision:after,value:await new Response(newer.stream).json()};
  await cancel(newer);revision=after;
 }
 const error=Error('Private blob changed during consistent read');error.name='BlobPreconditionFailedError';throw error;
}
export function privateStorageCode(error){
 const known=new Set(['BlobPreconditionFailedError','BlobAccessError','BlobServiceRateLimited','BlobStoreSuspendedError','BlobServiceNotAvailable','BlobUnknownError','BlobNotFoundError','BlobStoreNotFoundError','BlobRequestAbortedError','TimeoutError']);
 return known.has(error?.name)?error.name:'PRIVATE_STORE_ERROR';
}
