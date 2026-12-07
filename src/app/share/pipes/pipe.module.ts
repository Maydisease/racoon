import {NgModule} from '@angular/core';
import {DateFormatPipe} from './dateFormat.pipe';
import {PrettyBytesPipe} from "./prettyBytes.pipe";
import {SubPipe} from "./sub.pipe";


@NgModule({
  imports: [],
  exports: [DateFormatPipe, PrettyBytesPipe, SubPipe],
  declarations: [DateFormatPipe, PrettyBytesPipe, SubPipe],
  providers: [],
})
export class PipeModule {
}
