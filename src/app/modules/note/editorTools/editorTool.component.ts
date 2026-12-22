import {Component, OnInit} from '@angular/core';
import {CONTENT_MODE, NoteService} from "../note.service";
import {EditorService} from "../../../share/services/editor.service";
import {AppService, MODULE_BAR_STATUS} from "../../../app.service";
import {LIST_BAR_STATUS, ListBarService} from "../listBar/listBar.service";
import {SHORTCUT_CONF_ENUM, ShortcutService} from "../../../configs/shortcut.config";

interface Config {
  iconName: string;
  handle: () => void;
  tooltipKey: string;
}

@Component({
  selector: 'editor-tool',
  templateUrl: 'editorTool.component.html',
  styleUrls: ['./editorTool.component.scss']
})

export class EditorToolComponent implements OnInit {

  get isFullscreen(): boolean {
    return this.noteService.isZenMode;
  }

  fullscreenHandle() {
    this.noteService.toggleZenMode();
  }

  public SHORTCUT_CONF = this.shortcutService.SHORTCUT_CONF;

  constructor(
    public shortcutService: ShortcutService,
    public noteService: NoteService,
    public editorService: EditorService,
    public listBarService: ListBarService,
    public appService: AppService,
  ) {
  }

  public configList: Config[] = [
    {
      iconName: "edit-tool-link",
      handle: this.editorService.insertLinkText.bind(this.editorService),
      tooltipKey: 'note.shortcut.NOTE.EDIT.INSERT_LINK',
    },
    {
      iconName: "edit-tool-italic",
      handle: this.editorService.insertItalicText.bind(this.editorService),
      tooltipKey: 'note.shortcut.NOTE.EDIT.INSERT_ITALIC_TEXT',
    },
    {
      iconName: "edit-tool-underline",
      handle: this.editorService.insertStrikethroughText.bind(this.editorService),
      tooltipKey: 'note.shortcut.NOTE.EDIT.INSERT_STRIKETHROUGH_TEXT',
    },
    {
      iconName: "edit-tool-bold",
      handle: this.editorService.insertBoldText.bind(this.editorService),
      tooltipKey: 'note.shortcut.NOTE.EDIT.INSERT_BOLD_TEXT',
    },
    {
      iconName: "edit-tool-table",
      handle: this.editorService.insertTable.bind(this.editorService),
      tooltipKey: 'note.shortcut.NOTE.EDIT.INSERT_TABLE',
    }
  ]

  ngOnInit() {

  }

  protected readonly CONTENT_MODE = CONTENT_MODE;
  protected readonly SHORTCUT_CONF_ENUM = SHORTCUT_CONF_ENUM;
}
