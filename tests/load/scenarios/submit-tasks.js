import http from 'k6/http';
import { check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const responseTime = new Trend('submit_task_response_time');
const errorRate = new Rate('submit_task_error_rate');
const baseUrl = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  scenarios: {
    task_submissions: {
      executor: 'constant-vus',
      vus: 200,
      duration: '60s',
    },
  },
  thresholds: {
    submit_task_response_time: ['p(95)<300'],
    submit_task_error_rate: ['rate<0.001'],
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.001'],
  },
};

export default function () {
  const walletPublicKey = `load-test-task-${__VU}-${__ITER}`;
  const response = http.post(
    `${baseUrl}/api/tasks`,
    JSON.stringify({
      prompt: 'Load test task submission; do not call external services.',
      walletPublicKey,
      maxBudgetXLM: 1,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        walletpublickey: walletPublicKey,
        'Idempotency-Key': `load-task-${__VU}-${__ITER}-${Date.now()}`,
      },
    },
  );

  responseTime.add(response.timings.duration);

  const ok = check(response, {
    'task accepted (201)': (r) => r.status === 201,
    'response contains taskId': (r) => {
      try {
        return Boolean(JSON.parse(r.body).taskId);
      } catch {
        return false;
      }
    },
  });

  errorRate.add(!ok);
}
