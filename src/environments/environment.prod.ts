export const environment = {
  production: true,
  /**
   * Chemin du service `mypianotool-backend`, servi par le même domaine que le
   * site : ni CORS, ni certificat à part. La route `/omr` est portée par Nginx
   * Proxy Manager — voir `mypianotool-backend/doc/deploiement.md`.
   *
   * Il rend deux services sans rapport l'un avec l'autre : la reconnaissance
   * d'une photo de partition, et le relais de partage entre deux appareils.
   *
   * Si le service n'est pas joignable, la fenêtre « Scanner » le dit, et le
   * partage retombe sur le QR code et WebRTC. Chaîne vide pour s'en passer.
   */
  apiBackend: '/omr'
};
