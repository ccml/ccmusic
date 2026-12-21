import {
  Appairage, VERSION_FORMAT, compacter, compacterSdp, decompacter, etendreSdp, lireSdp, versSdp,
} from './sdp-compact';
import { versBase45 } from './base45';

/**
 * Fixtures. `CHROMIUM_*` sont de **vrais** SDP, capturés d'un Chromium 141 piloté par Playwright
 * (canal de données, `iceServers: []`). `FIREFOX_OFFRE` et `SAFARI_OFFRE` sont la forme attendue de
 * ces moteurs — elles couvrent ce qui diffère réellement : `UDP` en majuscules et empreinte au
 * niveau session chez Firefox. À reconfirmer par une capture sur l'appareil.
 */
const CHROMIUM_OFFRE = [
  'v=0',
  'o=- 5071726352455424711 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'a=extmap-allow-mixed',
  'a=msid-semantic: WMS',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=candidate:2310256928 1 udp 2113937151 84f41457-d91a-4fa0-9cef-6811dfccc387.local 47375 typ host generation 0 network-cost 999',
  'a=ice-ufrag:MoD0',
  'a=ice-pwd:U/3Bp3Va2fVkYSBvwyDnYw+E',
  'a=ice-options:trickle',
  'a=fingerprint:sha-256 8F:6D:66:DE:82:6F:CE:6F:91:EA:63:30:D5:B9:5A:B3:E0:61:E5:72:0D:67:CE:3F:92:EE:38:E2:00:77:20:2E',
  'a=setup:actpass',
  'a=mid:0',
  'a=sctp-port:5000',
  'a=max-message-size:262144',
].join('\r\n') + '\r\n';

const CHROMIUM_REPONSE = CHROMIUM_OFFRE
  .replace('a=setup:actpass', 'a=setup:active')
  .replace('a=ice-ufrag:MoD0', 'a=ice-ufrag:5s6a')
  .replace('a=ice-pwd:U/3Bp3Va2fVkYSBvwyDnYw+E', 'a=ice-pwd:rAvKvHdx0KScio/qStFnIvU+')
  .replace('47375', '36689');

const FIREFOX_OFFRE = [
  'v=0',
  'o=mozilla...THIS_IS_SDPARTA-99.0 4098756 0 IN IP4 0.0.0.0',
  's=-',
  't=0 0',
  'a=sendrecv',
  'a=fingerprint:sha-256 11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00',
  'a=group:BUNDLE 0',
  'a=ice-options:trickle',
  'a=msid-semantic:WMS *',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=candidate:0 1 UDP 2122252543 192.168.1.37 52768 typ host',
  'a=candidate:1 1 UDP 2122187007 fe80::1c2b:3d4e:5f60:7182 52769 typ host',
  'a=sendrecv',
  'a=ice-pwd:0123456789abcdef0123456789',
  'a=ice-ufrag:9f2a',
  'a=mid:0',
  'a=setup:actpass',
  'a=sctp-port:5000',
  'a=max-message-size:1073741823',
].join('\r\n') + '\r\n';

const SAFARI_OFFRE = CHROMIUM_OFFRE
  .replace('84f41457-d91a-4fa0-9cef-6811dfccc387.local', '192.168.1.42')
  .replace('network-cost 999', '');

const appairage = (extra: Partial<Appairage> = {}): Appairage => ({
  role: 'offre',
  empreinte: new Uint8Array(32).map((_, i) => (i * 7 + 3) & 0xff),
  ufrag: 'MoD0',
  pwd: 'U/3Bp3Va2fVkYSBvwyDnYw+E',
  candidats: [{ adresse: '192.168.1.42', port: 47375 }],
  ...extra,
});

describe('sdp-compact', () => {

  describe('lecture de vrais SDP', () => {

    it('lit l’offre de Chromium', () => {
      const a = lireSdp(CHROMIUM_OFFRE, 'offre');
      expect(a.ufrag).toBe('MoD0');
      expect(a.pwd).toBe('U/3Bp3Va2fVkYSBvwyDnYw+E');
      expect(a.empreinte.length).toBe(32);
      expect(a.empreinte[0]).toBe(0x8f);
      expect(a.empreinte[31]).toBe(0x2e);
      expect(a.candidats).toEqual([{ adresse: '84f41457-d91a-4fa0-9cef-6811dfccc387.local', port: 47375 }]);
    });

    it('lit la réponse de Chromium', () => {
      const a = lireSdp(CHROMIUM_REPONSE, 'reponse');
      expect(a.role).toBe('reponse');
      expect(a.ufrag).toBe('5s6a');
      expect(a.candidats[0].port).toBe(36689);
    });

    it('lit Firefox : empreinte au niveau session, « UDP » en majuscules, IPv4 + IPv6', () => {
      const a = lireSdp(FIREFOX_OFFRE, 'offre');
      expect(a.ufrag).toBe('9f2a');
      expect(a.candidats).toEqual([
        { adresse: '192.168.1.37', port: 52768 },
        { adresse: 'fe80::1c2b:3d4e:5f60:7182', port: 52769 },
      ]);
    });

    it('lit Safari', () => {
      expect(lireSdp(SAFARI_OFFRE, 'offre').candidats).toEqual([{ adresse: '192.168.1.42', port: 47375 }]);
    });

    it('ignore les candidats qui ne sont ni host ni UDP', () => {
      const avecRelais = CHROMIUM_OFFRE.replace(
        'a=ice-ufrag:MoD0',
        'a=candidate:1 1 tcp 1518280447 192.168.1.9 9 typ host tcptype active\r\n'
        + 'a=candidate:2 1 udp 1686052607 203.0.113.7 51000 typ srflx raddr 192.168.1.9 rport 47375\r\n'
        + 'a=ice-ufrag:MoD0');
      expect(lireSdp(avecRelais, 'offre').candidats.length).toBe(1);
    });

    it('refuse un SDP sans ce qu’il faut, ou avec une empreinte en SHA-1', () => {
      expect(() => lireSdp('v=0\r\n', 'offre')).toThrowError(/empreinte/);
      expect(() => lireSdp(CHROMIUM_OFFRE.replace('sha-256', 'sha-1'), 'offre')).toThrowError(/sha-256/);
      expect(() => lireSdp(CHROMIUM_OFFRE.replace(/a=ice-ufrag:.*/, ''), 'offre')).toThrowError(/ICE/);
      expect(() => lireSdp(CHROMIUM_OFFRE.replace(/:2E$/m, ''), 'offre')).toThrowError(/longueur/);
    });
  });

  describe('aller-retour', () => {

    const cas: [string, string, 'offre' | 'reponse'][] = [
      ['offre Chromium (mDNS)', CHROMIUM_OFFRE, 'offre'],
      ['réponse Chromium', CHROMIUM_REPONSE, 'reponse'],
      ['Firefox (IPv4 + IPv6)', FIREFOX_OFFRE, 'offre'],
      ['Safari (IPv4)', SAFARI_OFFRE, 'offre'],
    ];

    /**
     * Une IPv6 revient **développée** : seize octets ne peuvent pas mémoriser où était le `::`.
     * `fe80::1` donne `fe80:0:0:0:0:0:0:1`, qui désigne la même interface et qu'ICE accepte à
     * l'identique. C'est la seule normalisation que le compactage impose.
     */
    const developper = (a: string) =>
      a.includes(':') && !a.endsWith('.local')
        ? decompacter(compacter(appairage({ candidats: [{ adresse: a, port: 1 }] }))).candidats[0].adresse
        : a;

    it('conserve tout ce qui compte, pour chaque moteur', () => {
      for (const [, sdp, role] of cas) {
        const avant = lireSdp(sdp, role);
        const apres = decompacter(compacter(avant));
        expect(apres).toEqual({
          ...avant,
          candidats: avant.candidats.map(c => ({ ...c, adresse: developper(c.adresse) })),
        });
      }
    });

    it('ne touche à rien d’autre que l’écriture d’une IPv6 abrégée', () => {
      const avant = lireSdp(FIREFOX_OFFRE, 'offre');
      const apres = decompacter(compacter(avant));
      expect(apres.candidats[0].adresse).toBe('192.168.1.37');            // IPv4 : intacte
      expect(apres.candidats[1].adresse).toBe('fe80:0:0:0:1c2b:3d4e:5f60:7182');
      expect(apres.ufrag).toBe(avant.ufrag);
      expect(apres.pwd).toBe(avant.pwd);
      expect(apres.empreinte).toEqual(avant.empreinte);
    });

    it('reconstruit un SDP qui porte les mêmes valeurs que l’original', () => {
      for (const [, sdp, role] of cas) {
        const refait = versSdp(lireSdp(sdp, role));
        const memeAttribut = (clef: string) => {
          const lire = (s: string) => s.match(new RegExp(`^a=${clef}:(.*)$`, 'm'))?.[1].trim();
          expect(lire(refait)).toBe(lire(sdp));
        };
        memeAttribut('ice-ufrag');
        memeAttribut('ice-pwd');
        memeAttribut('fingerprint');
        memeAttribut('sctp-port');
        memeAttribut('mid');
        expect(refait).toContain('m=application 9 UDP/DTLS/SCTP webrtc-datachannel');
        // Le rôle est déduit, pas transporté : il doit retomber sur celui de l'original.
        memeAttribut('setup');
        // Pas de trickle : la liste des candidats est complète dans le QR.
        expect(refait).not.toContain('ice-options:trickle');
      }
    });

    it('reconstruit chaque candidat avec son adresse et son port', () => {
      const refait = versSdp(lireSdp(FIREFOX_OFFRE, 'offre'));
      expect(refait).toContain('192.168.1.37 52768 typ host');
      expect(refait).toContain('fe80::1c2b:3d4e:5f60:7182 52769 typ host');
    });

    it('rend des priorités valides et décroissantes', () => {
      const lignes = versSdp(appairage({
        candidats: [{ adresse: '10.0.0.1', port: 1 }, { adresse: '10.0.0.2', port: 2 }],
      })).split('\r\n').filter(l => l.startsWith('a=candidate'));
      const prio = lignes.map(l => +l.split(' ')[3]);
      expect(prio[0]).toBeGreaterThan(prio[1]);
      expect(prio[0]).toBeLessThanOrEqual(2130706431);   // 126 << 24 au maximum
      expect(prio[1]).toBeGreaterThan(2113929216);
    });
  });

  describe('taille', () => {

    it('tient en ~71 octets, soit ~107 caractères — un QR de version 6 à 8', () => {
      const octets = compacterSdp(SAFARI_OFFRE, 'offre');
      expect(octets.length).toBeLessThanOrEqual(75);
      expect(versBase45(octets).length).toBeLessThanOrEqual(115);
    });

    it('reste petit avec un nom mDNS, qui est stocké comme UUID (16 octets, pas 42)', () => {
      const octets = compacterSdp(CHROMIUM_OFFRE, 'offre');
      expect(octets.length).toBeLessThanOrEqual(90);
      expect(versBase45(octets).length).toBeLessThanOrEqual(135);
    });

    it('reste scannable avec quatre candidats dont de l’IPv6', () => {
      const octets = compacter(appairage({
        candidats: [
          { adresse: '192.168.1.42', port: 47375 },
          { adresse: '10.0.0.7', port: 47376 },
          { adresse: 'fe80::1c2b:3d4e:5f60:7182', port: 47377 },
          { adresse: '2a02:1811:c80f:ab00:1c2b:3d4e:5f60:7182', port: 47378 },
        ],
      }));
      // Le mode alphanumérique d'un QR de version 10, correction M, accepte 271 caractères.
      expect(versBase45(octets).length).toBeLessThan(271);
    });
  });

  describe('adresses', () => {

    const allerRetour = (adresse: string) =>
      decompacter(compacter(appairage({ candidats: [{ adresse, port: 4242 }] }))).candidats[0].adresse;

    it('garde une IPv4', () => {
      expect(allerRetour('192.168.1.42')).toBe('192.168.1.42');
      expect(allerRetour('10.0.0.1')).toBe('10.0.0.1');
      expect(allerRetour('255.255.255.255')).toBe('255.255.255.255');
    });

    it('garde une IPv6, y compris abrégée', () => {
      expect(allerRetour('fe80::1')).toBe('fe80:0:0:0:0:0:0:1');
      expect(allerRetour('2a02:1811:c80f:ab00:1c2b:3d4e:5f60:7182'))
        .toBe('2a02:1811:c80f:ab00:1c2b:3d4e:5f60:7182');
      expect(allerRetour('::1')).toBe('0:0:0:0:0:0:0:1');
    });

    it('garde un nom mDNS à l’identique', () => {
      const nom = '84f41457-d91a-4fa0-9cef-6811dfccc387.local';
      expect(allerRetour(nom)).toBe(nom);
      expect(compacter(appairage({ candidats: [{ adresse: nom, port: 1 }] })).length)
        .toBe(compacter(appairage({ candidats: [{ adresse: '1.2.3.4', port: 1 }] })).length + 12);
    });

    it('garde un nom d’hôte quelconque', () => {
      expect(allerRetour('air-de-claude.local')).toBe('air-de-claude.local');
    });
  });

  describe('robustesse — les octets viennent d’un inconnu', () => {

    const bons = compacterSdp(CHROMIUM_OFFRE, 'offre');

    it('refuse un tampon tronqué, à n’importe quel endroit', () => {
      for (let n = 0; n < bons.length; n++) {
        expect(() => decompacter(bons.subarray(0, n))).toThrow();
      }
    });

    it('refuse des octets en trop', () => {
      const trop = new Uint8Array(bons.length + 3);
      trop.set(bons);
      expect(() => decompacter(trop)).toThrowError(/en trop/);
    });

    it('refuse une version inconnue, avec un message qui dit quoi faire', () => {
      const autre = Uint8Array.from(bons);
      autre[0] = ((VERSION_FORMAT + 1) << 4) | 0;
      expect(() => decompacter(autre)).toThrowError(/mettez les deux appareils à jour/);
    });

    it('refuse un rôle, un type de candidat ou un port impossibles', () => {
      const role = Uint8Array.from(bons); role[0] = (VERSION_FORMAT << 4) | 5;
      expect(() => decompacter(role)).toThrowError(/rôle/);

      const type = Uint8Array.from(bons);
      type[1 + 32 + 1 + 4 + 1 + 24 + 1] = 9;           // l'octet de type du premier candidat
      expect(() => decompacter(type)).toThrow();

      expect(() => compacter(appairage({ candidats: [{ adresse: '1.2.3.4', port: 0 }] }))).toThrowError(/port/);
      expect(() => compacter(appairage({ candidats: [{ adresse: '1.2.3.4', port: 70000 }] }))).toThrowError(/port/);
    });

    it('refuse plus de 8 candidats', () => {
      const trop = new Array(9).fill(0).map((_, k) => ({ adresse: `10.0.0.${k}`, port: 1000 + k }));
      expect(() => compacter(appairage({ candidats: trop }))).toThrowError(/candidats/);
    });

    it('refuse un nom d’hôte trop long ou non ASCII', () => {
      expect(() => compacter(appairage({ candidats: [{ adresse: 'a'.repeat(80), port: 1 }] })))
        .toThrowError(/trop long/);
      expect(() => compacter(appairage({ ufrag: 'é' }))).toThrowError(/ASCII/);
    });

    it('refuse une empreinte qui n’a pas 32 octets', () => {
      expect(() => compacter(appairage({ empreinte: new Uint8Array(20) }))).toThrowError(/32 octets/);
    });

    it('etendreSdp rend le bon type de description', () => {
      expect(etendreSdp(compacterSdp(CHROMIUM_OFFRE, 'offre')).description.type).toBe('offer');
      expect(etendreSdp(compacterSdp(CHROMIUM_REPONSE, 'reponse')).description.type).toBe('answer');
    });
  });
});
