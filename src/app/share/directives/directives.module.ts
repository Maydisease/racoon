import {NgModule} from '@angular/core';
import {PopHoverDirective} from "./pop-hover.directive";
import {PopConfirmDirective} from "./pop-confirm.directive";
import {DisableMouseMoveEventDirective} from "./disable-mouse-move-event.directive";
import {CardSpotlightGroupDirective, SpotlightCardDirective} from './card-spotlight.directive';

@NgModule({
  imports: [

  ],
  exports: [
    CardSpotlightGroupDirective,
    SpotlightCardDirective,
    PopConfirmDirective,
    PopHoverDirective,
    DisableMouseMoveEventDirective
  ],
  declarations: [
    CardSpotlightGroupDirective,
    SpotlightCardDirective,
    PopConfirmDirective,
    PopHoverDirective,
    DisableMouseMoveEventDirective
  ],
  providers: [],
})
export class DirectivesModule {
}
