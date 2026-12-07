import {NgModule} from '@angular/core';
import {ComponentsModule} from "./components/components.module";
import {DirectivesModule} from "./directives/directives.module";
import {PipeModule} from "./pipes/pipe.module";

@NgModule({
  imports: [ComponentsModule, DirectivesModule, PipeModule],
  exports: [ComponentsModule, DirectivesModule, PipeModule],
  declarations: [],
  providers: [],
})
export class ShareModule {
}
