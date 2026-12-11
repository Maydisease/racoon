import {
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  ViewContainerRef,
} from '@angular/core';
import {Subscription} from 'rxjs';
import {WhiteboardNode, WhiteboardNotePreviewRequest, WhiteboardPdfOpenRequest} from '../whiteboard.types';
import {getWidgetDefinition} from '../whiteboard-widget.registry';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-widget-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-template #container></ng-template>`,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
  `],
})
export class WhiteboardWidgetHostComponent implements OnChanges, OnDestroy {
  @Input() node!: WhiteboardNode;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Record<string, any>>();
  @Output() editingChange = new EventEmitter<boolean>();
  @Output() previewImage = new EventEmitter<{assetId: string; url: string; name: string}>();
  @Output() openNote = new EventEmitter<{noteId: number; noteHash: string}>();
  @Output() openNoteDrawer = new EventEmitter<WhiteboardNotePreviewRequest>();
  @Output() pickNote = new EventEmitter<string>();
  @Output() openPdfReader = new EventEmitter<WhiteboardPdfOpenRequest>();

  @ViewChild('container', {read: ViewContainerRef, static: true})
  container!: ViewContainerRef;

  private compRef: ComponentRef<WhiteboardWidgetComponent> | null = null;
  private mountedType = '';
  private subs: Subscription[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.node) {
      return;
    }
    if (!this.compRef || this.mountedType !== this.node.type) {
      this.mountComponent();
    } else {
      this.syncInputs(changes);
    }
  }

  ngOnDestroy(): void {
    this.destroyComponent();
  }

  private mountComponent(): void {
    this.destroyComponent();
    const def = getWidgetDefinition(this.node.type);
    if (!def) {
      return;
    }
    this.mountedType = this.node.type;
    this.compRef = this.container.createComponent(def.component);
    this.compRef.setInput('node', this.node);
    this.compRef.setInput('selected', this.selected);
    this.compRef.setInput('editing', this.editing);

    const inst = this.compRef.instance;
    this.subs.push(
      inst.dataChange.subscribe((patch) => this.dataChange.emit(patch)),
      inst.editingChange.subscribe((v) => this.editingChange.emit(v)),
    );
    if (inst.previewImage) {
      this.subs.push(inst.previewImage.subscribe((payload) => this.previewImage.emit(payload)));
    }
    if (inst.openNote) {
      this.subs.push(inst.openNote.subscribe((payload) => this.openNote.emit(payload)));
    }
    if (inst.openNoteDrawer) {
      this.subs.push(inst.openNoteDrawer.subscribe((req) => this.openNoteDrawer.emit(req)));
    }
    if (inst.pickNote) {
      this.subs.push(inst.pickNote.subscribe((nodeId) => this.pickNote.emit(nodeId)));
    }
    if (inst.openPdfReader) {
      this.subs.push(inst.openPdfReader.subscribe((req) => this.openPdfReader.emit(req)));
    }
    this.compRef.changeDetectorRef.detectChanges();
  }

  private syncInputs(changes: SimpleChanges): void {
    if (!this.compRef) {
      return;
    }
    if (changes['node']) {
      this.compRef.setInput('node', this.node);
    }
    if (changes['selected']) {
      this.compRef.setInput('selected', this.selected);
    }
    if (changes['editing']) {
      this.compRef.setInput('editing', this.editing);
    }
    this.compRef.changeDetectorRef.markForCheck();
  }

  private destroyComponent(): void {
    for (const s of this.subs) {
      s.unsubscribe();
    }
    this.subs = [];
    if (this.compRef) {
      this.compRef.destroy();
      this.compRef = null;
    }
    this.container?.clear();
    this.mountedType = '';
  }
}
