# Operating PromoProof

## Design decisions

**A single relational boundary.** Policy versions, immutable receipt inputs, price-book rows, outbox entries, jobs and reconciliation evidence share a PostgreSQL database. This lets an API transaction enqueue its own follow-up work atomically. [Flyway migrations](../operations/src/main/resources/db/migration) carry constraints, store and book keys and indexes for pending work, category and audit lookup. Normalized input lines and serialized evidence trade storage for replayability.

**Two JVMs.** The API owns validated writes. A Spring scheduler in the worker consumes jobs. Independent deployments let verification and reconciliation survive API restarts. Lease fencing handles repeat delivery. See [transaction details and recovery exercise](api.md).

**Two execution environments.** GitHub Pages serves the React app. It compiles and prices locally even after network loss in an open tab. Java owns persisted policy decisions. Shared fixtures catch semantic drift. Browser mode uses in-memory receipts and a synthetic catalog. It has no server audit history. Browser and API have distinct search generators.

## Azure deployment path

The source includes a compile-checked Bicep template and schema-checked Kubernetes objects. No AKS rollout is implied. Only proceed with an approved subscription, quota, cost ceiling and deletion date. The two D4s_v5 nodes, database, storage, registry and networking can incur charges. Use a dedicated group. The deploying identity needs permission to assign network and registry roles.

With Azure CLI, kubectl, kubelogin, jq and an authenticated operator in Bash, select the approved subscription, set GROUP to a dedicated promoproof- prefixed name and LOCATION to its approved region. Supply DB_PASSWORD from a secret manager. Keep shell tracing off.

```bash
az account show --query '{name:name,id:id}'
az group create -n "$GROUP" -l "$LOCATION"
az deployment group what-if -g "$GROUP" -f infra/azure/main.bicep --parameters dbPassword="$DB_PASSWORD"
az deployment group create -g "$GROUP" -n proof -f infra/azure/main.bicep --parameters dbPassword="$DB_PASSWORD"
outputs=$(az deployment group show -g "$GROUP" -n proof --query properties.outputs -o json)
host=$(jq -r .host.value <<<"$outputs")
jq -r .registryName.value <<<"$outputs"
az aks get-credentials -g "$GROUP" -n proof-aks
kubelogin convert-kubeconfig -l azurecli
```

Give the bootstrap operator Kubernetes RBAC rights through Azure before creating the proof namespace. The database uses a delegated subnet and linked private DNS. No public database firewall rule or public application load balancer is provided. The API is ClusterIP only. Smoke tests use the Kubernetes API tunnel. A shared external API would need an authenticated TLS ingress, request quotas, restricted origins and an appropriate operator identity model.

Supply a private, random ADMIN_TOKEN through the environment secret store. Create the following secrets from protected input, ideally through an operator that synchronizes Azure Key Vault to the cluster. Do not store the rendered values in Git or CI logs.

```bash
kubectl create namespace proof
kubectl -n proof create secret generic postgres \
  --from-literal=SPRING_DATASOURCE_URL="jdbc:postgresql://$host:5432/promoproof?sslmode=verify-full&sslrootcert=/etc/ssl/certs/ca-certificates.crt" \
  --from-literal=SPRING_DATASOURCE_PASSWORD="$DB_PASSWORD"
kubectl -n proof create secret generic operator --from-literal=ADMIN_TOKEN="$ADMIN_TOKEN"
```

The sample deployment uses the bootstrap DB user. Use separate migration and application roles and restrict database privileges before handling real transactions. Review the image trust store against the server certificate chain. Rotating a Kubernetes secret referenced by environment variables also requires a workload restart.

1. Create a federated credential for the deploy identity with subject `repo:Arawal123/promoproof:environment:azure-production`, issuer `https://token.actions.githubusercontent.com` and audience `api://AzureADTokenExchange`. Grant registry push, AKS cluster user and namespace workload writer rights, including port forwarding. The template grants the kubelet pull access.
2. In the protected GitHub environment set variables AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID, RESOURCE_GROUP and ACR (registry name only). Set ADMIN_TOKEN as a secret matching the API. The reviewer gate and typed DEPLOY input protect the manual workflow.
3. Dispatch [the workflow](../.github/workflows/azure.yml) on main after CI succeeds. It pushes two revision-tagged images, substitutes registry and tag, applies the manifests, waits for both rollouts and runs the synthetic [smoke test](../scripts/smoke.sh). This test writes a test policy and receipt. Keep test data separate from production.
4. Monitor HPA metrics and connection pool demand. CPU thresholds and replica limits are initial settings. Check metrics-server availability and database connection capacity before scaling.
5. Review all group resources. Run `bash scripts/teardown.sh "$GROUP"` only when the entire group can be deleted. The script requests Azure CLI confirmation.

## Troubleshooting

| Symptom | First checks |
|---|---|
| Database unavailable or readiness false | Inspect /actuator/health/readiness, PostgreSQL connectivity, DNS, certificates and Flyway history. Liveness is independent of database readiness. |
| Worker disappears | Follow the correlation and job IDs. Expect lease expiry, a new attempt and one final case. Four unsuccessful attempts end in DEAD. |
| Duplicate import or timeout | Look up audit and job records before resubmitting the same ID, key and exact body. A changed body conflicts. |
| Wrong policy | Check the receipt’s explicit version, compiled digest and historical price book. Publishing another rule does not rewrite existing evidence. |
| Queue backlog | Compare oldest undelivered outbox row, job attempts, queue depth, worker processing timer and available connections. Use the SQL in api.md. |
| Rollout stalled | Inspect image pull rights, pod events, database secrets, startup probes and available surge capacity. Roll back the deployment only if the migrated schema is compatible. |

```bash
kubectl -n proof get pods,hpa
kubectl -n proof describe deployment worker
kubectl -n proof logs -l app=worker --tail=100
kubectl -n proof logs -l app=api --tail=100
kubectl -n proof rollout history deployment/api
kubectl -n proof port-forward service/api 8080:80
```

Locally, `docker compose logs api worker` shows structured events. The [worker interruption test](../worker-service/src/test/java/io/promoproof/worker/WorkerRecoveryTest.java) is the repeatable incident exercise. It accelerates lease expiry in its isolated PostgreSQL container. No production fault-injection route exists.
