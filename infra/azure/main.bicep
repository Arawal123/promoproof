param location string = resourceGroup().location
@minLength(3)
@maxLength(20)
param suffix string = uniqueString(resourceGroup().id)
@secure()
param dbPassword string

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: 'pp${suffix}'
  location: location
  sku: { name: 'Basic' }
  properties: { adminUserEnabled: false }
}
resource net 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'proof-net'
  location: location
  properties: {
    addressSpace: { addressPrefixes: ['10.40.0.0/16'] }
  }
}
resource nodes 'Microsoft.Network/virtualNetworks/subnets@2024-05-01' = {
  parent: net
  name: 'nodes'
  properties: { addressPrefix: '10.40.0.0/20' }
}
resource data 'Microsoft.Network/virtualNetworks/subnets@2024-05-01' = {
  parent: net
  name: 'data'
  dependsOn: [nodes]
  properties: {
    addressPrefix: '10.40.32.0/24'
    delegations: [
      {
        name: 'pg'
        properties: { serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers' }
      }
    ]
  }
}
resource zone 'Microsoft.Network/privateDnsZones@2024-06-01' = {
  name: 'proof.postgres.database.azure.com'
  location: 'global'
}
resource link 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2024-06-01' = {
  parent: zone
  name: 'proof'
  location: 'global'
  properties: {
    virtualNetwork: { id: net.id }
    registrationEnabled: false
  }
}
resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: 'proof-${suffix}'
  location: location
  dependsOn: [link]
  sku: { name: 'Standard_B2s', tier: 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: 'proofadmin'
    administratorLoginPassword: dbPassword
    storage: { storageSizeGB: 32 }
    backup: { backupRetentionDays: 7 }
    network: {
      delegatedSubnetResourceId: data.id
      privateDnsZoneArmResourceId: zone.id
      publicNetworkAccess: 'Disabled'
    }
  }
}
resource db 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  name: 'promoproof'
  parent: pg
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}
resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'proof-cluster'
  location: location
}
resource networkRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(net.id,identity.id,'network')
  scope: net
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions','4d97b98b-1d4f-4787-a291-c67834d212e7')
  }
}
resource aks 'Microsoft.ContainerService/managedClusters@2025-05-01' = {
  name: 'proof-aks'
  location: location
  dependsOn: [networkRole,data]
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identity.id}': {} }
  }
  properties: {
    dnsPrefix: 'pp-${suffix}'
    enableRBAC: true
    disableLocalAccounts: true
    aadProfile: { managed: true, enableAzureRBAC: true }
    networkProfile: { networkPlugin: 'azure', networkPluginMode: 'overlay' }
    agentPoolProfiles: [
      {
        name: 'system'
        mode: 'System'
        type: 'VirtualMachineScaleSets'
        count: 2
        vmSize: 'Standard_D4s_v5'
        osType: 'Linux'
        vnetSubnetID: nodes.id
      }
    ]
  }
}
resource pull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id,aks.id,'pull')
  scope: registry
  properties: {
    principalId: aks.properties.identityProfile.kubeletidentity.objectId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions','7f951dda-4ed3-4680-a7ca-43fe172d538d')
  }
}
output registryName string = registry.name
output host string = pg.properties.fullyQualifiedDomainName
output cluster string = aks.name

