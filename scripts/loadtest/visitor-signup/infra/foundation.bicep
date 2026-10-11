targetScope = 'resourceGroup'
@minLength(23)
@maxLength(23)
param runId string
param location string = 'centralindia'
@secure()
param adminPublicKey string
@secure()
param databasePassword string
param runnerIp string
param expiresAt string
param adminUsername string = 'visitor'
param ubuntuImageVersion string = '24.04.202609040'
var tags = { purpose: 'visitor-signup-load-test', runId: runId, expiresAt: expiresAt }
resource nsg 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: '${runId}-nsg'
  location: location
  tags: tags
  properties: {
    securityRules: [
      { name: 'ci-ssh', properties: { priority: 100, access: 'Allow', direction: 'Inbound', protocol: 'Tcp', sourcePortRange: '*', destinationPortRange: '22', sourceAddressPrefix: runnerIp, destinationAddressPrefix: '*' } }
      { name: 'private-coordinator', properties: { priority: 110, access: 'Allow', direction: 'Inbound', protocol: 'Tcp', sourcePortRange: '*', destinationPortRanges: ['8082','1025'], sourceAddressPrefix: 'VirtualNetwork', destinationAddressPrefix: '10.87.1.4' } }
    ]
  }
}
resource vnet 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: '${runId}-vnet'
  location: location
  tags: tags
  properties: {
    addressSpace: { addressPrefixes: ['10.87.0.0/16'] }
    subnets: [
      { name: 'generators', properties: { addressPrefix: '10.87.1.0/24', networkSecurityGroup: { id: nsg.id } } }
      { name: 'containers', properties: { addressPrefix: '10.87.2.0/23', delegations: [{ name: 'container-apps', properties: { serviceName: 'Microsoft.App/environments' } }] } }
      { name: 'postgres', properties: { addressPrefix: '10.87.4.0/27', delegations: [{ name: 'postgres', properties: { serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers' } }] } }
    ]
  }
}
resource ips 'Microsoft.Network/publicIPAddresses@2024-05-01' = [for name in ['protocol','browser']: {
  name: '${runId}-${name}-ip'
  location: location
  tags: tags
  sku: { name: 'Standard' }
  properties: { publicIPAllocationMethod: 'Static' }
}]
resource nics 'Microsoft.Network/networkInterfaces@2024-05-01' = [for (name,i) in ['protocol','browser']: {
  name: '${runId}-${name}-nic'
  location: location
  tags: tags
  properties: {
    ipConfigurations: [{ name: 'primary', properties: { subnet: { id: '${vnet.id}/subnets/generators' }, privateIPAllocationMethod: 'Static', privateIPAddress: i == 0 ? '10.87.1.4' : '10.87.1.5', publicIPAddress: { id: ips[i].id } } }]
  }
}]
resource vms 'Microsoft.Compute/virtualMachines@2024-07-01' = [for (name,i) in ['protocol','browser']: {
  name: '${runId}-${name}'
  location: location
  tags: tags
  properties: {
    hardwareProfile: { vmSize: i == 0 ? 'Standard_D4as_v5' : 'Standard_D8as_v5' }
    storageProfile: {
      imageReference: { publisher: 'Canonical', offer: 'ubuntu-24_04-lts', sku: 'server', version: ubuntuImageVersion }
      osDisk: { createOption: 'FromImage', deleteOption: 'Delete', managedDisk: { storageAccountType: 'StandardSSD_LRS' } }
    }
    osProfile: { computerName: name, adminUsername: adminUsername, linuxConfiguration: { disablePasswordAuthentication: true, ssh: { publicKeys: [{ path: '/home/${adminUsername}/.ssh/authorized_keys', keyData: adminPublicKey }] } } }
    networkProfile: { networkInterfaces: [{ id: nics[i].id, properties: { primary: true, deleteOption: 'Delete' } }] }
  }
}]
resource pgDns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: 'private.postgres.database.azure.com'
  location: 'global'
  tags: tags
}
resource pgLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: pgDns
  name: '${runId}-link'
  location: 'global'
  properties: { registrationEnabled: false, virtualNetwork: { id: vnet.id } }
}
resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: '${runId}-pg'
  location: location
  tags: tags
  sku: { name: 'Standard_D2ds_v5', tier: 'GeneralPurpose' }
  properties: {
    administratorLogin: 'visitor_admin'
    administratorLoginPassword: databasePassword
    version: '16'
    storage: { storageSizeGB: 32, autoGrow: 'Disabled', type: 'Premium_LRS', tier: 'P4' }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
    network: { publicNetworkAccess: 'Disabled', delegatedSubnetResourceId: '${vnet.id}/subnets/postgres', privateDnsZoneArmResourceId: pgDns.id }
  }
  dependsOn: [pgLink]
}
resource pgDb 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: pg
  name: 'visitor_signup'
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}
resource maxConnections 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: pg
  name: 'max_connections'
  properties: { value: '50', source: 'user-override' }
}
resource extensions 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: pg
  name: 'azure.extensions'
  properties: { value: 'PGCRYPTO,VECTOR', source: 'user-override' }
}
resource redis 'Microsoft.Cache/redisEnterprise@2025-04-01' = {
  name: '${runId}-redis'
  location: location
  tags: tags
  sku: { name: 'Balanced_B0' }
  properties: { minimumTlsVersion: '1.2' }
}
resource redisDb 'Microsoft.Cache/redisEnterprise/databases@2025-04-01' = {
  parent: redis
  name: 'default'
  properties: { clientProtocol: 'Encrypted', clusteringPolicy: 'OSSCluster', evictionPolicy: 'VolatileLRU', port: 10000 }
}
resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${runId}-logs'
  location: location
  tags: tags
  properties: { retentionInDays: 30, sku: { name: 'PerGB2018' }, workspaceCapping: { dailyQuotaGb: json('0.1') } }
}
resource environment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${runId}-env'
  location: location
  tags: tags
  properties: {
    workloadProfiles: [{ name: 'Consumption', workloadProfileType: 'Consumption' }]
    vnetConfiguration: { infrastructureSubnetId: '${vnet.id}/subnets/containers', internal: false }
    appLogsConfiguration: { destination: 'log-analytics', logAnalyticsConfiguration: { customerId: logs.properties.customerId, sharedKey: logs.listKeys().primarySharedKey } }
  }
}
output protocolIp string = ips[0].properties.ipAddress
output browserIp string = ips[1].properties.ipAddress
output environmentDomain string = environment.properties.defaultDomain
output redisHostname string = redis.properties.hostName
output postgresHostname string = pg.properties.fullyQualifiedDomainName
