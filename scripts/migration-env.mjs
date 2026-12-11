import {readFileSync,writeFileSync} from 'node:fs';
const [adminPath,appPath,output]=process.argv.slice(2);
const admin=JSON.parse(readFileSync(adminPath,'utf8'));
const app=JSON.parse(readFileSync(appPath,'utf8'));
writeFileSync(output,`DB_CONFIG_JSON=${JSON.stringify(admin)}\nAPP_DB_PASSWORD=${app.password}\n`,{mode:0o600});
