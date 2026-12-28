/** Tous les textes dérivés de codes : le noyau n'émet que des codes, traduisibles et sans secret. */
import { KeyguardError, type ErrorCode } from '../core/errors';
import type { Behavior } from '../core/demo/services';
import type { Issue } from '../core/security/analysis';
import type { StrengthLevel } from '../core/security/strength';
import type { AppNotification, AuditEvent, Category, OperationStatus, ReasonCode, StepId } from '../core/types';

const ERRORS: Record<ErrorCode, string> = {
  bad_credentials: 'Identifiants incorrects. Vérifiez votre saisie, y compris les majuscules.',
  no_vault: 'Aucun coffre sur cet appareil.',
  vault_exists: 'Un coffre existe déjà sur cet appareil. Il n’a pas été modifié.',
  locked: 'Le coffre vient d’être verrouillé. Déverrouillez-le puis recommencez.',
  corrupted: 'Le coffre est endommagé ou a été modifié hors de KEYGUARD. Restaurez une sauvegarde.',
  throttled: 'Trop d’essais. Patientez avant de réessayer.',
  unresolved_rotation: 'Une rotation est en attente sur ce compte. Indiquez d’abord quel mot de passe fonctionne.',
  rotation_running: 'Une rotation est déjà en cours sur ce compte.',
  credential_loss_prevented: 'Opération bloquée : elle aurait pu faire perdre un mot de passe.',
  not_found: 'Cet élément n’existe plus ou a déjà été traité.',
  invalid_backup: 'Ce fichier n’est pas une sauvegarde KEYGUARD valide.',
  weak_generator: 'Ces réglages ne permettent pas un mot de passe assez robuste. Allongez-le ou ajoutez des types de caractères.',
  connector_missing: 'Aucun connecteur pour ce service.',
  source_unreachable: 'Have I Been Pwned est injoignable. Rien n’a été conclu sur les mots de passe restants.',
  passkey_unsupported: 'Cet appareil ou ce navigateur ne sait pas protéger une clé par biométrie (WebAuthn PRF).',
  passkey_cancelled: 'La demande biométrique a été annulée ou refusée.',
  invalid_import: 'Ce fichier n’est pas un export CSV reconnu. Il doit avoir une ligne de titres avec au moins « password » et « url » ou « name ».',
  invalid_pairing: 'Ce code d’appairage est incomplet ou non valide. Recopiez-le en entier.',
  sync_unreachable: 'Le serveur de synchronisation ne répond pas. Vos données restent à jour sur cet appareil.',
  sync_refused: 'Le serveur de synchronisation a refusé l’accès. La clé est fausse, ou ce coffre n’est plus sur le serveur.',
  sync_rollback: 'Le serveur renvoie des données plus anciennes que celles déjà reçues. Synchronisation arrêtée, rien n’a été modifié ici.',
  other_tab: 'KEYGUARD est déjà ouvert dans un autre onglet. Fermez-le ou verrouillez-le d’abord.',
};
export const errorText = (e: unknown) =>
  e instanceof KeyguardError ? ERRORS[e.code] : 'Une erreur inattendue est survenue. Vos données enregistrées n’ont pas été modifiées.';

export const CATEGORIES: Record<Category, string> = {
  bank: 'Banque', email: 'E-mail', social: 'Réseaux sociaux', work: 'Travail', shopping: 'Achats', entertainment: 'Divertissement', travel: 'Voyage', other: 'Autre',
};
export const LEVELS: Record<StrengthLevel, string> = { strong: 'Robuste', fair: 'Moyen', weak: 'Faible' };
export const ISSUES: Record<Issue, string> = {
  breached: 'Présent dans une fuite connue', unresolved: 'Vérification en attente', failed: 'Rotation échouée',
  weak: 'Mot de passe faible', reused: 'Mot de passe réutilisé', old: 'Inchangé depuis plus d’un an',
};
export const STATUSES: Record<OperationStatus | 'scheduled', string> = {
  scheduled: 'Scheduled', in_progress: 'In progress', success: 'Successfully updated', failed: 'Failed', requires_action: 'Requires user action',
};
export const STEPS: Record<StepId, string> = {
  generate: 'Génération du nouveau mot de passe', strength: 'Contrôle de sa robustesse', attempt: 'Demande de changement au service',
  verify: 'Vérification par une vraie connexion', store: 'Enregistrement comme identifiant principal', replace: 'Retrait de l’ancien', archive: 'Archivage de l’opération, sans secret',
};
export const REASONS: Record<ReasonCode, string> = {
  mfa_required: 'Le service demande une validation en deux étapes. KEYGUARD ne la contourne pas : faites le changement sur le site avec le nouveau mot de passe ci-dessous.',
  manual_change_required: 'Ce service ne propose pas de changement automatique. Le nouveau mot de passe est prêt : changez-le sur le site, puis confirmez.',
  uncertain: 'Le service n’a pas répondu clairement. Le changement a peut-être eu lieu, ou non. Les deux mots de passe sont conservés.',
  interrupted: 'KEYGUARD s’est fermé pendant le changement. L’issue est inconnue, les deux mots de passe sont conservés.',
  interrupted_before_change: 'KEYGUARD s’est fermé avant d’envoyer la demande. L’ancien mot de passe devrait toujours fonctionner.',
  policy_rejected: 'Le service a refusé le nouveau mot de passe, sans doute à cause de ses propres règles. L’ancien reste votre identifiant.',
  bad_current_password: 'Le service refuse le mot de passe actuel. Il a peut-être été changé ailleurs.',
  change_not_applied: 'Le service a répondu « accepté », mais le nouveau mot de passe ne fonctionne pas. L’ancien ouvre toujours le compte.',
  service_error: 'Le service a renvoyé une erreur. Le changement n’est pas confirmé.',
  sync_conflict: 'Ce mot de passe a été modifié sur deux appareils en même temps. Les deux versions sont conservées : essayez-les sur le site.',
  timeout: 'Le service n’a pas répondu à temps. Le changement n’est pas confirmé.',
  network: 'La connexion a été coupée. Le changement n’est pas confirmé.',
};
export const BEHAVIORS: Record<Behavior, string> = {
  normal: 'Fonctionne normalement',
  lost_applied: 'Panne après avoir changé le mot de passe',
  lost_not_applied: 'Panne avant de changer le mot de passe',
  rejects: 'Refuse le nouveau mot de passe',
  silent: 'Répond « accepté » sans rien changer',
  mfa: 'Exige une validation 2FA',
};

export function describeNotification(n: AppNotification): { title: string; body: string; tone: 'good' | 'warn' | 'bad' } {
  const a = n.accountName ?? '';
  switch (n.kind) {
    case 'rotation_success': return { tone: 'good', title: `${a} : mot de passe renouvelé`, body: 'Le nouveau mot de passe est confirmé et enregistré.' };
    case 'rotation_failed': return { tone: 'bad', title: `${a} : rotation échouée`, body: 'L’ancien mot de passe reste votre identifiant. Le nouveau est mis de côté.' };
    case 'rotation_uncertain': return { tone: 'warn', title: `${a} : vérification en attente`, body: 'Impossible de savoir si le changement a eu lieu. Les deux mots de passe sont conservés.' };
    case 'rotation_mfa': return { tone: 'warn', title: `${a} : validation 2FA demandée`, body: 'Le service veut confirmer que c’est bien vous. Terminez sur son site.' };
    case 'rotation_manual': return { tone: 'warn', title: `${a} : à vous de jouer`, body: 'Le nouveau mot de passe est prêt. Changez-le sur le site puis confirmez.' };
    case 'rotation_interrupted': return { tone: 'warn', title: `${a} : rotation interrompue`, body: 'L’issue est inconnue. Les deux mots de passe sont conservés.' };
    case 'rotation_due': return { tone: 'warn', title: `${a} : rotation à lancer`, body: 'L’échéance est atteinte. Lancez-la quand vous êtes prêt.' };
    case 'breach_found': return { tone: 'bad', title: `${a} : mot de passe présent dans une fuite`, body: `Vu ${(n.count ?? 0).toLocaleString('fr-FR')} fois selon Have I Been Pwned. Changez-le.` };
    case 'unlock_failures': return { tone: 'warn', title: `${n.count} essais de déverrouillage échoués`, body: 'Si ce n’était pas vous, quelqu’un a eu accès à cet appareil.' };
  }
}

const VIA: Record<string, string> = { master: 'mot de passe maître', recovery: 'code de récupération', passkey: 'biométrie', demo: 'démonstration' };
const CHANGE: Record<string, string> = { edit: 'Modifié à la main', rotation: 'Rotation, vérifiée par connexion', rotation_user: 'Rotation, confirmée par vous' };
export function describeEvent(e: AuditEvent): string {
  switch (e.type) {
    case 'vault_created': return 'Coffre créé';
    case 'unlock': return `Déverrouillage (${VIA[e.detail ?? ''] ?? '?'})`;
    case 'unlock_failed': return 'Déverrouillage refusé';
    case 'lock': return e.detail === 'auto' ? 'Verrouillage automatique' : 'Verrouillage';
    case 'password_changed': return CHANGE[e.detail ?? ''] ?? 'Mot de passe modifié';
    case 'accounts_imported': return `${e.detail} comptes importés`;
    case 'sync_enabled': return 'Synchronisation activée';
    case 'sync_disabled': return 'Synchronisation désactivée';
    case 'account_added': return 'Compte ajouté';
    case 'account_updated': return 'Fiche modifiée';
    case 'account_trashed': return 'Mis à la corbeille';
    case 'account_restored': return 'Restauré';
    case 'account_purged': return 'Supprimé définitivement';
    case 'history_cleared': return 'Anciens mots de passe effacés';
    case 'master_changed': return 'Mot de passe maître changé';
    case 'recovery_renewed': return 'Code de récupération renouvelé';
    case 'passkey_enabled': return 'Biométrie activée';
    case 'passkey_disabled': return 'Biométrie désactivée';
    case 'totp_enabled': return '2FA activée';
    case 'totp_disabled': return '2FA désactivée';
    case 'backup_exported': return 'Sauvegarde exportée';
  }
}

const DF = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const DTF = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const date = (t: number) => DF.format(t);
export const dateTime = (t: number) => DTF.format(t);
const RTF = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' });
export function relative(t: number, now: number): string {
  const s = Math.round((t - now) / 1000), a = Math.abs(s);
  if (a < 60) return s > 0 ? `dans ${s} s` : 'à l’instant';
  if (a < 3600) return RTF.format(Math.trunc(s / 60), 'minute');
  if (a < 86400) return RTF.format(Math.trunc(s / 3600), 'hour');
  return RTF.format(Math.round(s / 86400), 'day');
}
/** Pour un fait passé : l'horloge d'affichage peut avoir quelques secondes de retard sur l'événement. */
export const ago = (t: number, now: number) => relative(Math.min(t, now), now);
export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
