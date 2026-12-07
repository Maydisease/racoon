import {Component} from '@angular/core';
import {VaultCategory, VaultService} from "../vault.service";

interface CategoryEntry {
  kind: VaultCategory;
  label: string;
  icon: string;
}

@Component({
  selector: 'vault-sidebar',
  templateUrl: 'sidebar.component.html',
  styleUrls: ['./sidebar.component.scss']
})
export class VaultSidebarComponent {

  public readonly categories: CategoryEntry[] = [
    {kind: 'all', label: '全部条目', icon: 'grid'},
    {kind: 'favorites', label: '收藏', icon: 'star'},
    {kind: 'totp', label: '两步验证', icon: 'smartphone'},
    {kind: 'trash', label: '回收站', icon: 'trash'},
  ];

  constructor(public vault: VaultService) {
  }

  isCategoryActive(kind: VaultCategory): boolean {
    return this.vault.view === 'items' && this.vault.filter.kind === kind;
  }

  isTagActive(tag: string): boolean {
    const filter = this.vault.filter;
    return this.vault.view === 'items' && filter.kind === 'tag' && filter.tag === tag;
  }
}
