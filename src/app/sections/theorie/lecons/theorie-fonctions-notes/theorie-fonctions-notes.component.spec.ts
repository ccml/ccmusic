import { testProviders } from '../../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TheorieFonctionsNotesComponent } from './theorie-fonctions-notes.component';

describe('TheorieFonctionsNotesComponent', () => {
  let component: TheorieFonctionsNotesComponent;
  let fixture: ComponentFixture<TheorieFonctionsNotesComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TheorieFonctionsNotesComponent],
      providers: testProviders()
    });
    fixture = TestBed.createComponent(TheorieFonctionsNotesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
