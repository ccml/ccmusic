import { testProviders } from '../../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TheorieGammesComponent } from './theorie-gammes.component';

describe('TheorieGammesComponent', () => {
  let component: TheorieGammesComponent;
  let fixture: ComponentFixture<TheorieGammesComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TheorieGammesComponent],
      providers: testProviders()
    });
    fixture = TestBed.createComponent(TheorieGammesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
