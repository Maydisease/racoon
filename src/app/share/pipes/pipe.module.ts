import {NgModule} from '@angular/core';
import {DateFormatPipe} from './dateFormat.pipe';
import {PrettyBytesPipe} from "./prettyBytes.pipe";
import {SubPipe} from "./sub.pipe";
import {TPipe} from '../i18n/t.pipe';


@NgModule({
  imports: [TPipe],
  exports: [DateFormatPipe, PrettyBytesPipe, SubPipe, TPipe],
  declarations: [DateFormatPipe, PrettyBytesPipe, SubPipe],
  providers: [],
})
export class PipeModule {
}
