/* istanbul ignore file */

import { registerAs } from '@nestjs/config';

export default registerAs('transactions', () => {
  const {
    NOTIFICATIONS_LEGITIMACY_SECRET,
    TRANSACTIONS_SUBMIT_WATCH_TIMEOUT,
    OFFLINE_SUBMITTER_WATCH_TIMEOUT,
  } = process.env;

  return {
    legitimacySecret: String(NOTIFICATIONS_LEGITIMACY_SECRET),
    /**
     * milliseconds `POST /transactions/submit` waits for a transaction to be finalized. Unbounded when unset
     */
    submitWatchTimeout: TRANSACTIONS_SUBMIT_WATCH_TIMEOUT
      ? Number(TRANSACTIONS_SUBMIT_WATCH_TIMEOUT)
      : undefined,
    /**
     * milliseconds the offline submitter waits for a transaction to be finalized. Unbounded when unset
     *
     * @note separate from `submitWatchTimeout`, which has to stay below a load balancer's idle timeout. A transaction
     *   still finalizing when this runs out stays `Signed` and is never published on the Finalizations queue
     */
    offlineSubmitWatchTimeout: OFFLINE_SUBMITTER_WATCH_TIMEOUT
      ? Number(OFFLINE_SUBMITTER_WATCH_TIMEOUT)
      : undefined,
  };
});
