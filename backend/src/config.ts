import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { readFileSync } from 'node:fs';
export interface DbConfig {host:string;port:number;database:string;user:string;password:string;ssl?:object|false}
export async function databaseConfig(parameter=process.env.DB_PARAMETER):Promise<DbConfig> {
  if(process.env.DB_CONFIG_JSON) return {...JSON.parse(process.env.DB_CONFIG_JSON),ssl:process.env.NODE_ENV==='production'?{ca:readFileSync('/app/certs/rds-ca.pem','utf8'),rejectUnauthorized:true}:false};
  if(parameter){
    const ssm=new SSMClient({region:process.env.AWS_REGION,maxAttempts:3});
    const result=await ssm.send(new GetParameterCommand({Name:parameter,WithDecryption:true}));
    if(!result.Parameter?.Value) throw new Error('Missing database configuration');
    return {...JSON.parse(result.Parameter.Value),ssl:{ca:readFileSync('/app/certs/rds-ca.pem','utf8'),rejectUnauthorized:true}};
  }
  if(!process.env.DB_PASSWORD) throw new Error('DB_PASSWORD or DB_PARAMETER is required');
  return {host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),database:process.env.DB_NAME||'cloudapp',user:process.env.DB_USER||'cloudapp',password:process.env.DB_PASSWORD,ssl:false};
}
