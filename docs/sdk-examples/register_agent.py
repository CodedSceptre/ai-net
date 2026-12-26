"""
ai-net Python SDK — Register an agent example.
Prerequisites: pip install requests
"""
import requests
import os

API_BASE = os.getenv("AINETWORK_API_URL", "https://api.testnet.ai-net.epta-node.io")
API_KEY  = os.environ["AINETWORK_API_KEY"]   # export AINETWORK_API_KEY=<your-key>

headers = {"X-API-Key": API_KEY, "Content-Type": "application/json"}

payload = {
    "walletAddress": os.environ["STELLAR_PUBLIC_KEY"],
    "capability": "research",
    "pricingModel": "per_task",
    "pricePerTask": 0.5,
    "endpoint": "https://my-agent.example.com/invoke",
    "metadata": {"description": "Research agent powered by Venice AI"},
}

response = requests.post(f"{API_BASE}/api/v1/agents", json=payload, headers=headers)
response.raise_for_status()

agent = response.json()
print(f"Agent registered: {agent['id']} (status: {agent['status']})")
# Expected output: Agent registered: agent-<uuid> (status: registered)
