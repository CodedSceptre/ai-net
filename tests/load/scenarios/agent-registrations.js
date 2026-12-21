import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const responseTime = new Trend('agent_registration_response_time');
const errorRate = new Rate('agent_registration_error_rate');
const baseUrl = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  scenarios: {
    agent_registrations: {
      executor: 'constant-vus',
      vus: 50,
      duration: '60s',
    },
  },
  thresholds: {
    agent_registration_response_time: ['p(95)<300'],
    agent_registration_error_rate: ['rate<0.001'],
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.001'],
  },
};

export default function () {
  const walletPublicKey = `load-test-reg-${__VU}-${__ITER}-${Date.now()}`;
  const payload = JSON.stringify({
    name: `LoadTestAgent-${__VU}-${__ITER}`,
    description: 'Ephemeral load-test agent — safe to discard',
    capabilities: ['text-generation', 'summarisation'],
    pricingXLM: 0.01,
    walletPublicKey,
  });

  const response = http.post(`${baseUrl}/api/agents`, payload, {
    headers: {
      'Content-Type': 'application/json',
      walletpublickey: walletPublicKey,
      'Idempotency-Key': `load-reg-${__VU}-${__ITER}`,
    },
  });

  responseTime.add(response.timings.duration);

  const ok = check(response, {
    'registration accepted (201 or 200)': (r) => r.status === 201 || r.status === 200,
    'response contains agent id': (r) => {
      try {
        const body = JSON.parse(r.body);
        return Boolean(body.id || body.agentId);
      } catch {
        return false;
      }
    },
  });

  errorRate.add(!ok);
  sleep(0.1);
}
