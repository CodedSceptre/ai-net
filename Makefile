.PHONY: dev-up dev-down

DEV_OVERLAY := infra/k8s/overlays/dev
DEV_MOCK_RPC ?= true
DEV_API_BASE_URL ?= http://localhost:3000

dev-up:
	@set -eu; \
	context="$$(kubectl config current-context)"; \
	case "$(DEV_MOCK_RPC)" in true|false) ;; \
		*) echo "DEV_MOCK_RPC must be true or false"; exit 1 ;; \
	esac; \
	case "$$context" in \
		kind-*) cluster="$${context#kind-}"; provider=kind ;; \
		minikube|minikube-*) cluster="$${context#minikube-}"; [ -n "$$cluster" ] || cluster=minikube; provider=minikube ;; \
		*) echo "Refusing to deploy to non-local Kubernetes context: $$context (expected kind-* or minikube)"; exit 1 ;; \
	esac; \
	docker build -f backend/Dockerfile -t ai-net-backend:dev .; \
	docker build -f frontend/Dockerfile --build-arg VITE_API_BASE_URL="$(DEV_API_BASE_URL)" -t ai-net-frontend:dev ./frontend; \
	if [ "$$provider" = kind ]; then \
		kind load docker-image ai-net-backend:dev ai-net-frontend:dev --name "$$cluster"; \
	else \
		minikube -p "$$cluster" image load ai-net-backend:dev; \
		minikube -p "$$cluster" image load ai-net-frontend:dev; \
	fi; \
	kubectl --context "$$context" apply -k $(DEV_OVERLAY); \
	if [ "$(DEV_MOCK_RPC)" = true ]; then \
		kubectl --context "$$context" apply -f $(DEV_OVERLAY)/stellar-standalone.yaml; \
		kubectl --context "$$context" -n ai-net-dev set env deployment/ai-net-backend \
			STELLAR_NETWORK=local \
			STELLAR_HORIZON_URL=http://stellar-standalone:8000 \
			SOROBAN_RPC_URL=http://stellar-standalone:8000/soroban/rpc; \
	elif [ "$(DEV_MOCK_RPC)" = false ]; then \
		kubectl --context "$$context" -n ai-net-dev delete -f $(DEV_OVERLAY)/stellar-standalone.yaml --ignore-not-found; \
		kubectl --context "$$context" -n ai-net-dev set env deployment/ai-net-backend \
			STELLAR_NETWORK=testnet \
			STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org \
			SOROBAN_RPC_URL=https://soroban-testnet.stellar.org; \
	else \
		echo "DEV_MOCK_RPC must be true or false"; exit 1; \
	fi

dev-down:
	@set -eu; \
	context="$$(kubectl config current-context)"; \
	case "$$context" in kind-*|minikube|minikube-*) ;; \
		*) echo "Refusing to tear down resources on non-local Kubernetes context: $$context"; exit 1 ;; \
	esac; \
	kubectl --context "$$context" delete -k $(DEV_OVERLAY) --ignore-not-found
