# Docker Desktop Kubernetes

From the project root, with Docker Desktop Kubernetes enabled and its CLI
directory on PATH, run in PowerShell:

```powershell
docker build -t universal-cli:local-1 -f .\k8s\Dockerfile .
kubectl --context docker-desktop apply -f .\k8s\desktop.yaml
kubectl --context docker-desktop -n universal-cli rollout status deployment/universal-cli
kubectl --context docker-desktop -n universal-cli port-forward --address 127.0.0.1 svc/universal-cli 13000:3000 13003:3003
```

Keep the last command running for [web](http://127.0.0.1:13000/) and
[auth UI](http://127.0.0.1:13003/). Restart it after a pod replacement.
For a rebuild, use a fresh tag in both image fields and the build command
so the node does not reuse its cached image.

This runs the two default Compose services in one pod. The web probe checks
`/api/health`. Auth `/health` reports `disabled` with HTTP 200 because the
mock authentication API stays off by default. Optional dashboard and overlay
builds, mission backends, audio and privileged USB services are not included.
