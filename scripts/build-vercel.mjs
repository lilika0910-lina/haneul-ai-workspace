import {mkdir,copyFile,readdir} from 'node:fs/promises';
const base=new URL('../',import.meta.url);
for(const p of ['src','data'])await mkdir(new URL('public/'+p+'/',base),{recursive:true});
for(const f of await readdir(new URL('src/',base))){
  if(/^[\w.-]+\.(js|css)$/.test(f))await copyFile(new URL('src/'+f,base),new URL('public/src/'+f,base));
}
await copyFile(new URL('data/sources.json',base),new URL('public/data/sources.json',base));
