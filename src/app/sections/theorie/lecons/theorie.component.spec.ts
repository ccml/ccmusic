import { testProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TheorieComponent } from './theorie.component';

describe('TheorieComponent', () => {
  let component: TheorieComponent;
  let fixture: ComponentFixture<TheorieComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TheorieComponent],
      providers: testProviders()
    });
    fixture = TestBed.createComponent(TheorieComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
