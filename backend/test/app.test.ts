import {describe,it,expect,afterEach} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app.js';
const rows=[{id:1,name:'Database',description:'Real database query'}];
const pool={query:async()=>({rows})} as any;
afterEach(()=>delete process.env.ORIGIN_TOKEN);
describe('API contract and security',()=>{
 it('returns the starter message',async()=>{const r=await request(createApp(pool,()=>{})).get('/api/message');expect(r.body.text).toBe('Hello from the backend!');});
 it('returns database rows',async()=>{const r=await request(createApp(pool,()=>{})).get('/api/data');expect(r.status).toBe(200);expect(r.body).toEqual(rows);});
 it('fails readiness when PostgreSQL is unavailable',async()=>{const r=await request(createApp({query:async()=>{throw Error('secret database password')}} as any,()=>{})).get('/api/ready');expect(r.status).toBe(503);expect(JSON.stringify(r.body)).not.toContain('secret');});
 it('rejects requests bypassing CloudFront origin authentication',async()=>{process.env.ORIGIN_TOKEN='test-token';expect((await request(createApp(pool,()=>{})).get('/api/data')).status).toBe(403);expect((await request(createApp(pool,()=>{})).get('/api/data').set('x-origin-token','test-token')).status).toBe(200);});
 it('publishes request, error, and response time metrics',async()=>{const logs:any[]=[];await request(createApp(pool,x=>logs.push(x))).get('/api/message');expect(logs[0].Requests).toBe(1);expect(logs[0].Latency).toBeGreaterThanOrEqual(0);expect(logs[0]._aws.CloudWatchMetrics[0].Namespace).toBe('CloudStack/API');});
 it('does not enable arbitrary CORS origins',async()=>{const r=await request(createApp(pool,()=>{})).get('/api/message').set('Origin','https://attacker.invalid');expect(r.headers['access-control-allow-origin']).not.toBe('https://attacker.invalid');});
});
