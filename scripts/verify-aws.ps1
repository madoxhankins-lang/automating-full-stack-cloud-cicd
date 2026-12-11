param(
  [Parameter(Mandatory=$true)][string]$StackOutputs,
  [string]$Profile='cloud-project',
  [string]$Region='us-east-2',
  [string]$Output='evidence/aws-verification.json'
)
$ErrorActionPreference='Stop'
$stack=Get-Content -LiteralPath $StackOutputs -Raw | ConvertFrom-Json
function Read-Aws([string[]]$Arguments) {
  $response=& aws @Arguments --profile $Profile --region $Region --output json
  if($LASTEXITCODE -ne 0){throw "AWS check failed: $($Arguments[0..1] -join ' ')"}
  return $response | ConvertFrom-Json
}
function Require([bool]$Condition,[string]$Message){if(-not $Condition){throw $Message}}
$db=(Read-Aws @('rds','describe-db-instances','--db-instance-identifier',$stack.databaseId)).DBInstances[0]
$groups=(Read-Aws @('ec2','describe-security-groups','--group-ids',$stack.backendSecurityGroup,$stack.databaseSecurityGroup)).SecurityGroups
$backendGroup=$groups | Where-Object GroupId -eq $stack.backendSecurityGroup
$databaseGroup=$groups | Where-Object GroupId -eq $stack.databaseSecurityGroup
$instance=(Read-Aws @('ec2','describe-instances','--instance-ids',$stack.backendInstanceId)).Reservations[0].Instances[0]
$routes=(Read-Aws @('ec2','describe-route-tables','--filters',"Name=vpc-id,Values=$($instance.VpcId)")).RouteTables
$block=(Read-Aws @('s3api','get-public-access-block','--bucket',$stack.frontendBucket)).PublicAccessBlockConfiguration
$parameters=(Read-Aws @('ssm','describe-parameters','--parameter-filters',"Key=Name,Option=BeginsWith,Values=/cloud-stack-dev/")).Parameters
$alarms=(Read-Aws @('cloudwatch','describe-alarms')).MetricAlarms | Where-Object {$_.AlarmActions -contains $stack.alertTopicArn}
$runtimeArn="arn:aws:iam::214389102286:role/$($stack.runtimeRoleName)"
$denied=(Read-Aws @('iam','simulate-principal-policy','--policy-source-arn',$runtimeArn,'--action-names','ssm:GetParameter','--resource-arns',"arn:aws:ssm:${Region}:214389102286:parameter$($stack.adminParameterName)")).EvaluationResults[0]
Require (-not $db.PubliclyAccessible) 'RDS must not be public'
Require ($db.StorageEncrypted) 'RDS must be encrypted'
Require ($databaseGroup.IpPermissions.Count -eq 1) 'Database ingress must contain one rule'
Require ($databaseGroup.IpPermissions[0].FromPort -eq 5432) 'Database must accept only PostgreSQL'
Require ($databaseGroup.IpPermissions[0].UserIdGroupPairs[0].GroupId -eq $stack.backendSecurityGroup) 'RDS must trust only the backend group'
Require ($instance.MetadataOptions.HttpTokens -eq 'required') 'IMDSv2 must be required'
Require ($null -ne $instance.IamInstanceProfile) 'EC2 must have an instance profile'
Require ($block.BlockPublicAcls -and $block.BlockPublicPolicy -and $block.IgnorePublicAcls -and $block.RestrictPublicBuckets) 'S3 must block all public access'
Require ($denied.EvalDecision -eq 'implicitDeny' -or $denied.EvalDecision -eq 'explicitDeny') 'Runtime must not read migration-admin credentials'
Require ($alarms.Count -ge 9) 'Expected API, host, DB and deployment alarms'
$privateSubnetIds=@($db.DBSubnetGroup.Subnets.SubnetIdentifier)
$privateRouteTables=@($routes | Where-Object { @($_.Associations.SubnetId | Where-Object {$_ -in $privateSubnetIds}).Count -gt 0 })
Require ($privateRouteTables.Count -gt 0) 'Database subnet route table must be present'
foreach($table in $privateRouteTables){Require (@($table.Routes | Where-Object DestinationCidrBlock -eq '0.0.0.0/0').Count -eq 0) 'Database subnets must have no Internet default route'}
$result=[ordered]@{
  checkedAt=(Get-Date).ToUniversalTime().ToString('o')
  region=$Region
  checks='PASS: private encrypted RDS; backend-only PostgreSQL; IMDSv2; runtime instance profile; private S3; isolated DB routes; runtime denied admin parameter; nine alarm configurations'
  database=[ordered]@{id=$db.DBInstanceIdentifier;status=$db.DBInstanceStatus;public=$db.PubliclyAccessible;encrypted=$db.StorageEncrypted;engine=$db.Engine;version=$db.EngineVersion;subnets=$privateSubnetIds;performanceInsights=$db.PerformanceInsightsEnabled}
  securityGroups=$groups
  privateRouteTables=$privateRouteTables
  s3PublicAccessBlock=$block
  runtimeAdminParameterDecision=$denied.EvalDecision
  secureParameters=@($parameters | Select-Object Name,Type,KeyId)
  alarms=@($alarms | Select-Object AlarmName,StateValue,MetricName,Namespace,Threshold,AlarmActions)
}
$result | ConvertTo-Json -Depth 30 | Set-Content -LiteralPath $Output -Encoding utf8
Write-Output 'All AWS security and monitoring configuration checks passed.'
