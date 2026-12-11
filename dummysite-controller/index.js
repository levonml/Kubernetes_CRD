import * as k8s from '@kubernetes/client-node'

const GROUP = 'stable.dwk'
const VERSION = 'v1'
const PLURAL = 'dummysites'

// Inside the cluster this picks up the service account token;
// locally it falls back to ~/.kube/config.
const kc = new k8s.KubeConfig()
kc.loadFromDefault()

const customApi = kc.makeApiClient(k8s.CustomObjectsApi)
const appsApi = kc.makeApiClient(k8s.AppsV1Api)
const coreApi = kc.makeApiClient(k8s.CoreV1Api)

const SITE_PORT = 3000

// Makes the DummySite the owner, so deleting it deletes these objects too.
const ownerReference = (obj) => ({
  apiVersion: `${GROUP}/${VERSION}`,
  kind: 'DummySite',
  name: obj.metadata.name,
  uid: obj.metadata.uid,
  controller: true,
})

const labelsFor = (obj) => ({ app: `dummysite-${obj.metadata.name}` })

const buildDeployment = (obj) => ({
  metadata: {
    name: `${obj.metadata.name}-dep`,
    namespace: obj.metadata.namespace,
    labels: labelsFor(obj),
    ownerReferences: [ownerReference(obj)],
  },
  spec: {
    replicas: 1,
    selector: { matchLabels: labelsFor(obj) },
    template: {
      metadata: { labels: labelsFor(obj) },
      spec: {
        containers: [
          {
            name: 'dummysite',
            image: obj.spec.image,
            env: [{ name: 'WEBSITE_URL', value: obj.spec.website_url }],
            ports: [{ containerPort: SITE_PORT }],
          },
        ],
      },
    },
  },
})

const buildService = (obj) => ({
  metadata: {
    name: `${obj.metadata.name}-svc`,
    namespace: obj.metadata.namespace,
    labels: labelsFor(obj),
    ownerReferences: [ownerReference(obj)],
  },
  spec: {
    type: 'ClusterIP',
    selector: labelsFor(obj),
    ports: [{ port: 80, targetPort: SITE_PORT }],
  },
})

// Create an object; "already exists" (409) is fine, e.g. after a controller restart.
const createIfMissing = async (kind, name, createFn) => {
  try {
    await createFn()
    console.log(`${kind} ${name} created`)
  } catch (err) {
    if (err.code === 409) {
      console.log(`${kind} ${name} already exists`)
    } else {
      console.error(`Failed to create ${kind} ${name}: ${err.message}`)
    }
  }
}

const createSite = async (obj) => {
  const { name, namespace } = obj.metadata
  const { website_url, image } = obj.spec ?? {}

  if (!website_url || !image) {
    console.warn(`DummySite ${namespace}/${name} needs spec.website_url and spec.image, skipping`)
    return
  }

  const deployment = buildDeployment(obj)
  await createIfMissing('Deployment', deployment.metadata.name, () =>
    appsApi.createNamespacedDeployment({ namespace, body: deployment })
  )

  const service = buildService(obj)
  await createIfMissing('Service', service.metadata.name, () =>
    coreApi.createNamespacedService({ namespace, body: service })
  )

  console.log(
    `Copy of ${website_url} available via: kubectl port-forward svc/${service.metadata.name} 8080:80 -n ${namespace}`
  )
}

// List + watch DummySites across all namespaces.
const listFn = () =>
  customApi.listClusterCustomObject({ group: GROUP, version: VERSION, plural: PLURAL })

const informer = k8s.makeInformer(kc, `/apis/${GROUP}/${VERSION}/${PLURAL}`, listFn)

informer.on('add', (obj) => {
  const { name, namespace } = obj.metadata
  console.log(
    `New DummySite created: ${namespace}/${name} (website_url: ${obj.spec?.website_url ?? 'n/a'})`
  )
  createSite(obj).catch((err) => console.error(`Failed to set up ${namespace}/${name}:`, err))
})

informer.on('update', (obj) => {
  console.log(`DummySite updated: ${obj.metadata.namespace}/${obj.metadata.name}`)
})

// Deployment and Service are removed by Kubernetes through their ownerReferences.
informer.on('delete', (obj) => {
  console.log(`DummySite deleted: ${obj.metadata.namespace}/${obj.metadata.name}`)
})

// The informer stops on error (e.g. connection dropped); restart it after a delay.
informer.on('error', (err) => {
  console.error('Watch error:', err?.message ?? err)
  setTimeout(() => {
    informer.start().catch((e) => console.error('Failed to restart informer:', e?.message ?? e))
  }, 5000)
})

console.log(`Starting DummySite controller, watching ${PLURAL}.${GROUP}/${VERSION}`)
informer
  .start()
  .then(() => console.log('Informer started'))
  .catch((err) => {
    console.error('Failed to start informer:', err?.message ?? err)
    process.exit(1)
  })
