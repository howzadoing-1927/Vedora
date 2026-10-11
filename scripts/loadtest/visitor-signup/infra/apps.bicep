targetScope = 'resourceGroup'
param runId string
param location string = 'centralindia'
param backendImage string
param frontendImage string
param registryServer string
@secure()
param registryToken string
@secure()
param databaseUrl string
@secure()
param redisUrl string
@secure()
param loadSecret string
@secure()
param accessSecret string
@secure()
param refreshSecret string
param protocolIp string
param browserIp string
param expiresAt string
var tags = { purpose: 'visitor-signup-load-test', runId: runId, expiresAt: expiresAt }
resource environment 'Microsoft.App/managedEnvironments@2024-03-01' existing = { name: '${runId}-env' }
var webOrigin = 'https://${runId}-web.${environment.properties.defaultDomain}'
var restrictions = [
  { name: 'protocol', action: 'Allow', ipAddressRange: '${protocolIp}/32' }
  { name: 'browser', action: 'Allow', ipAddressRange: '${browserIp}/32' }
]
resource backend 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${runId}-api'
  location: location
  tags: tags
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: { external: true, targetPort: 4000, transport: 'auto', allowInsecure: false, ipSecurityRestrictions: restrictions }
      registries: [{ server: registryServer, username: '00000000-0000-0000-0000-000000000000', passwordSecretRef: 'registry-token' }]
      secrets: [
        { name: 'registry-token', value: registryToken }
        { name: 'database-url', value: databaseUrl }
        { name: 'redis-url', value: redisUrl }
        { name: 'load-secret', value: loadSecret }
        { name: 'access-secret', value: accessSecret }
        { name: 'refresh-secret', value: refreshSecret }
      ]
    }
    template: {
      containers: [{
        name: 'api'
        image: backendImage
        resources: { cpu: 1, memory: '2Gi' }
        env: [
          { name: 'NODE_ENV', value: 'production' }
          { name: 'PORT', value: '4000' }
          { name: 'UV_THREADPOOL_SIZE', value: '16' }
          { name: 'DATABASE_URL', secretRef: 'database-url' }
          { name: 'KB_DATABASE_URL', secretRef: 'database-url' }
          { name: 'PYQ_DATABASE_URL', secretRef: 'database-url' }
          { name: 'REDIS_URL', secretRef: 'redis-url' }
          { name: 'REDIS_CLUSTER', value: 'true' }
          { name: 'JWT_ACCESS_SECRET', secretRef: 'access-secret' }
          { name: 'JWT_REFRESH_SECRET', secretRef: 'refresh-secret' }
          { name: 'WEB_ORIGIN', value: webOrigin }
          { name: 'ADMIN_ORIGIN', value: webOrigin }
          { name: 'SMTP_HOST', value: '10.87.1.4' }
          { name: 'SMTP_PORT', value: '1025' }
          { name: 'MAIL_FROM', value: 'noreply@signup.vedora.test' }
          { name: 'LOADTEST_ISOLATED', value: 'true' }
          { name: 'LOADTEST_RESOURCE_GROUP', value: resourceGroup().name }
          { name: 'LOADTEST_RUN_ID', value: runId }
          { name: 'LOADTEST_SECRET', secretRef: 'load-secret' }
        ]
        probes: [
          { type: 'Liveness', httpGet: { path: '/api/v1/health/live', port: 4000 }, initialDelaySeconds: 60, periodSeconds: 10 }
          { type: 'Readiness', httpGet: { path: '/api/v1/health/ready', port: 4000 }, initialDelaySeconds: 30, periodSeconds: 10 }
          { type: 'Startup', httpGet: { path: '/api/v1/health/live', port: 4000 }, initialDelaySeconds: 15, periodSeconds: 10, failureThreshold: 60 }
        ]
      }]
      scale: { minReplicas: 1, maxReplicas: 5, rules: [{ name: 'http-scale', http: { metadata: { concurrentRequests: '20' } } }] }
    }
  }
}
resource frontend 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${runId}-web'
  location: location
  tags: tags
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: { external: true, targetPort: 8080, transport: 'auto', allowInsecure: false, ipSecurityRestrictions: restrictions }
      registries: [{ server: registryServer, username: '00000000-0000-0000-0000-000000000000', passwordSecretRef: 'registry-token' }]
      secrets: [{ name: 'registry-token', value: registryToken }]
    }
    template: { containers: [{ name: 'web', image: frontendImage, resources: { cpu: json('0.5'), memory: '1Gi' } }], scale: { minReplicas: 1, maxReplicas: 1 } }
  }
}
output apiUrl string = 'https://${backend.properties.configuration.ingress.fqdn}/api/v1'
output testWebUrl string = 'https://${frontend.properties.configuration.ingress.fqdn}'
