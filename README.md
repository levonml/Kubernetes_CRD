# DummySite controller

A Kubernetes custom resource, `DummySite`, and a controller for it. Creating a DummySite makes a copy of its `website_url` and serves it inside the cluster.

- `dummysite-controller/`: watches DummySites and creates a Deployment and Service for each one
- `dummysite-image/`: fetches the page and serves the copy
- `Manifests/`: CRD, RBAC, controller Deployment and an example DummySite

## Usage

```sh
kubectl apply -f Manifests/
kubectl port-forward svc/fake-dummysite-svc 8080:80
# open http://localhost:8080
```
