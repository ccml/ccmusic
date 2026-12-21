import { testProviders } from '../../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TheorieAccordsComponent } from './theorie-accords.component';

describe('TheorieAccordsComponent', () => {
  let component: TheorieAccordsComponent;
  let fixture: ComponentFixture<TheorieAccordsComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TheorieAccordsComponent],
      providers: testProviders()
    });
    fixture = TestBed.createComponent(TheorieAccordsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
