/* istanbul ignore file */

/**
 * Module factory for `jest.mock('~/common/utils/webhook-url', ...)` that keeps the real helpers and constants,
 *   but replaces the URL check and the agents so no request reaches the network
 */
export const createWebhookUrlModuleMock = (
  assertWebhookUrlAllowed: jest.Mock,
  webhookAgents: Record<string, unknown>
): Record<string, unknown> => ({
  ...jest.requireActual('~/common/utils/webhook-url'),
  assertWebhookUrlAllowed,
  createWebhookAgents: (): Record<string, unknown> => webhookAgents,
});
