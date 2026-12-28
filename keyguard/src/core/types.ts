/** Modèle de domaine. Aucun type ici ne dépend de la plateforme. */
import type { Otp } from './crypto/otp';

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
  /** Ajout ponctuel au prochain cycle. `before` : planning à rétablir en cas de retrait ou après réussite. */
  queued?: { at: number; before: { enabled: boolean; nextAt: number | null } } | null;
}

export interface BreachResult {
  secretId: string;
  checkedAt: number;
  /** Nombre d'occurrences annoncé par la source. 0 = absent du corpus. */
  count: number;
  /** Première fois que la source l'a signalé. null = jamais signalé. */
  detectedAt?: number | null;
}

/** Description d'une fuite, telle que publiée par la source. */
export interface BreachInfo {
  name: string; title: string; domain: string;
  /** Date de la fuite, souvent approximative. */
  date: number;
  addedAt: number | null;
  dataClasses: string[];
  verified: boolean; sensitive: boolean; stealerLog: boolean;
  ignored: boolean;
}
export interface Hit { name: string; detectedAt: number }
export type MonitorSource = 'passwords' | 'sites' | 'emails';
/** Résultats reçus des sources. Chiffré comme le reste : la liste des adresses et des sites est sensible. */
export interface MonitorState {
  id: 'monitor';
  sites: Record<string, { checkedAt: number; hits: Hit[] }>;
  emails: Record<string, { checkedAt: number; hits: Hit[] }>;
  breaches: Record<string, BreachInfo>;
  acks: Record<string, { secretId: string; names: string[] }>;
  runs: Partial<Record<MonitorSource, { okAt: number | null; error: string | null; triedAt: number }>>;
  lastRunAt: number | null;
}

export interface Account {
  id: string;
  name: string;
  url: string;
  username: string;
  category: Category;
  notes: string;
  /** Clé 2FA du compte, si l'utilisateur la confie au coffre. */
  otp?: Otp | null;
  /** Clés remplacées ou retirées : perdre une clé 2FA, c'est perdre l'accès. */
  otpOld?: Otp[];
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
  | 'accounts_imported' | 'sync_enabled' | 'vault_rekeyed' | 'sync_disabled' | 'account_added' | 'account_updated' | 'account_trashed' | 'account_restored' | 'account_purged'
  | 'rotation_queued' | 'password_changed' | 'history_cleared'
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
  | 'rotation_manual' | 'rotation_interrupted' | 'rotation_due' | 'breach_found' | 'account_exposed' | 'email_exposed' | 'unlock_failures';

export interface AppNotification {
  id: string;
  at: number;
  kind: NotificationKind;
  accountId: string | null;
  accountName: string | null;
  count?: number;
  detail?: string;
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
  /** Absent des coffres créés avant cette fonction. */
  monitor?: { everyDays: 0 | 1 | 7; emails: boolean; apiKey: string | null };
}

export interface Device { id: string; label: string; firstSeen: number; lastSeen: number }

export interface Collections {
  accounts: Account;
  operations: Operation;
  events: AuditEvent;
  notifications: AppNotification;
  settings: Settings;
  devices: Device;
  monitor: MonitorState;
}
export type CollectionName = keyof Collections;
