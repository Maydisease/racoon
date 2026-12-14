import {Component, EventEmitter, OnInit, Output} from '@angular/core';
import {db, FileItem} from "../../../share/services/db.service";
import {MenuDataItem} from "../../../share/components/contextMenu/contextMenu.component";
import {EditorService} from "../../../share/services/editor.service";
import {ImagePanelMangeService} from "./imagePanelMange.service";
import {debounceTime} from "rxjs";
import {BUTTON_SIZE} from "../../../share/components/button/button.component";
import {CONTENT_MODE, NoteService} from "../note.service";

@Component({
  selector: 'image-panel-mange-component',
  templateUrl: 'imagePanelMange.component.html',
  styleUrls: ['./imagePanelMange.component.scss']
})

export class ImagePanelMangeComponent implements OnInit {

  @Output('closeEvent') closeEvent = new EventEmitter();

  public fileList: FileItem[] = [];
  public selectedItem: FileItem | null = null;

  get contextMenuConfig(): MenuDataItem[] {
    const menus: MenuDataItem[] = [
      {
        label: 'Insert To Note',
        action: '',
        iconName: 'plus',
        disabled: !this.isContentEdit,
        handle: () => {
          if (this.selectedItem) {
            this.insertHandle(this.selectedItem)
          }
        }
      },
      {
        label: 'Delete Image',
        action: '',
        disabled: false,
        iconName: 'delete',
        handle: () => {
          this.deleteHandle();
        }
      }
    ];

    return menus
  }

  constructor(
    public editorService: EditorService,
    public noteService: NoteService,
    public imagePanelMangeService: ImagePanelMangeService,
  ) {
  }

  async ngOnInit() {
    this.getFileList();
    this.imagePanelMangeService.fileAddEvent.pipe(
      debounceTime(300)
    ).subscribe(() => {
      this.getFileList();
    })
  }

  getFileList() {
    db.createTable(async () => {
      const response = await db.getAll('file');
      this.fileList = response.map((item) => {
        item.url = URL.createObjectURL(item.data);
        return item
      }).sort((aItem, bItem) => {
        return bItem.createDate - aItem.createDate
      });
    })
  }

  get isContentEdit() {
    return this.noteService.isEditableMode()
  }

  async deleteHandle(id = this.selectedItem?.id) {

    if (!id) {
      return;
    }

    db.delete('file', id, true).then(() => {
      this.getFileList();
    })
  }

  insertHandle(file: FileItem) {
    let hash = file.hash;
    this.editorService.insertImage(hash, file.name);
  }

  menuPanelCloseEventHandle() {
    setTimeout(() => {
      this.selectedItem = null;
    })
  }

  contextMenuHandle(selectedItem: FileItem) {
    setTimeout(() => {
      this.selectedItem = selectedItem;
    }, 60)

  }

  uploadFileHandle(files: FileList) {
    this.imagePanelMangeService.uploadFileHandle(files);
  }

  manualUploadHandle($event: Event) {
    const input = $event.target as HTMLInputElement;
    const files = input.files;
    if (files?.length) {
      this.uploadFileHandle(files);
    }
    input.value = '';
  }

  dragstartHandle(item: FileItem, ev: DragEvent,) {
    ev.dataTransfer?.setData('txt', JSON.stringify({name: item.name, hash: item.hash}))
  }

  protected readonly BUTTON_SIZE = BUTTON_SIZE;
}
