import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {RouterModule, Routes} from '@angular/router';
import {DragDropModule} from '@angular/cdk/drag-drop';
import {CdkContextMenuTrigger} from '@angular/cdk/menu';
import {ShareModule} from '../../share/share.module';
import {LoaderComponent} from '../../share/components/loader/loader.component';
import {BookmarkComponent} from './bookmark.component';
import {BookmarkImportComponent} from './import/bookmark-import.component';

const routes: Routes = [
  {
    path: '',
    component: BookmarkComponent,
  },
];

@NgModule({
  declarations: [BookmarkComponent, BookmarkImportComponent],
  imports: [
    CommonModule,
    FormsModule,
    DragDropModule,
    CdkContextMenuTrigger,
    ShareModule,
    LoaderComponent,
    RouterModule.forChild(routes),
  ],
})
export class BookmarkModule {}
