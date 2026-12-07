import http from 'node:http';
import {PGlite} from '@electric-sql/pglite';
import {readFile,mkdir,readdir} from 'node:fs/promises';
import {createHandler,hashPassword} from '../src/api.mjs';
import {localPool} from '../tests/pool.mjs';
await mkdir('.local',{recursive:true});const db=new PGlite('.local/postgres');
await db.exec('CREATE TABLE IF NOT EXISTS _migrations(name text primary key)');
for(const name of (await readdir('netlify/database/migrations')).sort()){if(!(await db.query('SELECT 1 FROM _migrations WHERE name=$1',[name])).rows.length){await db.exec(await readFile('netlify/database/migrations/'+name,'utf8'));await db.query('INSERT INTO _migrations VALUES($1)',[name]);}}
if(!process.env.ADMIN_PASSWORD_HASH){if(!process.env.DEV_PASSWORD)throw Error('Set DEV_PASSWORD (local only) or ADMIN_PASSWORD_HASH');process.env.ADMIN_PASSWORD_HASH=hashPassword(process.env.DEV_PASSWORD);}
process.env.APP_ENV='staging';const handler=createHandler(localPool(db),k=>process.env[k]);
http.createServer(async(req,res)=>{try{if(req.url.startsWith('/staging/api/')){let parts=[];for await(const chunk of req)parts.push(chunk);const body=Buffer.concat(parts);const result=await handler(new Request('http://localhost:8093'+req.url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body}:{} )}),{ip:'local'});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));}else{const paths={'/staging/':'index.html','/staging/app.js':'app.js','/staging/style.css':'style.css'};const f=paths[req.url];if(!f){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(await readFile('public/'+f));}}catch{res.writeHead(500);res.end('Local server error');}}).listen(8093,'0.0.0.0',()=>console.log('Local staging running on port 8093 (synthetic data).'));
