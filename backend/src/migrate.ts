import {Pool} from 'pg';
import {databaseConfig} from './config.js';
const pool=new Pool({...await databaseConfig(),connectionTimeoutMillis:10000});
try {
 await pool.query(`CREATE TABLE IF NOT EXISTS sample_data(id SERIAL PRIMARY KEY,name VARCHAR(100) NOT NULL UNIQUE,description TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 INSERT INTO sample_data(name,description) VALUES ('Frontend','React assets delivered from Amazon S3 through CloudFront'),('Backend','Containerized Node.js API deployed to Amazon EC2'),('Database','PostgreSQL records queried from an isolated RDS instance') ON CONFLICT(name) DO NOTHING;`);
 if(process.env.APP_DB_PASSWORD){
   // A password literal is escaped separately; identifiers are fixed, never supplied by a request.
   const password=process.env.APP_DB_PASSWORD.replaceAll("'","''");
   await pool.query(`DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='cloudapp') THEN CREATE ROLE cloudapp LOGIN; END IF; END $$; ALTER ROLE cloudapp PASSWORD '${password}'; GRANT CONNECT ON DATABASE cloudapp TO cloudapp; GRANT USAGE ON SCHEMA public TO cloudapp; GRANT SELECT ON sample_data TO cloudapp;`);
 }
 console.log('Database migration completed');
}finally{await pool.end();}
