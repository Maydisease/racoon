import {Component, ElementRef, EventEmitter, HostListener, OnInit, Output, Renderer2, ViewChild} from '@angular/core';

@Component({
  selector: 'file-drop',
  templateUrl: 'fileDrop.component.html',
  styleUrls: ['./fileDrop.component.scss']
})

export class FileDropComponent implements OnInit {

  @ViewChild('fileDropElementRef') fileDropElementRef?: ElementRef<HTMLElement>

  @Output('uploadFileEvent') uploadFileEvent = new EventEmitter<FileList>();

  private dragDepth = 0;

  constructor(public elementRef: ElementRef, public r2: Renderer2) {
  }

  ngOnInit() {
  }

  private setActive(active: boolean) {
    const el = this.fileDropElementRef?.nativeElement;
    if (!el) return;
    if (active) {
      this.r2.addClass(el, 'active');
    } else {
      this.r2.removeClass(el, 'active');
    }
  }

  @HostListener('dragenter', ['$event']) onDragEnter(evt: DragEvent) {
    if (!evt.dataTransfer?.types?.includes('Files')) return;
    evt.preventDefault();
    evt.stopPropagation();
    this.dragDepth++;
    this.setActive(true);
  }

  @HostListener('dragover', ['$event']) onDragOver(evt: DragEvent) {
    if (!evt.dataTransfer?.types?.includes('Files')) return;
    evt.preventDefault();
    evt.stopPropagation();
    if (evt.dataTransfer) {
      evt.dataTransfer.dropEffect = 'copy';
    }
    this.setActive(true);
  }

  @HostListener('dragleave', ['$event']) onDragLeave(evt: DragEvent) {
    evt.preventDefault();
    evt.stopPropagation();
    if (this.dragDepth > 0) this.dragDepth--;
    const host = this.elementRef.nativeElement as HTMLElement | null;
    const related = evt.relatedTarget as Node | null;
    if (this.dragDepth <= 0 || !related || (host && !host.contains(related))) {
      this.dragDepth = 0;
      this.setActive(false);
    }
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  onWindowDragReset() {
    this.dragDepth = 0;
    this.setActive(false);
  }

  handleFiles(files: FileList) {
    this.uploadFileEvent.emit(files);
  }

  @HostListener('drop', ['$event']) onDrop(evt: DragEvent) {
    evt.preventDefault();
    evt.stopPropagation();
    this.dragDepth = 0;
    this.setActive(false);

    const files = evt.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFiles(files);
    }
  }
}
