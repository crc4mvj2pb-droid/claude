export type ErrorCode =
  | 'bad_credentials' | 'no_vault' | 'vault_exists' | 'locked' | 'corrupted' | 'throttled'
  | 'unresolved_rotation' | 'rotation_running' | 'credential_loss_prevented' | 'not_found'
  | 'invalid_backup' | 'weak_generator' | 'connector_missing' | 'source_unreachable' | 'passkey_unsupported' | 'passkey_cancelled' | 'other_tab'
  | 'keys_busy' | 'invalid_otp' | 'invalid_import' | 'invalid_pairing' | 'sync_unreachable' | 'sync_too_big' | 'sync_refused' | 'sync_rollback'
  | 'breach_key_missing' | 'breach_key_refused' | 'breach_rate_limited';

export class KeyguardError extends Error {
  constructor(readonly code: ErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'KeyguardError';
  }
}
