/** Modèle de domaine. Aucun type ici ne dépend de la plateforme. */

export type Category = 'social' | 'bank' | 'shopping' | 'work' | 'entertainment' | 'email' | 'travel' | 'other';

export type Verifier = 'connector' | 'user';

/** Un mot de passe et ce que l'on sait réellement de sa validité. */
export interface Secret {
  id: string;
  value: string;
  createdAt: number;
  /** Dernière fois que ce secret a été confirmé fonctionnel. null = jamais vérifié. */
  verifiedAt: number | null;
  verifiedBy: Verifier | null;
}

export type RotationState = 'idle' | 'in_progress' | 'failed' | 'requires_action';

export type ReasonCode =
  | 'mfa_required'
  | 'manual_change_required'
  | 'uncertain'
  | 'interrupted'
  | 'interrupted_before_change'
  | 'policy_rejected'
  | 'bad_current_password'
  | 'change_not_applied'
  | 'service_error'
  | 'timeout'
  | 'sync_conflict'
  | 'network';

export interface AccountRotation {
  enabled: boolean;
  everyDays: number;
  nextAt: number | null;
  state: RotationState;
  reason: ReasonCode | null;
  operationId: string | null;
  /** Vrai dès que la demande de changement a pu partir vers le service. */
  attemptStarted: boolean;
  /** Appareil qui mène la rotation : les autres ne doivent pas la croire interrompue. */
  deviceId: string | null;
  /** Date à laquelle l'échéance a été signalée (évite les notifications répétées). */
  dueNotifiedAt: number | null;
}

export interface BreachResult {
  secretId: string;
  checkedAt: number;
  /** Nombre d'occurrences annoncé par la source. 0 = absent du corpus. */
  count: number;
}

export interface Account {
  id: string;
  name: string;
  url: string;
  username: string;
  category: Category;
  notes: string;
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
  passwordChangedAt: number;
  connectorId: string;
  /** Identifiant principal. */
  current: Secret;
  /** Nouveau mot de passe non confirmé. */
  candidate: Secret | null;
  /** Candidats de tentatives précédentes, gardés tant que rien n'est confirmé. */
  quarantine: Secret[];
  /** Anciens mots de passe, si l'utilisateur a choisi de les garder. */
  history: Secret[];
  rotation: AccountRotation;
  breach: BreachResult | null;
  deletedAt: number | null;
}

export type StepId = 'generate' | 'strength' | 'attempt' | 'verify' | 'store' | 'replace' | 'archive';
export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'unknown' | 'waiting' | 'skipped';
export interface OperationStep { id: StepId; status: StepStatus; at: number | null }

export type OperationStatus = 'in_progress' | 'success' | 'failed' | 'requires_action';

/** Trace d'une rotation. Ne contient JAMAIS de secret ni de texte brut renvoyé par un service. */
export interface Operation {
  id: string;
  accountId: string;
  accountName: string;
  connectorId: string;
  simulated: boolean;
  /** Donnée d'exemple injectée par la démo, et non une exécution réelle du moteur. */
  sample: boolean;
  trigger: 'manual' | 'scheduled';
  startedAt: number;
  finishedAt: number | null;
  status: OperationStatus;
  reason: ReasonCode | null;
  confirmedBy: Verifier | null;
  /** Issue retenue lorsque l'opération a été résolue après coup. */
  resolvedWith: 'new' | 'old' | null;
  steps: OperationStep[];
}

export type EventType =
  | 'vault_created' | 'unlock' | 'unlock_failed' | 'lock'
  | 'accounts_imported' | 'sync_enabled' | 'sync_disabled' | 'account_added' | 'account_updated' | 'account_trashed' | 'account_restored' | 'account_purged'
  | 'password_changed' | 'history_cleared'
  | 'master_changed' | 'recovery_renewed' | 'passkey_enabled' | 'passkey_disabled'
  | 'totp_enabled' | 'totp_disabled' | 'backup_exported';

export interface AuditEvent {
  id: string;
  at: number;
  type: EventType;
  accountId?: string;
  accountName?: string;
  detail?: string;
  sample?: boolean;
}

export type NotificationKind =
  | 'rotation_success' | 'rotation_failed' | 'rotation_uncertain' | 'rotation_mfa'
  | 'rotation_manual' | 'rotation_interrupted' | 'rotation_due' | 'breach_found' | 'unlock_failures';

export interface AppNotification {
  id: string;
  at: number;
  kind: NotificationKind;
  accountId: string | null;
  accountName: string | null;
  count?: number;
  read: boolean;
}

export interface GeneratorOptions {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

export interface Settings {
  id: 'settings';
  profile: { name: string; email: string };
  theme: 'dark' | 'light' | 'system';
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  notifications: { rotationSuccess: boolean; security: boolean; system: boolean };
  rotation: {
    defaultDays: number;
    /** true : lancée à l'échéance ; false : l'échéance est seulement signalée. */
    autoRun: boolean;
    keepHistory: boolean;
    generator: GeneratorOptions;
  };
  totpSecret: string | null;
  sync: { url: string; token: string } | null;
}

export interface Device { id: string; label: string; firstSeen: number; lastSeen: number }

export interface Collections {
  accounts: Account;
  operations: Operation;
  events: AuditEvent;
  notifications: AppNotification;
  settings: Settings;
  devices: Device;
}
export type CollectionName = keyof Collections;
