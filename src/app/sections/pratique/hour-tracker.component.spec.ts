import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';

import { HourTrackerComponent } from './hour-tracker.component';

describe('HourTrackerComponent', () => {
  let component: HourTrackerComponent;
  let fixture: ComponentFixture<HourTrackerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HourTrackerComponent],
      providers: [provideTranslateService()],
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(HourTrackerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
