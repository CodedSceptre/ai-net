/**
 * Unit tests for Stellar coordinator key rotation
 * (backend/src/config/secrets.ts + backend/src/payment/index.ts).
 *
 * AWS Secrets Manager and the Stellar SDK are mocked at the module level, so
 * the suite covers: startup hydration from `AWS_SECRETS_MANAGER_ARN`, JSON
 * payload parsing, the 24 h outgoing-key grace window, the env fallback and
 * the payment release fn's key-selection order.
 */

const mockSend = jest.fn();

jest.mock("@aws-sdk/client-secrets-manager", () => ({
  SecretsManagerClient: jest.fn().mockImplementation(() => ({ send: mockSend })),
  GetSecretValueCommand: jest.fn().mockImplementation((input: unknown) => ({ input })),
}));

import { Keypair } from "@stellar/stellar-sdk";
import { createPaymentReleaseFn } from "../src/payment";
import {
  activeCoordinatorSecret,
  coordinatorSecretCandidates,
  coordinatorSecretArn,
  hydrateCoordinatorSecrets,
  parseCoordinatorSecret,
  previousCoordinatorSecret,
  resetCoordinatorSecretsForTests,
  setCoordinatorSecretMaterialForTests,
} from "../src/config/secrets";

const KeypairMock = Keypair as unknown as { fromSecret: jest.Mock };

const NOW = Date.parse("2026-02-02T00:00:00.000Z");
const HOUR_MS = 3_600_000;

const mockGetTask = jest.fn();
jest.mock("../src/coordinator/taskStore", () => ({
  getTask: (...args: unknown[]) => mockGetTask(...args),
}));

const VALID_SECRET = "SCZANGBA5UOQVWDPI6QISXZAAFNKGJE4RFV7YMD6RVNOQKZSLK4P3SA";
const NEW_SECRET = "SCNEWCOORDINATORKEYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const OLD_SECRET = "SCOLDCOORDINATORKEYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const ARN = "arn:aws:secretsmanager:us-east-1:123456789012:secret:ai-net/coordinator";

function stellarReleaseCapture(): {
  release: (taskId: string, nodeId: string) => Promise<string>;
  stellarRelease: jest.Mock;
} {
  const stellarRelease = jest.fn().mockResolvedValue("tx-hash-rotated");
  const release = createPaymentReleaseFn(
    stellarRelease as unknown as Parameters<typeof createPaymentReleaseFn>[0],
  );
  return { release, stellarRelease };
}

beforeEach(() => {
  jest.clearAllMocks();
  KeypairMock.fromSecret.mockReset();
  KeypairMock.fromSecret.mockImplementation(
    (secret: string) => ({ secret, publicKey: () => "GCOORDINATOR" }),
  );
  resetCoordinatorSecretsForTests();
  delete process.env.STELLAR_COORDINATOR_SECRET;
  delete process.env.AWS_SECRETS_MANAGER_ARN;
  delete process.env.COORDINATOR_ROTATION_GRACE_HOURS;
  mockGetTask.mockReset();
  mockGetTask.mockReturnValue({
    id: "task_rot_1",
    walletPublicKey: "GWALLETTESTPAYMENTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    status: "running",
  });
});

describe("parseCoordinatorSecret", () => {
  it("parses the rotation workflow payload", () => {
    const material = parseCoordinatorSecret(
      JSON.stringify({
        secretKey: NEW_SECRET,
        publicKey: "GNEWCOORDINATOR",
        previousSecretKey: OLD_SECRET,
        previousPublicKey: "GOLDCOORDINATOR",
        rotatedAt: "2026-02-01T12:00:00.000Z",
        network: "testnet",
      }),
    );

    expect(material).toMatchObject({
      secretKey: NEW_SECRET,
      publicKey: "GNEWCOORDINATOR",
      previousSecretKey: OLD_SECRET,
      rotatedAt: "2026-02-01T12:00:00.000Z",
    });
  });

  it("treats a non-JSON secret as a bare secret key", () => {
    expect(parseCoordinatorSecret(NEW_SECRET)).toEqual({ secretKey: NEW_SECRET });
  });

  it("rejects empty payloads and JSON without a secret key", () => {
    expect(parseCoordinatorSecret("   ")).toBeNull();
    expect(parseCoordinatorSecret(JSON.stringify({ publicKey: "GNEW" }))).toBeNull();
    expect(parseCoordinatorSecret("not-json{")).toBeNull();
  });
});

describe("hydrateCoordinatorSecrets", () => {
  it("does not call AWS without AWS_SECRETS_MANAGER_ARN", async () => {
    await hydrateCoordinatorSecrets();
    expect(mockSend).not.toHaveBeenCalled();
    expect(activeCoordinatorSecret()).toBeNull();
  });

  it("loads rotated material from the configured ARN exactly once", async () => {
    process.env.AWS_SECRETS_MANAGER_ARN = ARN;
    mockSend.mockResolvedValueOnce({
      SecretString: JSON.stringify({
        secretKey: NEW_SECRET,
        publicKey: "GNEWCOORDINATOR",
        previousSecretKey: OLD_SECRET,
        rotatedAt: "2026-02-01T12:00:00.000Z",
      }),
    });

    await hydrateCoordinatorSecrets();
    await hydrateCoordinatorSecrets();

    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(activeCoordinatorSecret()).toBe(NEW_SECRET);
    expect(previousCoordinatorSecret(NOW)).toBe(OLD_SECRET);
    expect(coordinatorSecretCandidates(NOW)).toEqual([NEW_SECRET, OLD_SECRET]);
  });

  it("keeps the env fallback when AWS fails", async () => {
    process.env.AWS_SECRETS_MANAGER_ARN = ARN;
    process.env.STELLAR_COORDINATOR_SECRET = VALID_SECRET;
    mockSend.mockRejectedValueOnce(new Error("throttled"));

    await expect(hydrateCoordinatorSecrets()).resolves.toBeUndefined();
    expect(activeCoordinatorSecret()).toBe(VALID_SECRET);
  });

  it("exposes the configured ARN", () => {
    expect(coordinatorSecretArn()).toBeUndefined();
    process.env.AWS_SECRETS_MANAGER_ARN = ARN;
    expect(coordinatorSecretArn()).toBe(ARN);
  });
});

describe("rotation grace window", () => {
  it("keeps the outgoing key valid for 24 h after rotation", () => {
    setCoordinatorSecretMaterialForTests({
      secretKey: NEW_SECRET,
      previousSecretKey: OLD_SECRET,
      rotatedAt: new Date(NOW - 12 * HOUR_MS).toISOString(),
    });

    expect(previousCoordinatorSecret(NOW)).toBe(OLD_SECRET);
    expect(coordinatorSecretCandidates(NOW)).toEqual([NEW_SECRET, OLD_SECRET]);
  });

  it("drops the outgoing key after the grace window elapses", () => {
    setCoordinatorSecretMaterialForTests({
      secretKey: NEW_SECRET,
      previousSecretKey: OLD_SECRET,
      rotatedAt: new Date(NOW - 25 * HOUR_MS).toISOString(),
    });

    expect(previousCoordinatorSecret(NOW)).toBeNull();
    expect(coordinatorSecretCandidates(NOW)).toEqual([NEW_SECRET]);
  });

  it("honours COORDINATOR_ROTATION_GRACE_HOURS overrides", () => {
    process.env.COORDINATOR_ROTATION_GRACE_HOURS = "2";
    setCoordinatorSecretMaterialForTests({
      secretKey: NEW_SECRET,
      previousSecretKey: OLD_SECRET,
      rotatedAt: new Date(NOW - 3 * HOUR_MS).toISOString(),
    });

    expect(previousCoordinatorSecret(NOW)).toBeNull();
  });

  it("treats material without rotatedAt as still within grace", () => {
    setCoordinatorSecretMaterialForTests({
      secretKey: NEW_SECRET,
      previousSecretKey: OLD_SECRET,
    });

    expect(previousCoordinatorSecret(NOW)).toBe(OLD_SECRET);
  });
});

describe("createPaymentReleaseFn under rotation", () => {
  it("signs releases with the rotated coordinator key", async () => {
    setCoordinatorSecretMaterialForTests({ secretKey: NEW_SECRET });

    const { release, stellarRelease } = stellarReleaseCapture();
    const result = await release("task_rot_1", "node_1");

    expect(result).toBe("tx-hash-rotated");
    expect(KeypairMock.fromSecret).toHaveBeenCalledWith(NEW_SECRET);
    const [keypair, wallet, taskId] = stellarRelease.mock.calls[0];
    expect(keypair).toEqual({ secret: NEW_SECRET, publicKey: expect.any(Function) });
    expect(wallet).toBe("GWALLETTESTPAYMENTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
    expect(taskId).toBe("task_rot_1");
  });

  it("prefers the active material even when a previous key overlaps", async () => {
    setCoordinatorSecretMaterialForTests({
      secretKey: OLD_SECRET,
      previousSecretKey: OLD_SECRET,
      rotatedAt: new Date(NOW - 3 * HOUR_MS).toISOString(),
    });

    const { release, stellarRelease } = stellarReleaseCapture();
    await release("task_rot_1", "node_1");

    expect(KeypairMock.fromSecret).toHaveBeenCalledWith(OLD_SECRET);
    expect(stellarRelease).toHaveBeenCalledTimes(1);
  });

  it("signs with the environment secret when no rotation material exists", async () => {
    process.env.STELLAR_COORDINATOR_SECRET = VALID_SECRET;

    const { release, stellarRelease } = stellarReleaseCapture();
    await release("task_rot_1", "node_1");

    expect(KeypairMock.fromSecret).toHaveBeenCalledWith(VALID_SECRET);
    expect(stellarRelease).toHaveBeenCalledTimes(1);
  });

  it("returns a no-op release when no coordinator secret is configured", async () => {
    const { release, stellarRelease } = stellarReleaseCapture();
    await expect(release("task_rot_1", "node_1")).resolves.toBe("noop");
    expect(stellarRelease).not.toHaveBeenCalled();
  });

  it("propagates missing-task errors like the pre-rotation behaviour", async () => {
    setCoordinatorSecretMaterialForTests({ secretKey: NEW_SECRET });
    mockGetTask.mockReturnValue(undefined);

    const { release, stellarRelease } = stellarReleaseCapture();
    await expect(release("task_missing", "node_1")).rejects.toThrow(/task_missing/);
    expect(stellarRelease).not.toHaveBeenCalled();
  });
});
