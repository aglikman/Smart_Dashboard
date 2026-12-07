import {randomBytes,createHash,scryptSync,timingSafeEqual} from 'node:crypto';
import {tx} from './db.mjs';
import {flushBackup,configured} from './backup.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const random=()=>randomBytes(32).toString('hex');
export function hashPassword(password,salt=random()){return salt+':'+scryptSync(password,salt,64).toString('hex');}
function verifyPassword(p,hash){try{const [s,h]=hash.split(':');const v=Buffer.from(h,'hex');const actual=scryptSync(p,s,64);return actual.length===v.length&&timingSafeEqual(actual,v);}catch{return false;}}
class Problem extends Error{constructor(message,status=400){super(message);this.status=status;}}
function text(p,k,required=true,max=150){if(typeof(p[k]??'')!=='string'||(required&&!p[k]?.trim())||(p[k]?.length??0)>max)throw new Problem('שדה לא תקין: '+k);return (p[k]||'').trim();}
function num(p,k,min=0,max=100000000){if(!Number.isInteger(p[k])||p[k]<min||p[k]>max)throw new Problem('מספר לא תקין: '+k);return p[k];}
function date(s,time=false){if(!s&&!time)return s;const pattern=time?/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/:/^\d{4}-\d{2}-\d{2}$/;if(!pattern.test(s)||!Number.isFinite(Date.parse(s)))throw new Problem('תאריך לא תקין');const d=new Date(s+(time?':00Z':'T00:00:00Z'));if(d.toISOString().slice(0,time?16:10)!==s)throw new Problem('תאריך לא תקין');return s;}
export function createHandler(pool,env,{backup=flushBackup}={}){return async(req,ctx={})=>{
 let cookie;const respond=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff',...(cookie?{'Set-Cookie':cookie}:{})}});
 try{
 if(env('APP_ENV')!=='staging')return respond({error:'סביבת הבדיקות לא הוגדרה'},503);
 const url=new URL(req.url),path=url.pathname.replace(/^\/staging\/api/,'');
 if(path==='/health')return respond({environment:'staging'});
 if(path==='/backup/job'&&req.method==='POST'){
  const expected=env('BACKUP_JOB_TOKEN');const supplied=req.headers.get('authorization')||'';
  if(!expected||sha(supplied)!==sha('Bearer '+expected))throw new Problem('אין הרשאה',401);
  return respond(await backup(pool,env));
 }
 let token=(req.headers.get('cookie')||'').match(/(?:^|;\s*)gg_staging_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 let session=token?(await pool.query('SELECT * FROM sessions WHERE token_hash=$1 AND expires_at>now()',[sha(token)])).rows[0]:null;
 if(path==='/session'&&req.method==='GET'){
  if(!session){token=random();session={csrf:random(),authenticated:false};await pool.query('INSERT INTO sessions(token_hash,csrf) VALUES($1,$2)',[sha(token),session.csrf]);
   cookie=`gg_staging_session=${token}; HttpOnly; SameSite=Strict; Path=/staging/; Max-Age=28800${url.protocol==='https:'?'; Secure':''}`;}
  return respond({authenticated:session.authenticated,csrf:session.csrf,configured:!!env('ADMIN_PASSWORD_HASH')});
 }
 if(!session)throw new Problem('יש להתחבר למערכת',401);
 if(req.method!=='GET'){
  const origin=req.headers.get('origin');if(origin&&origin!==url.origin)throw new Problem('מקור בקשה לא מורשה',403);
  if(req.headers.get('X-CSRF-Token')!==session.csrf)throw new Problem('יש לרענן את הדף',403);
 }
 let p={};if(req.method!=='GET'){const raw=await req.text();if(raw.length>32768)throw new Problem('בקשה גדולה מדי',413);try{p=JSON.parse(raw||'{}');}catch{throw new Problem('בקשה לא תקינה');}if(!p||Array.isArray(p)||typeof p!=='object')throw new Problem('בקשה לא תקינה');}
 if(path==='/login'&&req.method==='POST'){
  const password=text(p,'password',true,1024);const ip=sha(ctx.ip||'local');
  const allowed=await tx(pool,async c=>{await c.query('LOCK TABLE login_attempts IN EXCLUSIVE MODE');await c.query("DELETE FROM login_attempts WHERE created_at<now()-interval '5 minutes'");const count=+(await c.query('SELECT count(*) n FROM login_attempts WHERE ip_hash=$1',[ip])).rows[0].n;if(count>=10)return false;await c.query('INSERT INTO login_attempts(ip_hash) VALUES($1)',[ip]);return true;});
  if(!allowed)throw new Problem('יותר מדי ניסיונות; נסו שוב בעוד חמש דקות',429);
  if(!verifyPassword(password,env('ADMIN_PASSWORD_HASH')||''))throw new Problem('פרטי כניסה לא תקינים',401);
  const newToken=random(),csrf=random();await tx(pool,async c=>{await c.query('DELETE FROM sessions WHERE token_hash=$1 OR expires_at<now()',[sha(token)]);await c.query('INSERT INTO sessions(token_hash,csrf,authenticated) VALUES($1,$2,true)',[sha(newToken),csrf]);});
  cookie=`gg_staging_session=${newToken}; HttpOnly; SameSite=Strict; Path=/staging/; Max-Age=28800${url.protocol==='https:'?'; Secure':''}`;return respond({csrf});
 }
 if(!session.authenticated)throw new Problem('יש להתחבר למערכת',401);
 if(path==='/logout'&&req.method==='POST'){await pool.query('DELETE FROM sessions WHERE token_hash=$1',[sha(token)]);cookie='gg_staging_session=; HttpOnly; SameSite=Strict; Path=/staging/; Max-Age=0';return respond({ok:true});}
 if(path==='/backup'&&req.method==='GET'){const state=(await pool.query('SELECT * FROM backup_state WHERE id=1')).rows[0];return respond({...state,configured:configured(env),sheet_url:env('GOOGLE_SHEET_ID')?`https://docs.google.com/spreadsheets/d/${env('GOOGLE_SHEET_ID')}/edit`:null});}
 if(path==='/backup/retry'&&req.method==='POST')return respond(await backup(pool,env));
 if(req.method==='GET'){
  if(path==='/workshops')return respond((await pool.query('SELECT w.*,COUNT(e.id)::int enrolled FROM workshops w LEFT JOIN enrollments e ON e.workshop_id=w.id GROUP BY w.id ORDER BY starts_at')).rows);
  if(path==='/tasks')return respond((await pool.query("SELECT * FROM tasks ORDER BY done,due='' ASC,due,id DESC")).rows);
  let match=path.match(/^\/workshops\/(\d+)\/enrollments$/);if(match)return respond((await pool.query('SELECT e.*,COALESCE(SUM(p.amount_cents),0)::int paid_cents FROM enrollments e LEFT JOIN payments p ON p.enrollment_id=e.id WHERE workshop_id=$1 GROUP BY e.id ORDER BY e.id',[+match[1]])).rows);
  match=path.match(/^\/enrollments\/(\d+)\/payments$/);if(match)return respond((await pool.query('SELECT * FROM payments WHERE enrollment_id=$1 ORDER BY id',[+match[1]])).rows);
  throw new Problem('לא נמצא',404);
 }
 if(!['POST','PATCH'].includes(req.method))throw new Problem('פעולה לא נתמכת',405);
 const result=await tx(pool,async c=>{
  // Every write locks the revision first, serializing capacity checks and backup snapshots.
  await c.query('SELECT id FROM backup_state WHERE id=1 FOR UPDATE');let row,action;
  if(path==='/workshops'&&req.method==='POST'){
   const branch=text(p,'branch');if(!['יהוד','הרצליה','צפון תל אביב'].includes(branch))throw new Problem('סניף לא תקין');
   row=(await c.query('INSERT INTO workshops(name,branch,starts_at,capacity) VALUES($1,$2,$3,$4) RETURNING *',[text(p,'name'),branch,date(text(p,'starts_at'),true),num(p,'capacity',1,100)])).rows[0];action='workshop.created';
  }else if(path==='/tasks'&&req.method==='POST'){row=(await c.query('INSERT INTO tasks(title,owner,due) VALUES($1,$2,$3) RETURNING *',[text(p,'title'),text(p,'owner',false),date(text(p,'due',false))])).rows[0];action='task.created';
  }else if(/^\/tasks\/\d+$/.test(path)&&req.method==='PATCH'){
   if(typeof p.done!=='boolean')throw new Problem('סטטוס לא תקין');row=(await c.query('UPDATE tasks SET done=$1 WHERE id=$2 RETURNING *',[p.done,+path.split('/')[2]])).rows[0];action=p.done?'task.completed':'task.reopened';
  }else if(/^\/workshops\/\d+\/enrollments$/.test(path)&&req.method==='POST'){
   const wid=+path.split('/')[2],w=(await c.query('SELECT capacity FROM workshops WHERE id=$1',[wid])).rows[0];if(!w)throw new Problem('הסדנה לא נמצאה',404);
   const count=+(await c.query('SELECT count(*) n FROM enrollments WHERE workshop_id=$1',[wid])).rows[0].n;if(count>=w.capacity)throw new Problem('הסדנה מלאה',409);
   row=(await c.query('INSERT INTO enrollments(workshop_id,parent,child,phone,price_cents) VALUES($1,$2,$3,$4,$5) RETURNING *',[wid,text(p,'parent'),text(p,'child'),text(p,'phone',false,40),num(p,'price_cents')])).rows[0];action='enrollment.created';
  }else if(/^\/enrollments\/\d+\/payments$/.test(path)&&req.method==='POST'){
   const eid=+path.split('/')[2],ref=text(p,'reference'),amount=num(p,'amount_cents',1),method=text(p,'method');if(!['card','cash','buyme','transfer'].includes(method))throw new Problem('אמצעי תשלום לא תקין');
   const existing=(await c.query('SELECT * FROM payments WHERE reference=$1',[ref])).rows[0];if(existing){if(existing.enrollment_id===eid&&existing.amount_cents===amount&&existing.method===method)return {...existing,duplicate:true};throw new Problem('אסמכתא קיימת עם פרטים שונים',409);}
   const e=(await c.query('SELECT price_cents FROM enrollments WHERE id=$1',[eid])).rows[0];if(!e)throw new Problem('הרישום לא נמצא',404);
   const paid=+(await c.query('SELECT COALESCE(SUM(amount_cents),0) n FROM payments WHERE enrollment_id=$1',[eid])).rows[0].n;if(paid+amount>e.price_cents)throw new Problem('התשלום גבוה מהיתרה',409);
   row=(await c.query('INSERT INTO payments(enrollment_id,amount_cents,method,reference) VALUES($1,$2,$3,$4) RETURNING *',[eid,amount,method,ref])).rows[0];action='payment.recorded';
  }else throw new Problem('לא נמצא',404);
  if(!row)throw new Problem('הרשומה לא נמצאה',404);
  await c.query('INSERT INTO audit(action,entity_id) VALUES($1,$2)',[action,row.id]);await c.query('UPDATE backup_state SET revision=revision+1 WHERE id=1');return row;
 });
 // A failed Google request never rolls back a successful business transaction.
 const work=async()=>{for(let i=0;i<3;i++){const r=await backup(pool,env);if(r.status!=='pending')break;await new Promise(resolve=>setTimeout(resolve,1000*(i+1)));}};
 if(ctx.waitUntil)ctx.waitUntil(work());else await work();return respond(result,result.duplicate?200:201);
 }catch(e){if(e instanceof Problem)return respond({error:e.message},e.status);console.error('Request failed',e.code||e.name);return respond({error:'שגיאת שרת. הפעולה לא אושרה; יש לבדוק את הרשימה לפני ניסיון חוזר.'},500);}
};}
