import {readFile,access,mkdir,cp,rm,writeFile,readdir} from 'node:fs/promises';
await access('public/index.html');await access('netlify/database/migrations/20261207094500_staging.sql');
// Build a complete atomic snapshot: keep the repository's original site, add /staging/.
// Do not deploy only the staging folder to an existing site: that would replace its root.
await rm('.output',{recursive:true,force:true});await mkdir('.output/public',{recursive:true});
await cp('../public','.output/public',{recursive:true});await cp('public','.output/public/staging',{recursive:true});
await mkdir('.output/functions',{recursive:true});await cp('../netlify/functions','.output/functions',{recursive:true});
await cp('src','.output/src',{recursive:true});
const entry=(await readFile('netlify/functions/api.mjs','utf8')).replaceAll('../../src/','../src/');
await writeFile('.output/functions/gilguli-staging-api.mjs',entry);
for(const f of await readdir('../public')){const a=await readFile('../public/'+f),b=await readFile('.output/public/'+f);if(!a.equals(b))throw Error('Root asset changed: '+f);}
console.log('Combined subproject build complete. Repository root assets preserved byte-for-byte.');
