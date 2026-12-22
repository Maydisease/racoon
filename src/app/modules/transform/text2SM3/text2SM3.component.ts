import {Component, ViewChild} from '@angular/core';
import {Invoke} from "../../../share/services/invokeInterface.service";
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {I18nService} from "../../../share/i18n";

@Component({
  selector: 'text-2-sm3',
  templateUrl: './text2SM3.component.html',
  styleUrls: ['./text2SM3.component.scss']
})
export class Text2SM3Component {

  @ViewChild('inputContentEditRef', {static: true}) inputContentEditRef!: EditorComponent;
  @ViewChild('outputContentEditRef', {static: true}) outputContentEditRef!: EditorComponent;

  constructor(private readonly i18n: I18nService) {}

  encrypt() {
    Invoke.send<any, any>(`easy_util_for_hash_sm3_ctrl`, {
      content: this.inputContentEditRef.get() || undefined,
    }).then(async ([err, response]) => {
      if (!err && response.content) {
        this.outputContentEditRef.update(response.content);
        this.outputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.sm3.computeSuccess'));
      }
    });
  }

}
