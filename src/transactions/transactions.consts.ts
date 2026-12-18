/**
 * A transaction hash: `0x` and 32 bytes as hexadecimal. The prefix is required, because the
 * middleware stores hashes with it, so a hash without it would never be found
 */
export const TRANSACTION_HASH_PATTERN = /^0x[0-9a-f]{64}$/i;
