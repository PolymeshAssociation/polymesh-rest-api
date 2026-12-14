/* istanbul ignore file */

import { registerAs } from '@nestjs/config';

export default registerAs('transactions', () => {
  const { NOTIFICATIONS_LEGITIMACY_SECRET, TRANSACTIONS_SUBMIT_WATCH_TIMEOUT } = process.env;

  return {
    legitimacySecret: String(NOTIFICATIONS_LEGITIMACY_SECRET),
    /**
     * milliseconds `POST /transactions/submit` and the offline submitter wait for a transaction to be finalized.
     *   Unbounded when unset
     */
    submitWatchTimeout: TRANSACTIONS_SUBMIT_WATCH_TIMEOUT
      ? Number(TRANSACTIONS_SUBMIT_WATCH_TIMEOUT)
      : undefined,
  };
});
