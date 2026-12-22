import {AfterViewInit, Component, ElementRef, Input, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {ItemInput, toVaultError} from "../vault.api";
import {VaultService} from "../vault.service";
import {avatarHue, avatarInitial, StrengthProbe} from "../vault.util";
import {I18nService} from "../../../share/i18n";

@Component({
  selector: 'vault-editor',
  templateUrl: 'editor.component.html',
  styleUrls: ['./editor.component.scss']
})
export class VaultEditorComponent implements OnInit, AfterViewInit, OnDestroy {

  @Input({required: true}) item!: ItemInput;
  @ViewChild('titleRef', {static: true}) titleRef!: ElementRef<HTMLInputElement>;

  public busy = false;
  public error = '';
  public generatorOpen = false;
  public tagDraft = '';
  public strength = new StrengthProbe();

  constructor(public vault: VaultService, private i18n: I18nService) {
  }

  ngOnInit() {
    if (!this.item.urls.length) {
      this.item.urls = [''];
    }
    this.strength.update(this.item.password);
  }

  get hue(): number {
    return avatarHue(this.item.title.trim());
  }

  get initial(): string {
    return avatarInitial(this.item.title);
  }

  ngAfterViewInit() {
    if (!this.item.id) {
      setTimeout(() => this.titleRef.nativeElement.focus());
    }
  }

  ngOnDestroy() {
    this.strength.cancel();
  }

  setPassword(value: string) {
    this.item.password = value;
    this.strength.update(value);
  }

  usePassword(value: string) {
    this.setPassword(value);
    this.generatorOpen = false;
  }

  addUrl() {
    this.item.urls.push('');
  }

  removeUrl(index: number) {
    this.item.urls.splice(index, 1);
    if (!this.item.urls.length) {
      this.item.urls = [''];
    }
  }

  addField(hidden: boolean) {
    this.item.fields.push({label: '', value: '', hidden});
  }

  removeField(index: number) {
    this.item.fields.splice(index, 1);
  }

  commitTags() {
    const existing = new Set(this.item.tags);
    this.tagDraft.split(/[,，\s]+/).map((tag) => tag.trim()).filter((tag) => tag && !existing.has(tag)).forEach((tag) => {
      existing.add(tag);
      this.item.tags.push(tag);
    });
    this.tagDraft = '';
  }

  commitTagsOnEnter(event: Event) {
    const keyboardEvent = event as KeyboardEvent;
    if (!keyboardEvent.isComposing && keyboardEvent.keyCode !== 229) {
      this.commitTags();
    }
  }

  removeTag(index: number) {
    this.item.tags.splice(index, 1);
  }

  removeLastTag() {
    if (!this.tagDraft && this.item.tags.length) {
      this.item.tags.pop();
    }
  }

  async save() {
    if (this.busy) {
      return;
    }
    if (!this.item.title.trim()) {
      this.error = this.i18n.t('vault.editor.titleRequired');
      return;
    }
    this.commitTags();
    this.busy = true;
    this.error = '';
    try {
      await this.vault.saveItem(this.item);
    } catch (err) {
      const error = toVaultError(err);
      if (error.code === 'locked') {
        this.vault.fail(error);
      } else {
        this.error = error.message;
      }
    } finally {
      this.busy = false;
    }
  }
}
