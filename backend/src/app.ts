import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import type {Pool} from 'pg';
export function createApp(pool:Pick<Pool,'query'>, log:(entry:object)=>void=entry=>console.log(JSON.stringify(entry))) {
 const app=express(); app.disable('x-powered-by'); app.set('trust proxy',1);
 app.use(helmet());
 app.use(cors({origin:process.env.FRONTEND_ORIGIN||'http://localhost:3000',methods:['GET','POST']}));
 app.use(express.json({limit:'8kb'}));
 app.use((req,res,next)=>{
   const start=performance.now();
   res.on('finish',()=>log({
     _aws:{Timestamp:Date.now(),CloudWatchMetrics:[{Namespace:'CloudStack/API',Dimensions:[['Service']],Metrics:[{Name:'Requests',Unit:'Count'},{Name:'Errors',Unit:'Count'},{Name:'Latency',Unit:'Milliseconds'}]}]},
     Service:'backend',Requests:1,Errors:res.statusCode>=500?1:0,Latency:Math.round((performance.now()-start)*100)/100,
     method:req.method,path:req.path,status:res.statusCode,version:process.env.APP_VERSION||'local'
   }));next();
 });
 app.use((req,res,next)=>{
   if(process.env.ORIGIN_TOKEN && req.get('x-origin-token')!==process.env.ORIGIN_TOKEN && req.path!=='/api/health') return res.status(403).json({error:'Origin access denied'});
   next();
 });
 app.use(rateLimit({windowMs:60_000,limit:120,standardHeaders:'draft-8',legacyHeaders:false}));
 app.get('/api/health',(_req,res)=>res.json({status:'OK',version:process.env.APP_VERSION||'local'}));
 app.get('/api/message',(_req,res)=>res.json({text:'Hello from the backend!',version:process.env.APP_VERSION||'local'}));
 app.get('/api/ready',async(_req,res)=>{try{await pool.query('SELECT 1');res.json({status:'ready',database:'connected'});}catch{res.status(503).json({status:'unavailable',database:'disconnected'});}});
 app.get('/api/data',async(_req,res)=>{try{const result=await pool.query('SELECT id, name, description, created_at FROM sample_data ORDER BY id');res.json(result.rows);}catch{res.status(503).json({error:'Database query failed'});}});
 app.post('/api/telemetry',(req,res)=>{
   log({event:'frontend_error',message:String(req.body.message||'Unknown browser error').slice(0,500),source:'react'});res.sendStatus(204);
 });
 app.use((_req,res)=>res.status(404).json({error:'Not found'}));
 return app;
}
