import * as pulumi from '@pulumi/pulumi';
import * as aws from '@pulumi/aws';
import * as random from '@pulumi/random';
const config=new pulumi.Config();
const region=aws.config.region||'us-east-2';
const stack=pulumi.getStack();
const prefix=`cloud-stack-${stack}`;
const tags={Project:'CloudStack',ManagedBy:'Pulumi',Environment:stack};
const repo=config.require('githubRepository');
const githubSubject=config.get('githubOidcSubject')||`repo:${repo}:ref:refs/heads/main`;
const adminCidr=config.require('adminCidr');
if(!/^\d+\.\d+\.\d+\.\d+\/32$/.test(adminCidr)) throw Error('adminCidr must be a single trusted IPv4 address (/32)');
const account=aws.getCallerIdentityOutput({});
const azs=aws.getAvailabilityZonesOutput({state:'available'});
const vpc=new aws.ec2.Vpc('vpc',{cidrBlock:'10.42.0.0/16',enableDnsHostnames:true,enableDnsSupport:true,tags:{...tags,Name:prefix}});
const igw=new aws.ec2.InternetGateway('internet',{vpcId:vpc.id,tags});
const publicSubnet=new aws.ec2.Subnet('public',{vpcId:vpc.id,cidrBlock:'10.42.1.0/24',availabilityZone:azs.names.apply(a=>a[0]),mapPublicIpOnLaunch:true,tags:{...tags,Name:`${prefix}-public`}});
const privateSubnets=[0,1].map(i=>new aws.ec2.Subnet(`database-private-${i}`,{vpcId:vpc.id,cidrBlock:`10.42.${10+i}.0/24`,availabilityZone:azs.names.apply(a=>a[i]),mapPublicIpOnLaunch:false,tags:{...tags,Name:`${prefix}-database-${i}`}}));
const publicRoutes=new aws.ec2.RouteTable('public-routes',{vpcId:vpc.id,routes:[{cidrBlock:'0.0.0.0/0',gatewayId:igw.id}],tags});
new aws.ec2.RouteTableAssociation('public-route-association',{subnetId:publicSubnet.id,routeTableId:publicRoutes.id});
const privateRoutes=new aws.ec2.RouteTable('private-routes',{vpcId:vpc.id,tags});
privateSubnets.forEach((s,i)=>new aws.ec2.RouteTableAssociation(`private-route-${i}`,{subnetId:s.id,routeTableId:privateRoutes.id}));
const cloudfrontPrefix=aws.ec2.getManagedPrefixListOutput({name:'com.amazonaws.global.cloudfront.origin-facing'});
const apiSg=new aws.ec2.SecurityGroup('api-sg',{vpcId:vpc.id,description:'CloudFront API origin and explicitly trusted administration',ingress:[{protocol:'tcp',fromPort:8080,toPort:8080,prefixListIds:[cloudfrontPrefix.id],description:'CloudFront origin traffic only'},{protocol:'tcp',fromPort:22,toPort:22,cidrBlocks:[adminCidr],description:'Operator SSH'}],egress:[{protocol:'-1',fromPort:0,toPort:0,cidrBlocks:['0.0.0.0/0']}],tags});
const dbSg=new aws.ec2.SecurityGroup('database-sg',{vpcId:vpc.id,description:'Only API instances can connect to PostgreSQL',ingress:[{protocol:'tcp',fromPort:5432,toPort:5432,securityGroups:[apiSg.id]}],egress:[],tags});
const subnetGroup=new aws.rds.SubnetGroup('database-subnets',{subnetIds:privateSubnets.map(s=>s.id),tags});
const params=new aws.rds.ParameterGroup('postgres-parameters',{family:'postgres16',parameters:[{name:'rds.force_ssl',value:'1',applyMethod:'pending-reboot'},{name:'max_connections',value:'100',applyMethod:'pending-reboot'},{name:'log_min_duration_statement',value:'1000',applyMethod:'immediate'},{name:'log_connections',value:'1',applyMethod:'immediate'}],tags});
const masterPassword=new random.RandomPassword('database-admin-password',{length:32,special:false});
const appPassword=new random.RandomPassword('database-app-password',{length:32,special:false});
const originPassword=new random.RandomPassword('origin-password',{length:48,special:false});
const db=new aws.rds.Instance('database',{identifier:prefix,engine:'postgres',engineVersion:config.get('postgresVersion')||'16',instanceClass:'db.t3.micro',allocatedStorage:20,maxAllocatedStorage:30,storageType:'gp3',storageEncrypted:true,dbName:'cloudapp',username:'cloudadmin',password:masterPassword.result,port:5432,dbSubnetGroupName:subnetGroup.name,vpcSecurityGroupIds:[dbSg.id],parameterGroupName:params.name,publiclyAccessible:false,multiAz:false,backupRetentionPeriod:1,skipFinalSnapshot:true,deletionProtection:false,autoMinorVersionUpgrade:true,enabledCloudwatchLogsExports:['postgresql','upgrade'],performanceInsightsEnabled:true,performanceInsightsRetentionPeriod:7,tags});
const parameterPrefix=`/${prefix}`;
const dbConfig=(user:string,password:pulumi.Input<string>)=>pulumi.all([db.address,password]).apply(([host,password])=>JSON.stringify({host,port:5432,database:'cloudapp',user,password}));
const appParameter=new aws.ssm.Parameter('app-db-config',{name:`${parameterPrefix}/database-app`,type:'SecureString',value:dbConfig('cloudapp',appPassword.result),tags});
const adminParameter=new aws.ssm.Parameter('admin-db-config',{name:`${parameterPrefix}/database-admin`,type:'SecureString',value:dbConfig('cloudadmin',masterPassword.result),tags});
const originParameter=new aws.ssm.Parameter('origin-token',{name:`${parameterPrefix}/origin-token`,type:'SecureString',value:originPassword.result,tags});
const ecr=new aws.ecr.Repository('backend-images',{name:`${prefix}-backend`,imageTagMutability:'IMMUTABLE',imageScanningConfiguration:{scanOnPush:true},encryptionConfigurations:[{encryptionType:'AES256'}],tags});
new aws.ecr.LifecyclePolicy('image-retention',{repository:ecr.name,policy:JSON.stringify({rules:[{rulePriority:1,description:'Keep the most recent 20 release images',selection:{tagStatus:'any',countType:'imageCountMoreThan',countNumber:20},action:{type:'expire'}}]})});
const backendLogs=new aws.cloudwatch.LogGroup('backend-logs',{name:`/${prefix}/backend`,retentionInDays:7,tags});
const systemLogs=new aws.cloudwatch.LogGroup('system-logs',{name:`/${prefix}/system`,retentionInDays:7,tags});
const runtime=new aws.iam.Role('runtime-role',{assumeRolePolicy:JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Allow',Principal:{Service:'ec2.amazonaws.com'},Action:'sts:AssumeRole'}]}),tags});
new aws.iam.RolePolicy('runtime-policy',{role:runtime.id,policy:pulumi.all([ecr.arn,appParameter.arn,originParameter.arn,backendLogs.arn,systemLogs.arn]).apply(([image,db,origin,logs,system])=>JSON.stringify({Version:'2012-10-17',Statement:[
 {Effect:'Allow',Action:['ecr:GetAuthorizationToken'],Resource:'*'},
 {Effect:'Allow',Action:['ecr:BatchGetImage','ecr:GetDownloadUrlForLayer','ecr:BatchCheckLayerAvailability'],Resource:image},
 {Effect:'Allow',Action:['ssm:GetParameter'],Resource:[db,origin]},
 {Effect:'Allow',Action:['logs:CreateLogStream','logs:PutLogEvents','logs:DescribeLogStreams'],Resource:[`${logs}:*`,`${system}:*`]},
 {Effect:'Allow',Action:['cloudwatch:PutMetricData'],Resource:'*',Condition:{StringEquals:{'cloudwatch:namespace':'CWAgent'}}}
]}))});
const profile=new aws.iam.InstanceProfile('instance-profile',{role:runtime.name,tags});
const key=new aws.ec2.KeyPair('deployment-key',{publicKey:config.require('sshPublicKey'),tags});
const ami=aws.ec2.getAmiOutput({owners:['amazon'],mostRecent:true,filters:[{name:'name',values:['amzn2-ami-hvm-2.0.*-x86_64-gp2']},{name:'state',values:['available']}]});
const cloudwatchConfig=JSON.stringify({agent:{metrics_collection_interval:60},metrics:{namespace:'CWAgent',append_dimensions:{InstanceId:'${aws:InstanceId}'},metrics_collected:{mem:{measurement:['mem_used_percent']},disk:{measurement:['used_percent'],resources:['/'],drop_device:true}}},logs:{logs_collected:{files:{collect_list:[{file_path:'/var/log/cloud-init-output.log',log_group_name:`/${prefix}/system`,log_stream_name:'{instance_id}/bootstrap'}]}}}});
const renderUserData=(dbName:string,originName:string,logName:string)=>`#!/bin/bash
set -euxo pipefail
yum update -y
amazon-linux-extras install docker -y
yum install -y amazon-cloudwatch-agent
systemctl enable --now docker
usermod -aG docker ec2-user
mkdir -p /opt/cloud-stack
chmod 755 /opt/cloud-stack
cat > /opt/cloud-stack/settings.env <<'SETTINGS'
AWS_REGION=${region}
DB_PARAMETER=${dbName}
ORIGIN_PARAMETER=${originName}
LOG_GROUP=${logName}
SETTINGS
cat > /opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json <<'CWCONFIG'
${cloudwatchConfig}
CWCONFIG
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json
touch /opt/cloud-stack/bootstrap-complete
`;
// Render output-dependent configuration without embedding database passwords in user data.
const renderedUserData=pulumi.all([appParameter.name,originParameter.name,backendLogs.name]).apply(([dbName,originName,logName])=>renderUserData(dbName,originName,logName));
const instance=new aws.ec2.Instance('api-instance',{ami:ami.id,instanceType:'t3.micro',subnetId:publicSubnet.id,vpcSecurityGroupIds:[apiSg.id],keyName:key.keyName,iamInstanceProfile:profile.name,userData:renderedUserData,metadataOptions:{httpEndpoint:'enabled',httpTokens:'required',httpPutResponseHopLimit:2},rootBlockDevice:{volumeSize:16,volumeType:'gp3',encrypted:true},tags:{...tags,Name:`${prefix}-api`}}, {dependsOn:[publicRoutes]});
const ip=new aws.ec2.Eip('api-address',{domain:'vpc',instance:instance.id,tags});
const bucket=new aws.s3.BucketV2('frontend',{forceDestroy:false,tags});
new aws.s3.BucketPublicAccessBlock('frontend-private',{bucket:bucket.id,blockPublicAcls:true,blockPublicPolicy:true,ignorePublicAcls:true,restrictPublicBuckets:true});
new aws.s3.BucketVersioningV2('frontend-versioning',{bucket:bucket.id,versioningConfiguration:{status:'Enabled'}});
new aws.s3.BucketServerSideEncryptionConfigurationV2('frontend-encryption',{bucket:bucket.id,rules:[{applyServerSideEncryptionByDefault:{sseAlgorithm:'AES256'}}]});
new aws.s3.BucketWebsiteConfigurationV2('website-configuration',{bucket:bucket.id,indexDocument:{suffix:'index.html'},errorDocument:{key:'index.html'}});
const oac=new aws.cloudfront.OriginAccessControl('frontend-oac',{description:'Private S3 access for CloudStack',originAccessControlOriginType:'s3',signingBehavior:'always',signingProtocol:'sigv4'});
const distribution=new aws.cloudfront.Distribution('cdn',{enabled:true,isIpv6Enabled:true,defaultRootObject:'index.html',priceClass:'PriceClass_100',origins:[{originId:'frontend',domainName:bucket.bucketRegionalDomainName,originAccessControlId:oac.id},{originId:'api',domainName:ip.publicDns,customHeaders:[{name:'X-Origin-Token',value:originPassword.result}],customOriginConfig:{httpPort:8080,httpsPort:443,originProtocolPolicy:'http-only',originSslProtocols:['TLSv1.2']}}],defaultCacheBehavior:{targetOriginId:'frontend',viewerProtocolPolicy:'redirect-to-https',allowedMethods:['GET','HEAD','OPTIONS'],cachedMethods:['GET','HEAD'],compress:true,cachePolicyId:'658327ea-f89d-4fab-a63d-7e88639e58f6',responseHeadersPolicyId:'67f7725c-6f97-4210-82d7-5512b31e9d03'},orderedCacheBehaviors:[{pathPattern:'/api/*',targetOriginId:'api',viewerProtocolPolicy:'https-only',allowedMethods:['GET','HEAD','OPTIONS','PUT','PATCH','POST','DELETE'],cachedMethods:['GET','HEAD'],compress:true,cachePolicyId:'4135ea2d-6df8-44a3-9df3-4b5a84be39ad',originRequestPolicyId:'b689b0a8-53d0-40ab-baf2-68738e2966ac'}],restrictions:{geoRestriction:{restrictionType:'none'}},viewerCertificate:{cloudfrontDefaultCertificate:true},tags});
new aws.s3.BucketPolicy('frontend-policy',{bucket:bucket.id,policy:pulumi.all([bucket.arn,distribution.arn]).apply(([b,d])=>JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Allow',Principal:{Service:'cloudfront.amazonaws.com'},Action:'s3:GetObject',Resource:`${b}/*`,Condition:{StringEquals:{'AWS:SourceArn':d}}},{Effect:'Deny',Principal:'*',Action:'s3:*',Resource:[b,`${b}/*`],Condition:{Bool:{'aws:SecureTransport':'false'}}}]}))});
new aws.s3.BucketCorsConfigurationV2('frontend-cors',{bucket:bucket.id,corsRules:[{allowedMethods:['GET','HEAD'],allowedOrigins:[pulumi.interpolate`https://${distribution.domainName}`],allowedHeaders:['*'],maxAgeSeconds:3600}]});
const topic=new aws.sns.Topic('alerts',{name:`${prefix}-alerts`,tags});
new aws.sns.TopicPolicy('alert-policy',{arn:topic.arn,policy:pulumi.all([topic.arn,account.accountId]).apply(([arn,id])=>JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Allow',Principal:{Service:'cloudwatch.amazonaws.com'},Action:'sns:Publish',Resource:arn,Condition:{StringEquals:{'aws:SourceAccount':id},ArnLike:{'aws:SourceArn':`arn:aws:cloudwatch:${region}:${id}:alarm:*`}}}]}))});
if(config.get('alertEmail')) new aws.sns.TopicSubscription('alert-email',{topic:topic.arn,protocol:'email',endpoint:config.require('alertEmail')});
function alarm(name:string,args:aws.cloudwatch.MetricAlarmArgs){return new aws.cloudwatch.MetricAlarm(name,{comparisonOperator:'GreaterThanThreshold',evaluationPeriods:2,alarmActions:[topic.arn],okActions:[topic.arn],treatMissingData:'notBreaching',tags,...args});}
alarm('api-latency',{namespace:'CloudStack/API',metricName:'Latency',statistic:'Average',period:60,threshold:1000,dimensions:{Service:'backend'},alarmDescription:'API mean latency exceeds one second'});
alarm('api-error-rate',{threshold:5,metricQueries:[{id:'requests',returnData:false,metric:{namespace:'CloudStack/API',metricName:'Requests',stat:'Sum',period:60,dimensions:{Service:'backend'}}},{id:'errors',returnData:false,metric:{namespace:'CloudStack/API',metricName:'Errors',stat:'Sum',period:60,dimensions:{Service:'backend'}}},{id:'rate',expression:'IF(requests>0,100*errors/requests,0)',label:'Error percentage',returnData:true}],alarmDescription:'API 5xx responses exceed 5 percent'});
alarm('cpu',{namespace:'AWS/EC2',metricName:'CPUUtilization',statistic:'Average',period:60,threshold:80,dimensions:{InstanceId:instance.id}});
alarm('system-health',{namespace:'AWS/EC2',metricName:'StatusCheckFailed',statistic:'Maximum',period:60,threshold:0,dimensions:{InstanceId:instance.id}});
alarm('memory',{namespace:'CWAgent',metricName:'mem_used_percent',statistic:'Average',period:60,threshold:85,dimensions:{InstanceId:instance.id}});
alarm('disk',{namespace:'CWAgent',metricName:'disk_used_percent',statistic:'Average',period:60,threshold:80,dimensions:{InstanceId:instance.id,path:'/',fstype:'xfs'}});
alarm('database-connections',{namespace:'AWS/RDS',metricName:'DatabaseConnections',statistic:'Average',period:60,threshold:70,dimensions:{DBInstanceIdentifier:db.identifier}});
alarm('database-cpu',{namespace:'AWS/RDS',metricName:'CPUUtilization',statistic:'Average',period:60,threshold:80,dimensions:{DBInstanceIdentifier:db.identifier}});
alarm('deployment-failure',{namespace:'CloudStack/Deployments',metricName:'Failures',statistic:'Sum',period:60,threshold:0,evaluationPeriods:1});
const existingOidc=config.get('oidcProviderArn');
const oidc=existingOidc?pulumi.output(existingOidc):new aws.iam.OpenIdConnectProvider('github-oidc',{url:'https://token.actions.githubusercontent.com',clientIdLists:['sts.amazonaws.com'],tags}).arn;
const deployRole=new aws.iam.Role('github-deploy',{assumeRolePolicy:oidc.apply(arn=>JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Allow',Principal:{Federated:arn},Action:'sts:AssumeRoleWithWebIdentity',Condition:{StringEquals:{'token.actions.githubusercontent.com:aud':'sts.amazonaws.com','token.actions.githubusercontent.com:sub':githubSubject}}}]})),tags});
new aws.iam.RolePolicy('github-deploy-policy',{role:deployRole.id,policy:pulumi.all([bucket.arn,ecr.arn,distribution.arn,apiSg.arn,adminParameter.arn,appParameter.arn,topic.arn]).apply(([b,e,d,sg,admin,app,alerts])=>JSON.stringify({Version:'2012-10-17',Statement:[
 {Effect:'Allow',Action:['s3:ListBucket'],Resource:b},
 {Effect:'Allow',Action:['s3:GetObject','s3:PutObject','s3:DeleteObject'],Resource:`${b}/*`},
 {Effect:'Allow',Action:['ecr:GetAuthorizationToken'],Resource:'*'},
 {Effect:'Allow',Action:['ecr:BatchCheckLayerAvailability','ecr:InitiateLayerUpload','ecr:UploadLayerPart','ecr:CompleteLayerUpload','ecr:PutImage','ecr:BatchGetImage','ecr:GetDownloadUrlForLayer','ecr:DescribeImages'],Resource:e},
 {Effect:'Allow',Action:['cloudfront:CreateInvalidation','cloudfront:GetInvalidation'],Resource:d},
 {Effect:'Allow',Action:['ec2:AuthorizeSecurityGroupIngress','ec2:RevokeSecurityGroupIngress'],Resource:sg},
 {Effect:'Allow',Action:['ssm:GetParameter'],Resource:[admin,app]},
 {Effect:'Allow',Action:['sns:Publish'],Resource:alerts},
 {Effect:'Allow',Action:['cloudwatch:PutMetricData'],Resource:'*',Condition:{StringEquals:{'cloudwatch:namespace':'CloudStack/Deployments'}}}
]}))});
new aws.cloudwatch.Dashboard('operations',{dashboardName:prefix,dashboardBody:pulumi.all([instance.id,db.identifier,backendLogs.name]).apply(([instanceId,dbId,logGroup])=>JSON.stringify({widgets:[{type:'metric',x:0,y:0,width:12,height:6,properties:{region,title:'API throughput and errors',metrics:[['CloudStack/API','Requests','Service','backend',{stat:'Sum'}],['CloudStack/API','Errors','Service','backend',{stat:'Sum'}]],period:60}},{type:'metric',x:12,y:0,width:12,height:6,properties:{region,title:'API response time',metrics:[['CloudStack/API','Latency','Service','backend']],period:60}},{type:'metric',x:0,y:6,width:12,height:6,properties:{region,title:'System CPU and memory',metrics:[['AWS/EC2','CPUUtilization','InstanceId',instanceId],['CWAgent','mem_used_percent','InstanceId',instanceId]],period:60}},{type:'metric',x:12,y:6,width:12,height:6,properties:{region,title:'Database connections and CPU',metrics:[['AWS/RDS','DatabaseConnections','DBInstanceIdentifier',dbId],['AWS/RDS','CPUUtilization','DBInstanceIdentifier',dbId]],period:60}},{type:'log',x:0,y:12,width:24,height:6,properties:{region,title:'Application and browser logs',query:`SOURCE '${logGroup}' | fields @timestamp, method, path, status, Latency, event, message | sort @timestamp desc | limit 30`}}]}))});
export const websiteUrl=pulumi.interpolate`https://${distribution.domainName}`;
export const frontendBucket=bucket.id;
export const distributionId=distribution.id;
export const backendIp=ip.publicIp;
export const backendInstanceId=instance.id;
export const backendSecurityGroup=apiSg.id;
export const databaseId=db.identifier;
export const databaseEndpoint=db.address;
export const databaseSecurityGroup=dbSg.id;
export const backendRepository=ecr.repositoryUrl;
export const deployRoleArn=deployRole.arn;
export const runtimeRoleName=runtime.name;
export const appParameterName=appParameter.name;
export const adminParameterName=adminParameter.name;
export const alertTopicArn=topic.arn;
export const dashboardUrl=pulumi.interpolate`https://${region}.console.aws.amazon.com/cloudwatch/home?region=${region}#dashboards:name=${prefix}`;
