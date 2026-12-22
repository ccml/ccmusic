import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { provideTranslateService } from '@ngx-translate/core';
import { PartitionComponent } from './partition.component';
import { PartitionsService } from './partitions.service';

/** La page n'est pas dessinée : seule compte ici la protection du travail non enregistré. */
describe('partition non enregistrée', () => {
  let page: PartitionComponent;
  let reponse: () => Promise<unknown>;
  const ouvrir = vi.fn(() => ({ result: reponse(), close: () => {}, dismiss: () => {} }));
  const enregistrer = vi.fn(async () => true);
  let fenetreOuverte: boolean;

  beforeEach(() => {
    ouvrir.mockClear();
    enregistrer.mockReset().mockResolvedValue(true);
    fenetreOuverte = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideTranslateService(),
        { provide: NgbModal, useValue: { open: ouvrir, hasOpenModals: () => fenetreOuverte } },
      ],
    });
    TestBed.overrideComponent(PartitionComponent, {
      set: { template: '<ng-template #tplNonEnregistre></ng-template>', styleUrls: [], styles: [] },
    });
    page = TestBed.createComponent(PartitionComponent).componentInstance;
    vi.spyOn(TestBed.inject(PartitionsService), 'enregistrer').mockImplementation(enregistrer);
  });

  const ctrlS = () => {
    const ev = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    document.dispatchEvent(ev);
    return ev;
  };

  it('ne demande rien quand tout est à jour', () => {
    expect(page.peutRemplacer()).toBe(true);
    expect(ouvrir).not.toHaveBeenCalled();
  });

  it('reste sur place quand on ferme la question', async () => {
    page.modifiee.set(true);
    reponse = () => Promise.reject('Échap');
    expect(await page.peutRemplacer()).toBe(false);
    expect(page.modifiee()).toBe(true);
  });

  it('abandonne sans enregistrer', async () => {
    page.modifiee.set(true);
    reponse = () => Promise.resolve('abandonner');
    expect(await page.peutRemplacer()).toBe(true);
    expect(enregistrer).not.toHaveBeenCalled();
  });

  it('enregistre avant de laisser partir', async () => {
    page.modifiee.set(true);
    reponse = () => Promise.resolve('enregistrer');
    expect(await page.peutRemplacer()).toBe(true);
    expect(enregistrer).toHaveBeenCalledOnce();
    expect(page.modifiee()).toBe(false);
  });

  it('ne laisse pas partir si le navigateur refuse le stockage', async () => {
    page.modifiee.set(true);
    enregistrer.mockResolvedValue(false);
    reponse = () => Promise.resolve('enregistrer');
    expect(await page.peutRemplacer()).toBe(false);
    expect(page.modifiee()).toBe(true);
  });

  it('Ctrl + S enregistre ce qui a changé, et seulement cela', async () => {
    expect(ctrlS().defaultPrevented).toBe(true);
    expect(enregistrer).not.toHaveBeenCalled();
    page.modifiee.set(true);
    ctrlS();
    await vi.waitFor(() => expect(page.modifiee()).toBe(false));
    expect(enregistrer).toHaveBeenCalledOnce();
  });

  it("Ctrl + S n'enregistre pas derrière une autre fenêtre", () => {
    page.modifiee.set(true);
    fenetreOuverte = true;
    expect(ctrlS().defaultPrevented).toBe(true);
    expect(enregistrer).not.toHaveBeenCalled();
  });
});
