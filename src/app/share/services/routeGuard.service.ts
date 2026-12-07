import {ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree} from '@angular/router';
import {Observable, of} from 'rxjs';
import {EventEmitter, Injectable} from '@angular/core';

@Injectable({providedIn: 'root'})
export class RouteGuardService {

  public globalRouteMatch = new EventEmitter();

  constructor() {
  }

  canMatch(
    route: ActivatedRouteSnapshot,
    state: RouterStateSnapshot
  ): Observable<boolean | UrlTree> | Promise<boolean | UrlTree> | boolean | UrlTree {
    return new Observable((subscriber) => {
      this.globalRouteMatch.emit();
      subscriber.next(true);
    });
  }
}
