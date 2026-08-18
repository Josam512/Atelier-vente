/**
 * Contraintes du contexte d'exécution.
 *
 * Une page servie dans un cadre isolé — la preview en ligne — ne peut pas
 * déclencher d'enregistrement de fichier ni ouvrir la boîte d'impression.
 * Mieux vaut le dire que laisser un bouton sans effet.
 */

export function isSandboxedFrame(): boolean {
  try {
    return window.self !== window.top
  } catch {
    // L'accès à window.top lève quand l'origine diffère : c'est donc un cadre.
    return true
  }
}

export const canSaveFiles = () => !isSandboxedFrame()
