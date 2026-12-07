import {getDatabase} from '@netlify/database';
let instance;
export function pool(){const url=globalThis.Netlify?.env?.get('STAGING_DATABASE_URL')||process.env.STAGING_DATABASE_URL;if(!url)throw new Error('A separate STAGING_DATABASE_URL is required for the subproject');instance??=getDatabase({connectionString:url});return instance.pool;}
export async function tx(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
