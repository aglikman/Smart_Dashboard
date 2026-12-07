import {mkdir,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {hashPassword} from '../src/api.mjs';
if(!process.stdin.isTTY)throw Error('Run interactively in a terminal. Do not put passwords in command arguments.');
async function prompt(label){process.stdout.write(label);process.stdin.setRawMode(true);process.stdin.resume();process.stdin.setEncoding('utf8');let value='';return new Promise((resolve,reject)=>{const listener=chunk=>{for(const char of chunk){if(char==='\u0003'){process.stdin.setRawMode(false);process.exit(130)}else if(char==='\r'||char==='\n'){process.stdin.removeListener('data',listener);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');resolve(value);return;}else if(char==='\u007f'){value=value.slice(0,-1)}else value+=char;}};process.stdin.on('data',listener);});}
const pass=await prompt('Choose staging admin password (12+ characters, hidden): ');
if(pass.length<12||pass!==await prompt('Confirm: '))throw Error('Passwords must match and contain 12+ characters.');
await mkdir('.local',{recursive:true,mode:0o700});await writeFile('.local/netlify-secrets.env',`APP_ENV=staging\nADMIN_PASSWORD_HASH=${hashPassword(pass)}\nBACKUP_JOB_TOKEN=${randomBytes(32).toString('hex')}\n`,{mode:0o600});console.log('Saved server values to .local/netlify-secrets.env. Upload securely to the staging project; never commit this file.');
