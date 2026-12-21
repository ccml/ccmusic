/**
 * Texte à traduire au moment de l'affichage : une clé et ses paramètres. Un service
 * peut ainsi produire un message sans connaître la langue, et le message suit le
 * changement de langue. Un paramètre peut lui-même être un `Message` (nom d'un
 * instrument dans une phrase, par exemple).
 */
export interface Message {
  readonly key: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

export const message = (key: string, params?: Record<string, unknown>): Message =>
  params ? { key, params } : { key };

export function isMessage(value: unknown): value is Message {
  return typeof value === 'object' && value !== null && typeof (value as Message).key === 'string';
}
