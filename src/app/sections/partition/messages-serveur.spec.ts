import { describe, expect, it } from 'vitest';
import en from '../../../../public/i18n/en.json';
import { messageServeur } from './messages-serveur';

describe('messages du serveur OMR et du relais', () => {
  it('reconnaît un message connu, avec ses valeurs', () => {
    expect(messageServeur('Image trop petite (320×240) : il faut au moins 400 px de côté.')).toEqual({
      key: 'partition.serveur.imageTropPetite',
      params: { largeur: '320', hauteur: '240' },
    });
    expect(messageServeur('Limite de 20 partages par heure atteinte.')).toEqual({
      key: 'partition.serveur.limitePartages',
      params: { n: '20' },
    });
    expect(messageServeur("oemer a échoué (code 1) : boom")).toEqual({
      key: 'partition.serveur.moteurEchec',
      params: { code: '1', detail: 'boom' },
    });
  });

  it('laisse tel quel un message inconnu', () => {
    expect(messageServeur('Quelque chose d’imprévu.')).toBe('Quelque chose d’imprévu.');
  });

  it('a une traduction pour chaque clé produite', () => {
    const serveur = en.partition.serveur as Record<string, string>;
    for (const texte of [
      'Fichier trop lourd : maximum 20 Mo.',
      'Scan inconnu ou expiré.',
      "Aucune portée n'a été trouvée sur l'image. Cadrez la page entière.",
      'Trop de codes erronés ; patientez avant de réessayer.',
      'Le service a répondu 502.',
    ]) {
      const m = messageServeur(texte);
      expect(typeof m).toBe('object');
      expect(serveur[(m as { key: string }).key.split('.').at(-1)!]).toBeTruthy();
    }
  });
});
