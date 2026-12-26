/**
 * ai-net Smart Contract Error Code SDK
 *
 * Maps the numeric `ContractError` codes from `smart-contracts/common/src/errors.rs`
 * to human-readable messages for use in frontend and backend error reporting.
 *
 * Code ranges:
 *   REGISTRY_1xx   100–199  agent_registry
 *   ESCROW_2xx     200–299  payment_escrow
 *   TASK_3xx       300–399  task_store
 *   GOVERNANCE_4xx 400–499  agent_governance
 *   DISPUTE_5xx    500–599  dispute_resolution
 *   REPUTATION_6xx 600–699  reputation
 *   ORACLE_7xx     700–799  oracle_manager
 *   COMMON_8xx     800–899  shared / multi-contract
 */

export interface ContractErrorInfo {
  /** Numeric code as defined in ContractError enum. */
  code: number;
  /** Short machine-readable name matching the Rust variant. */
  name: string;
  /** Human-readable explanation for display in UIs and logs. */
  message: string;
  /** Originating contract or range name. */
  contract: string;
}

/** Lookup table: numeric code → ContractErrorInfo */
export const CONTRACT_ERROR_CODES: Readonly<Record<number, ContractErrorInfo>> = {
  // ── REGISTRY_1xx — agent_registry ──────────────────────────────────────────
  100: { code: 100, name: 'RegistryAgentNotFound',          contract: 'agent_registry',     message: 'Agent is not registered.'                                     },
  101: { code: 101, name: 'RegistryAgentAlreadyRegistered', contract: 'agent_registry',     message: 'An agent with this ID is already registered.'                 },
  102: { code: 102, name: 'RegistryNotInitialized',         contract: 'agent_registry',     message: 'The registry has not been initialized.'                       },
  103: { code: 103, name: 'RegistryAlreadyInitialized',     contract: 'agent_registry',     message: 'The registry was already initialized.'                        },
  104: { code: 104, name: 'RegistryUnauthorized',           contract: 'agent_registry',     message: 'You are not authorized to perform this registry operation.'    },
  105: { code: 105, name: 'RegistryInvalidCapabilities',    contract: 'agent_registry',     message: 'The capability list is empty or contains unsupported entries.' },
  106: { code: 106, name: 'RegistryInvalidEndpoint',        contract: 'agent_registry',     message: 'The service endpoint URL is malformed.'                       },
  107: { code: 107, name: 'RegistryInvalidPrice',           contract: 'agent_registry',     message: 'The service price must be greater than zero.'                 },
  108: { code: 108, name: 'RegistryCapacityExceeded',       contract: 'agent_registry',     message: 'The maximum number of registered agents has been reached.'    },
  109: { code: 109, name: 'RegistryAgentSuspended',         contract: 'agent_registry',     message: 'This agent is suspended and cannot perform operations.'       },

  // ── ESCROW_2xx — payment_escrow ────────────────────────────────────────────
  200: { code: 200, name: 'EscrowNotFound',           contract: 'payment_escrow', message: 'The escrow entry does not exist.'                             },
  201: { code: 201, name: 'EscrowAlreadyExists',      contract: 'payment_escrow', message: 'An escrow for this task already exists.'                      },
  202: { code: 202, name: 'EscrowNotInitialized',     contract: 'payment_escrow', message: 'The escrow contract has not been initialized.'                },
  203: { code: 203, name: 'EscrowAlreadyInitialized', contract: 'payment_escrow', message: 'The escrow contract was already initialized.'                 },
  204: { code: 204, name: 'EscrowUnauthorized',       contract: 'payment_escrow', message: 'You are not authorized for this escrow operation.'            },
  205: { code: 205, name: 'EscrowAlreadySettled',     contract: 'payment_escrow', message: 'The escrow is already settled (released or refunded).'        },
  206: { code: 206, name: 'EscrowInvalidAmount',      contract: 'payment_escrow', message: 'The escrow amount must be greater than zero.'                 },
  207: { code: 207, name: 'EscrowInvalidState',       contract: 'payment_escrow', message: 'The escrow is in the wrong state for this operation.'         },
  208: { code: 208, name: 'EscrowUnsupportedToken',   contract: 'payment_escrow', message: 'The token asset for this escrow is not supported.'            },
  209: { code: 209, name: 'EscrowPaused',             contract: 'payment_escrow', message: 'The escrow contract is paused.'                               },

  // ── TASK_3xx — task_store ──────────────────────────────────────────────────
  300: { code: 300, name: 'TaskNotFound',                   contract: 'task_store', message: 'The task does not exist.'                                                          },
  301: { code: 301, name: 'TaskAlreadyExists',              contract: 'task_store', message: 'A task with this ID already exists.'                                               },
  302: { code: 302, name: 'TaskNoAssignedAgents',           contract: 'task_store', message: 'The task has no assigned agents.'                                                  },
  303: { code: 303, name: 'TaskDuplicateAgent',             contract: 'task_store', message: 'The agent list contains duplicates.'                                               },
  304: { code: 304, name: 'TaskInvalidDag',                 contract: 'task_store', message: 'The compressed DAG is empty or exceeds the size limit.'                           },
  305: { code: 305, name: 'TaskInvalidTtl',                 contract: 'task_store', message: 'The TTL value is outside the allowed range.'                                      },
  306: { code: 306, name: 'TaskNotAssignedAgent',           contract: 'task_store', message: 'You are not an assigned agent for this task.'                                     },
  307: { code: 307, name: 'TaskInvalidStatusTransition',    contract: 'task_store', message: 'The requested status transition is not permitted.'                                 },
  308: { code: 308, name: 'TaskExpired',                    contract: 'task_store', message: 'The task has expired.'                                                             },
  309: { code: 309, name: 'TaskNotInitialized',             contract: 'task_store', message: 'The task store has not been initialized.'                                         },
  310: { code: 310, name: 'TaskAlreadyInitialized',         contract: 'task_store', message: 'The task store was already initialized.'                                          },
  311: { code: 311, name: 'TaskUnauthorized',               contract: 'task_store', message: 'You are not authorized to perform this task operation.'                           },
  312: { code: 312, name: 'TaskCoordinatorNotSet',          contract: 'task_store', message: 'No coordinator has been configured.'                                              },
  313: { code: 313, name: 'TaskSelfAssignmentNotAllowed',   contract: 'task_store', message: 'The coordinator cannot assign the task to itself.'                                },
  314: { code: 314, name: 'TaskNotCompleted',               contract: 'task_store', message: 'The task must be in Completed status before funds can be released.'               },
  315: { code: 315, name: 'TaskEmptyCandidates',            contract: 'task_store', message: 'The candidates list for assignment cannot be empty.'                              },
  316: { code: 316, name: 'TaskAlreadyResolved',            contract: 'task_store', message: 'The task is already in a terminal state.'                                        },
  317: { code: 317, name: 'TaskInvalidSlaDeadline',         contract: 'task_store', message: 'The SLA deadline is invalid.'                                                    },
  318: { code: 318, name: 'TaskSlaAlreadySet',              contract: 'task_store', message: 'An SLA deadline has already been set for this task.'                             },
  319: { code: 319, name: 'TaskSlaNotViolated',             contract: 'task_store', message: 'The SLA has not been violated.'                                                   },
  320: { code: 320, name: 'TaskSlaSettlementMissing',       contract: 'task_store', message: 'The SLA settlement record is missing.'                                            },
  321: { code: 321, name: 'TaskSlaContractsNotConfigured',  contract: 'task_store', message: 'The SLA contracts (escrow + reputation) are not configured.'                     },
  322: { code: 322, name: 'TaskOutputAlreadyCommitted',     contract: 'task_store', message: 'An output hash has already been committed for this task.'                        },
  323: { code: 323, name: 'TaskOutputHashNotFound',         contract: 'task_store', message: 'No output hash has been committed for this task.'                                },
  324: { code: 324, name: 'TaskResultHashMismatch',         contract: 'task_store', message: 'The output hash does not match the committed value.'                             },

  // ── GOVERNANCE_4xx — agent_governance ─────────────────────────────────────
  400: { code: 400, name: 'GovernanceNotFound',                contract: 'agent_governance', message: 'The referenced proposal, vote, or agent does not exist.'          },
  401: { code: 401, name: 'GovernanceUnauthorized',            contract: 'agent_governance', message: 'You are not authorized for this governance operation.'            },
  402: { code: 402, name: 'GovernanceAlreadyInitialized',      contract: 'agent_governance', message: 'The governance contract was already initialized.'                 },
  403: { code: 403, name: 'GovernanceNotInitialized',          contract: 'agent_governance', message: 'The governance contract has not been initialized.'                },
  404: { code: 404, name: 'GovernanceAgentNotRegistered',      contract: 'agent_governance', message: 'You must be a registered agent to participate in governance.'    },
  405: { code: 405, name: 'GovernanceAgentAlreadyRegistered',  contract: 'agent_governance', message: 'This agent is already registered in governance.'                 },
  406: { code: 406, name: 'GovernanceInvalidReputation',       contract: 'agent_governance', message: 'Reputation score is outside the accepted range [0, 100].'       },
  407: { code: 407, name: 'GovernanceInvalidVotingPower',      contract: 'agent_governance', message: 'Voting power is outside the valid range.'                        },
  408: { code: 408, name: 'GovernanceEmptyMetadata',           contract: 'agent_governance', message: 'Proposal metadata cannot be empty.'                             },
  409: { code: 409, name: 'GovernanceInvalidPeriod',           contract: 'agent_governance', message: 'Voting period is outside the allowed range.'                    },
  410: { code: 410, name: 'GovernanceAlreadyVoted',            contract: 'agent_governance', message: 'You have already voted on this proposal.'                       },
  411: { code: 411, name: 'GovernanceVotingClosed',            contract: 'agent_governance', message: 'Voting is not currently active for this proposal.'              },
  412: { code: 412, name: 'GovernanceAlreadyExecuted',         contract: 'agent_governance', message: 'This proposal has already been executed.'                       },
  413: { code: 413, name: 'GovernanceQuorumNotReached',        contract: 'agent_governance', message: 'Quorum has not been reached.'                                   },
  414: { code: 414, name: 'GovernanceProposalNotPassed',       contract: 'agent_governance', message: 'The proposal has not passed.'                                   },
  415: { code: 415, name: 'GovernanceDeadlineNotElapsed',      contract: 'agent_governance', message: 'The voting deadline has not elapsed yet.'                       },

  // ── DISPUTE_5xx — dispute_resolution ──────────────────────────────────────
  500: { code: 500, name: 'DisputeNotInitialized',    contract: 'dispute_resolution', message: 'The dispute contract has not been initialized.'            },
  501: { code: 501, name: 'DisputeContractPaused',    contract: 'dispute_resolution', message: 'The dispute contract is paused.'                           },
  502: { code: 502, name: 'DisputeAlreadyExists',     contract: 'dispute_resolution', message: 'A dispute record already exists.'                          },
  503: { code: 503, name: 'DisputeNotFound',          contract: 'dispute_resolution', message: 'The dispute record was not found.'                         },
  504: { code: 504, name: 'DisputeUnauthorized',      contract: 'dispute_resolution', message: 'You are not authorized for this dispute operation.'        },
  505: { code: 505, name: 'DisputeNotArbiter',        contract: 'dispute_resolution', message: 'You are not a configured arbiter.'                         },
  506: { code: 506, name: 'DisputeAlreadyVoted',      contract: 'dispute_resolution', message: 'You have already voted on this dispute.'                   },
  507: { code: 507, name: 'DisputeVotingPeriodActive',contract: 'dispute_resolution', message: 'Voting period is still active or has already expired.'    },
  508: { code: 508, name: 'DisputeAlreadyResolved',   contract: 'dispute_resolution', message: 'The dispute is already resolved.'                          },
  509: { code: 509, name: 'DisputeRaisedTooLate',     contract: 'dispute_resolution', message: 'Dispute was raised outside the allowed 24-hour window.'   },
  510: { code: 510, name: 'DisputeNoArbiters',        contract: 'dispute_resolution', message: 'No arbiters are configured.'                               },
  511: { code: 511, name: 'DisputeInsufficientVotes', contract: 'dispute_resolution', message: 'Insufficient votes to resolve this dispute.'               },

  // ── REPUTATION_6xx — reputation ────────────────────────────────────────────
  600: { code: 600, name: 'ReputationNotFound',                 contract: 'reputation', message: 'The agent reputation record does not exist.'                     },
  601: { code: 601, name: 'ReputationAlreadyExists',            contract: 'reputation', message: 'A reputation record for this agent already exists.'              },
  602: { code: 602, name: 'ReputationNotInitialized',           contract: 'reputation', message: 'The reputation contract has not been initialized.'              },
  603: { code: 603, name: 'ReputationAlreadyInitialized',       contract: 'reputation', message: 'The reputation contract was already initialized.'              },
  604: { code: 604, name: 'ReputationUnauthorized',             contract: 'reputation', message: 'You are not authorized for this reputation operation.'         },
  605: { code: 605, name: 'ReputationInvalidScore',             contract: 'reputation', message: 'The reputation score is outside the valid range.'             },
  606: { code: 606, name: 'ReputationInvalidVestingSchedule',   contract: 'reputation', message: 'The vesting schedule is invalid.'                              },

  // ── ORACLE_7xx — oracle_manager ────────────────────────────────────────────
  700: { code: 700, name: 'OraclePriceUnavailable',   contract: 'oracle_manager', message: 'The oracle price feed is unavailable.'                           },
  701: { code: 701, name: 'OracleMissingPricePair',   contract: 'oracle_manager', message: 'No price pair was supplied when an oracle is configured.'         },
  702: { code: 702, name: 'OracleStaleFeed',          contract: 'oracle_manager', message: 'The oracle feed data is stale beyond the acceptable threshold.'   },
  703: { code: 703, name: 'OracleNotInitialized',     contract: 'oracle_manager', message: 'The oracle manager has not been initialized.'                     },
  704: { code: 704, name: 'OracleAlreadyInitialized', contract: 'oracle_manager', message: 'The oracle manager was already initialized.'                     },
  705: { code: 705, name: 'OracleUnauthorized',       contract: 'oracle_manager', message: 'You are not authorized for this oracle operation.'               },
  706: { code: 706, name: 'OracleUnsupportedPair',    contract: 'oracle_manager', message: 'The price pair is not supported by this oracle.'                 },

  // ── COMMON_8xx — shared / multi-contract ──────────────────────────────────
  800: { code: 800, name: 'CommonNotFound',       contract: 'common', message: 'The requested resource was not found.'          },
  801: { code: 801, name: 'CommonAlreadyExists',  contract: 'common', message: 'The resource already exists.'                   },
  802: { code: 802, name: 'CommonUnauthorized',   contract: 'common', message: 'You are not authorized for this operation.'     },
  803: { code: 803, name: 'CommonContractPaused', contract: 'common', message: 'The contract is paused.'                        },
  804: { code: 804, name: 'CommonOverflow',       contract: 'common', message: 'An arithmetic overflow occurred.'               },
  805: { code: 805, name: 'CommonInvalidValue',   contract: 'common', message: 'The supplied value is out of the allowed range.'},
  806: { code: 806, name: 'CommonUpgradeFailed',  contract: 'common', message: 'The contract upgrade operation failed.'         },
};

/**
 * Look up the human-readable error info for a numeric contract error code.
 *
 * @example
 * const info = getContractError(307);
 * // { code: 307, name: 'TaskInvalidStatusTransition', contract: 'task_store', message: '...' }
 */
export function getContractError(code: number): ContractErrorInfo | undefined {
  return CONTRACT_ERROR_CODES[code];
}

/**
 * Returns a human-readable message for a numeric contract error code, with a
 * fallback for unknown codes.
 *
 * @example
 * contractErrorMessage(307); // 'The requested status transition is not permitted.'
 * contractErrorMessage(9999); // 'Unknown contract error (9999)'
 */
export function contractErrorMessage(code: number): string {
  return CONTRACT_ERROR_CODES[code]?.message ?? `Unknown contract error (${code})`;
}

/**
 * Returns the originating contract name for a numeric error code.
 *
 * @example
 * contractErrorSource(307); // 'task_store'
 */
export function contractErrorSource(code: number): string {
  return CONTRACT_ERROR_CODES[code]?.contract ?? 'unknown';
}

/**
 * Returns all error codes for a given contract name.
 *
 * @example
 * getContractErrors('task_store'); // [{ code: 300, ... }, { code: 301, ... }, ...]
 */
export function getContractErrors(contract: string): ContractErrorInfo[] {
  return Object.values(CONTRACT_ERROR_CODES).filter((e) => e.contract === contract);
}
