import {Component, ElementRef, EventEmitter, HostListener, OnInit, Output, Renderer2, ViewChild} from '@angular/core';

@Component({
  selector: 'file-drop',
  templateUrl: 'fileDrop.component.html',
  styleUrls: ['./fileDrop.component.scss']
})

export class FileDropComponent implements OnInit {

  @ViewChild('fileDropElementRef') fileDropElementRef?: ElementRef<HTMLElement>

  @Output('uploadFileEvent') uploadFileEvent = new EventEmitter<FileList>();

  constructor(public elementRef: ElementRef, public r2: Renderer2) {
  }

  ngOnInit() {
  }

  @HostListener('dragover', ['$event']) onDragOver(evt: Event) {
    evt.preventDefault();
    evt.stopPropagation();
    const element = evt.target as HTMLElement;
    if (this.fileDropElementRef?.nativeElement) {
      const isDropSelf = !!element.closest('.easy-component-file-drop');
      if (isDropSelf) {
        this.r2.addClass(this.fileDropElementRef?.nativeElement, 'active');
      }
    }
    return;
  }

  @HostListener('dragleave', ['$event']) onDragLeave(evt: Event) {
    evt.preventDefault();
    evt.stopPropagation();
    // 可以移除拖入时添加的样式变化
    const element = evt.target as HTMLElement;
    if (this.fileDropElementRef?.nativeElement) {
      const isDropSelf = !!element.closest('.easy-component-file-drop');
      if (isDropSelf) {
        this.r2.removeClass(this.fileDropElementRef?.nativeElement, 'active');
      }
    }
    return;
  }

  handleFiles(files: FileList) {
    this.uploadFileEvent.emit(files);
  }

  @HostListener('drop', ['$event']) onDrop(evt: DragEvent) {
    evt.preventDefault();
    evt.stopPropagation();
    this.r2.removeClass(this.fileDropElementRef?.nativeElement, 'active');

    const files = evt.dataTransfer!.files;
    if (files.length > 0) {
      this.handleFiles(files);
    }
  }
}
