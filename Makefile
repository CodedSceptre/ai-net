# ai-net Makefile
# Local development targets for kind/minikube clusters.
# Prerequisites: kubectl, helm, kind or minikube (see infra/k8s/dev/README.md)

BACKEND_CHART   := infra/k8s/helm/charts/backend
FRONTEND_CHART  := infra/k8s/helm/charts/frontend
DEV_MANIFESTS   := infra/k8s/dev
BACKEND_RELEASE := ai-net-backend-dev
FRONTEND_RELEASE:= ai-net-frontend-dev
BACKEND_NS      := backend
FRONTEND_NS     := frontend

.PHONY: dev-up dev-down dev-status help

## dev-up: Apply the dev overlay to the local cluster (kind/minikube)
dev-up:
	@echo "→ Creating namespaces..."
	kubectl create namespace $(BACKEND_NS)  --dry-run=client -o yaml | kubectl apply -f -
	kubectl create namespace $(FRONTEND_NS) --dry-run=client -o yaml | kubectl apply -f -
	@echo "→ Applying dev shared resources (Redis)..."
	kubectl apply -k $(DEV_MANIFESTS)/
	@echo "→ Deploying backend (dev overlay)..."
	helm upgrade --install $(BACKEND_RELEASE) ./$(BACKEND_CHART) \
	  -f $(BACKEND_CHART)/values.yaml \
	  -f $(BACKEND_CHART)/values-dev.yaml \
	  --namespace $(BACKEND_NS) \
	  --wait --timeout 120s
	@echo "→ Deploying frontend (dev overlay)..."
	helm upgrade --install $(FRONTEND_RELEASE) ./$(FRONTEND_CHART) \
	  -f $(FRONTEND_CHART)/values.yaml \
	  -f $(FRONTEND_CHART)/values-dev.yaml \
	  --namespace $(FRONTEND_NS) \
	  --wait --timeout 120s
	@echo ""
	@echo "✓ Dev cluster is up."
	@echo "  Backend:  http://localhost:30300"
	@echo "  Frontend: http://localhost:30173"

## dev-down: Tear down the dev overlay from the local cluster
dev-down:
	@echo "→ Uninstalling Helm releases..."
	helm uninstall $(BACKEND_RELEASE)  --namespace $(BACKEND_NS)  --ignore-not-found || true
	helm uninstall $(FRONTEND_RELEASE) --namespace $(FRONTEND_NS) --ignore-not-found || true
	@echo "→ Removing dev shared resources (Redis)..."
	kubectl delete -k $(DEV_MANIFESTS)/ --ignore-not-found || true
	@echo "→ Deleting namespaces..."
	kubectl delete namespace $(BACKEND_NS)  --ignore-not-found || true
	kubectl delete namespace $(FRONTEND_NS) --ignore-not-found || true
	@echo "✓ Dev cluster torn down."

## dev-status: Show status of dev overlay pods and services
dev-status:
	@echo "=== Backend ($(BACKEND_NS)) ==="
	kubectl get pods,svc -n $(BACKEND_NS) 2>/dev/null || echo "  (namespace not found)"
	@echo ""
	@echo "=== Frontend ($(FRONTEND_NS)) ==="
	kubectl get pods,svc -n $(FRONTEND_NS) 2>/dev/null || echo "  (namespace not found)"
	@echo ""
	@echo "=== Dev shared (dev) ==="
	kubectl get pods,svc -n dev 2>/dev/null || echo "  (namespace not found)"

## help: List available targets
help:
	@grep -E '^## ' Makefile | sed 's/## /  make /'
