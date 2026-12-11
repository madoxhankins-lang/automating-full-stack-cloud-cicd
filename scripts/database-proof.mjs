// Execute inside the deployed backend container: node --input-type=module < this-file.
import {Pool} from 'pg';
import {databaseConfig} from './dist/config.js';
const pool=new Pool({...await databaseConfig(),connectionTimeoutMillis:5000});
try{
 const result=await pool.query(`SELECT current_user AS database_user,current_database() AS database_name,
 (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
 has_table_privilege(current_user,'sample_data','SELECT') AS can_select,
 has_table_privilege(current_user,'sample_data','INSERT') AS can_insert,
 has_table_privilege(current_user,'sample_data','DELETE') AS can_delete,
 (SELECT count(*)::int FROM sample_data) AS records`);
 console.log(JSON.stringify(result.rows[0],null,2));
}finally{await pool.end();}
