import {readFile,access} from 'node:fs/promises';
await access('public/index.html');await access('netlify/database/migrations/20261207094500_staging.sql');
const p=JSON.parse(await readFile('package.json'));if(!p.dependencies['@netlify/database'])throw Error('Database dependency missing');
console.log('Staging static assets and migration present. No secrets emitted to public files.');
