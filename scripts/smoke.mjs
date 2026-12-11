import assert from 'node:assert/strict';
const base=(process.argv[2]||'http://localhost:8080').replace(/\/$/,'');
for(const route of ['/api/health','/api/message','/api/ready','/api/data']){
 const response=await fetch(base+route,{signal:AbortSignal.timeout(15000)});
 assert.equal(response.status,200,`${route} returns HTTP 200`);
 const data=await response.json();
 if(route.endsWith('/data')){assert.ok(Array.isArray(data)&&data.length>=3,'At least three seeded PostgreSQL records');}
 if(route.endsWith('/ready'))assert.equal(data.database,'connected');
 console.log(JSON.stringify({route,status:response.status,result:data}));
}
