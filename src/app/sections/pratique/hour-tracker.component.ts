import { TranslatePipe } from '@ngx-translate/core';
import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { DatePipe, NgIf } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';

@Component({
    selector: 'app-hour-tracker',
    templateUrl: './hour-tracker.component.html',
    styleUrl: './hour-tracker.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ReactiveFormsModule, NgIf, DatePipe, TranslatePipe]
})
export class HourTrackerComponent {

  public fb = inject(FormBuilder);
  public hoursForm: FormGroup = new FormGroup({});
  public calculatedTimes: Date[] = [];

  ngOnInit(): void {
    this.hoursForm = this.fb.group({
      startOfMorning: [''],
      endOfMorning: [''],
      startOfAfternoon: [''],
      endOfAfternoon: ['']
    });
  }

  onSubmit(): void {
    this.calculateHours();
  }

  /*
  // The method 'calculateHours' that rerieve a list of times from the hoursForm
  // The list must contains at least one times and at most four times.
  // The first time is the startOfMorning field
  // The second time is the endOfMorning field (if user has filled it)
  // The third time is the startOfAfternoon field (if user has filled it)
  // The fourth time is the endOfAfternoon field (if user has filled it)
  // Rules for missing times :
  //   - if the list contains only one times, the second time is the current time
  //   - if the list contains only two times, the third time is the current time + 30 minutes
  //   - if the list contains only three times, the fourth time is the current time + 30 minutes
  // With this input (i.e. the list of the calculated input four times), the method will calculates
  //     - the amount of time between the first and second time
  //     - the amount of time between the third and the fourth time
  //     - the amount of time (sum of differences between the first and second time and the third and the fourth time)
  //     - the amount of times needed to arrive to a difference of 7 hour and 36 minutes.
  //     - the value the four time must have to reach the target difference.
  */
  calculateHours(): void {
    const times = this.getTimes();    
    if (times.length === 1) {
      times.push(new Date());
    }
    if (times.length === 2) {
      times.push(new Date(new Date().getTime() + 30 * 60 * 1000));
    }
    if (times.length === 3) {
      times.push(new Date(new Date().getTime() + 30 * 60 * 1000));
    }
    const morning = times[1].getTime() - times[0].getTime();
    const afternoon = times[3].getTime() - times[2].getTime();
    const total = morning + afternoon;
    const target = 7 * 60 * 60 * 1000 + 36 * 60 * 1000;
    const diff = target - total;
    const fourthTime = new Date(times[3].getTime() + diff);

    this.calculatedTimes = times;
    this.calculatedTimes.push(fourthTime);
  }

  getTimes() {
    const times = [];
    const dayPart = new Date().toISOString().split('T')[0] + 'T';
    const timeZone = new Date().getTimezoneOffset() / -60;
    if (this.hoursForm.get('startOfMorning')?.value) {
      times.push(new Date(dayPart + this.hoursForm.get('startOfMorning')?.value + ':00+0' + timeZone + '00'));
    }
    if (this.hoursForm.get('endOfMorning')?.value) {
      times.push(new Date(dayPart + this.hoursForm.get('endOfMorning')?.value  + ':00+0' + timeZone + '00'));
    }
    if (this.hoursForm.get('startOfAfternoon')?.value) {
      times.push(new Date(dayPart + this.hoursForm.get('startOfAfternoon')?.value  + ':00+0' + timeZone + '00'));
    }
    if (this.hoursForm.get('endOfAfternoon')?.value) {
      times.push(new Date(dayPart + this.hoursForm.get('endOfAfternoon')?.value  + ':00+0' + timeZone + '00'));
    }
    return times;
  }

  reset() {
    this.hoursForm.reset();
    this.calculatedTimes = [];
  }

}
