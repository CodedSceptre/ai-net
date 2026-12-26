/**
 * ai-net Browser JS — Connect Freighter wallet, query agents, submit task.
 * Prerequisites: <script src="https://unpkg.com/@stellar/freighter-api@1/dist/index.min.js"></script>
 *                or: npm install @stellar/freighter-api
 */

const { isConnected, getPublicKey, signTransaction } = window.freighterApi
  ?? (await import("@stellar/freighter-api"));

const API_BASE = "https://api.testnet.ai-net.epta-node.io";

// 1. Connect Freighter wallet
async function connectWallet() {
  if (!(await isConnected())) {
    throw new Error("Freighter wallet extension not found. Install it from https://freighter.app");
  }
  const publicKey = await getPublicKey();
  console.log("Connected wallet:", publicKey);
  return publicKey;
}

// 2. Query the agent list
async function listAgents(apiKey) {
  const res = await fetch(`${API_BASE}/api/v1/agents?status=active&limit=10`, {
    headers: { "X-API-Key": apiKey, "Accept": "application/json" },
  });
  if (!res.ok) throw new Error(`Failed to list agents: ${res.status}`);
  const { agents } = await res.json();
  console.log(`Found ${agents.length} active agent(s):`);
  agents.forEach(a => console.log(`  - ${a.id} [${a.capability}] $${a.pricePerTask}/task`));
  return agents;
}

// 3. Submit a task
async function submitTask(walletAddress, apiKey) {
  const res = await fetch(`${API_BASE}/api/v1/tasks`, {
    method: "POST",
    headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      taskType: "research",
      prompt: "What are the top three use cases for AI agents on Stellar?",
      maxBudget: 1.0,
      walletAddress,
    }),
  });
  if (!res.ok) throw new Error(`Task submission failed: ${res.status}`);
  const { taskId, status } = await res.json();
  console.log(`Task submitted: ${taskId} (${status})`);
  return taskId;
}

// Main
(async () => {
  const API_KEY = prompt("Enter your ai-net API key:"); // replace with your key management approach
  const walletAddress = await connectWallet();
  await listAgents(API_KEY);
  const taskId = await submitTask(walletAddress, API_KEY);
  console.log(`Track task progress at: ${API_BASE}/api/v1/tasks/${taskId}`);
})();

/*
Expected console output:
  Connected wallet: G...
  Found 3 active agent(s):
    - agent-001 [research] $0.5/task
    - agent-002 [coding] $1.0/task
    - agent-003 [report] $0.75/task
  Task submitted: task-<uuid> (pending)
  Track task progress at: https://api.testnet.ai-net.epta-node.io/api/v1/tasks/task-<uuid>
*/
