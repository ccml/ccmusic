import { Injectable } from '@angular/core';
import { Router } from '@angular/router';

@Injectable({
  providedIn: 'root'
})
export class TheorieService {

  private currentTheorySubjectPath : string = '';

  constructor() { }

  public setCurrentTheorySubjectPath(newTheorySubjectPath : string) {
    this.currentTheorySubjectPath = newTheorySubjectPath;
  }

  public navigateToCurrentTheorySubjectPathIfNecessary(router: Router) {
    if(
      (this.currentTheorySubjectPath != '')
      &&
      (this.currentTheorySubjectPath != router.url)
     ) {
      router.navigate([this.currentTheorySubjectPath]);
    } else {
      this.setCurrentTheorySubjectPath(router.url);
    }
  }

  public getCurrentTheorySubjectPath(): string {
    return this.currentTheorySubjectPath == '' ? '/theorie/lecons/notes' : this.currentTheorySubjectPath;
  }
}
