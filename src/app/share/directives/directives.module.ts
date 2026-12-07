import {NgModule} from '@angular/core';
import {MarkdownDirective} from "./markdown.directive";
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
    MarkdownDirective,
    PopConfirmDirective,
    PopHoverDirective,
    DisableMouseMoveEventDirective
  ],
  declarations: [
    CardSpotlightGroupDirective,
    SpotlightCardDirective,
    MarkdownDirective,
    PopConfirmDirective,
    PopHoverDirective,
    DisableMouseMoveEventDirective
  ],
  providers: [],
})
export class DirectivesModule {
}
