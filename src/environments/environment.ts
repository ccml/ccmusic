// This file can be replaced during build by using the `fileReplacements` array.
// `ng build` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

export const environment = {
  production: false,
  /**
   * Le service `mypianotool-backend`. Il rend deux services sans rapport l'un
   * avec l'autre : la **reconnaissance** d'une photo de partition, et le
   * **relais de partage** entre deux appareils.
   *
   * Chaîne vide pour s'en passer : la page Partition désactive alors le bouton
   * « Scanner », et le partage retombe sur le QR code et WebRTC.
   *
   * **Même origine qu'en production**, par le proxy de `proxy.conf.json` qui
   * renvoie `/omr` vers `http://localhost:8077`. Une adresse absolue en `http://`
   * ne marcherait pas : `npm start` sert en **HTTPS**, et le navigateur bloque
   * une requête en clair depuis une page sécurisée. Le relais paraîtrait alors
   * toujours indisponible, et le partage retomberait sans bruit sur le QR code —
   * trompeur au possible. Le proxy supprime du même coup toute question de CORS.
   *
   * Nommé `apiScan` jusqu'au 5 octobre 2026, quand le relais s'y est ajouté.
   */
  apiBackend: '/omr'
};

/*
 * For easier debugging in development mode, you can import the following file
 * to ignore zone related error stack frames such as `zone.run`, `zoneDelegate.invokeTask`.
 *
 * This import should be commented out in production mode because it will have a negative impact
 * on performance if an error is thrown.
 */
// import 'zone.js/plugins/zone-error';  // Included with Angular CLI.
