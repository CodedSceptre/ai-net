"""
ai-net Python SDK — Submit a task and poll for completion.
Prerequisites: pip install requests
"""
import time
import requests
import os

API_BASE = os.getenv("AINETWORK_API_URL", "https://api.testnet.ai-net.epta-node.io")
API_KEY  = os.environ["AINETWORK_API_KEY"]

headers = {"X-API-Key": API_KEY, "Content-Type": "application/json"}

# Submit task
task_payload = {
    "taskType": "research",
    "prompt": "Summarise the latest developments in Stellar smart contracts.",
    "maxBudget": 2.0,
    "walletAddress": os.environ["STELLAR_PUBLIC_KEY"],
}

r = requests.post(f"{API_BASE}/api/v1/tasks", json=task_payload, headers=headers)
r.raise_for_status()
task_id = r.json()["taskId"]
print(f"Task submitted: {task_id}")

# Poll until complete
for _ in range(30):
    time.sleep(5)
    poll = requests.get(f"{API_BASE}/api/v1/tasks/{task_id}", headers=headers)
    poll.raise_for_status()
    data = poll.json()
    status = data["status"]
    print(f"  status: {status}")
    if status in ("completed", "failed"):
        break

if data["status"] == "completed":
    print("Result:", data.get("result", {}).get("output"))
    print(f"Payment settled: {data.get('paymentStatus')}")
# Expected output:
# Task submitted: task-<uuid>
#   status: pending
#   status: running
#   status: completed
# Result: <agent output text>
# Payment settled: settled
