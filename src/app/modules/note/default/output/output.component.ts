import {Component, OnInit} from '@angular/core';
import {Invoke} from "../../../../share/services/invokeInterface.service";
import {OutputBackupPayload, OutputService} from "../../../../share/services/output.service";
import {SmallList} from "../../../../share/components/smallList/smallList.component";
import {PrettyBytesPipe} from "../../../../share/pipes/prettyBytes.pipe";
import {DateFormatPipe} from "../../../../share/pipes/dateFormat.pipe";
import {I18nService} from "../../../../share/i18n";


interface SystemInfo {
  paths?: {
    path_data_output: string;
  },

  [key: string]: any;
}

interface FileListItem {
  filename: string;
  size: string;
  time?: string;
}

@Component({
  selector: 'app-output',
  templateUrl: 'output.component.html',
  styleUrls: ['./output.component.scss']
})
export class OutputComponent implements OnInit {

  public systemInfo: SystemInfo = {};

  public dataSource: FileListItem[] = []

  get columns(): SmallList.ColumnItem[] {
    return [
      {dataIndex: 'filename', title: this.i18n.t('note.output.colFilename')},
      {dataIndex: 'time', title: this.i18n.t('note.output.colTime')},
      {dataIndex: 'size', title: this.i18n.t('note.output.colSize')},
    ];
  }

  get actions(): SmallList.ActionItem<FileListItem>[] {
    return [
      {
        label: this.i18n.t('note.output.actionUse'),
        secTip: this.i18n.t('note.output.confirmRestore'),
        handle: (record) => {
          this.importBackup(record.filename);
        },
      },
      {
        label: this.i18n.t('common.delete'),
        icon: "delete",
        secTip: this.i18n.t('note.output.confirmDelete'),
        handle: (record) => {
          this.deleteBackup(record.filename);
        }
      }
    ];
  }

  constructor(
    public outputService: OutputService,
    private i18n: I18nService,
  ) {
  }

  deleteBackup(filename: string) {
    Invoke.send<any, OutputBackupPayload>('backup_delete_ctrl', {
      filename
    }).then(async ([err, response]) => {
      this.getBackupFileList();
    });
  }

  importBackup(filename: string) {
    Invoke.send<any, OutputBackupPayload>('import_data_ctrl', {
      filename
    }).then(async ([err, response]) => {

      await this.outputService.importBackupNoteToDB(response.data.note);
      await this.outputService.importBackupFileToDB(response.data.file);
      this.getBackupFileList();

    });
  }

  getBackupFileList() {
    Invoke.send<any, FileListItem[]>('output_dir_list_ctrl', {}).then((response) => {
      const [err, fileList] = response;
      this.dataSource = fileList.map((item) => {
        item.size = `${new PrettyBytesPipe().transform(Number(item.size))} (${item.size})`;
        item.time = new DateFormatPipe().transform(Number(item.time));
        return item;
      });
    });
  }

  async exportHandle() {
    await this.outputService.export();
    this.getBackupFileList();
  }

  ngOnInit() {
    Invoke.send<any, SystemInfo>('get_system_info_ctrl', {}).then((response) => {
      const [err, systemInfo] = response;
      this.systemInfo = systemInfo;
    });
    this.getBackupFileList();
  }
}
