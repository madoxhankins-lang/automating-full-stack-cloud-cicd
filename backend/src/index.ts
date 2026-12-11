import {Pool} from 'pg';
import {createApp} from './app.js';
import {databaseConfig} from './config.js';
const pool=new Pool({...await databaseConfig(),max:10,idleTimeoutMillis:30000,connectionTimeoutMillis:5000,statement_timeout:5000});
pool.on('error',()=>console.error(JSON.stringify({event:'pool_error',message:'Database pool connection error'})));
const server=createApp(pool).listen(Number(process.env.PORT||8080),'0.0.0.0',()=>console.log(JSON.stringify({event:'started',port:8080})));
async function shutdown(){server.close(async()=>{await pool.end();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
