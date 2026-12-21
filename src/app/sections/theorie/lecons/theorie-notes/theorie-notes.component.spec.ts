import { testProviders } from '../../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TheorieNotesComponent } from './theorie-notes.component';

describe('TheorieNotesComponent', () => {
  let component: TheorieNotesComponent;
  let fixture: ComponentFixture<TheorieNotesComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TheorieNotesComponent],
      providers: testProviders()
    });
    fixture = TestBed.createComponent(TheorieNotesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
