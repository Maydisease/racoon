import {ChangeDetectorRef, Component, OnDestroy, OnInit} from '@angular/core';
import {Subscription} from 'rxjs';
import {VaultCategory, VaultService} from "../vault.service";
import {SidebarLayoutService} from "../../../share/services/sidebar-layout.service";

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
export class VaultSidebarComponent implements OnInit, OnDestroy {

  public readonly categories: CategoryEntry[] = [
    {kind: 'all', label: '全部条目', icon: 'grid'},
    {kind: 'favorites', label: '收藏', icon: 'star'},
    {kind: 'totp', label: '两步验证', icon: 'smartphone'},
    {kind: 'trash', label: '回收站', icon: 'trash'},
  ];

  private sidebarSub?: Subscription;

  constructor(
    public vault: VaultService,
    public sidebarLayout: SidebarLayoutService,
    private cdr: ChangeDetectorRef,
  ) {
  }

  ngOnInit(): void {
    this.sidebarLayout.setModuleAvailable('vault', true);
    this.sidebarSub = this.sidebarLayout.collapsed$.subscribe(() => {
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.sidebarSub?.unsubscribe();
    this.sidebarLayout.setModuleAvailable('vault', false);
  }

  isCategoryActive(kind: VaultCategory): boolean {
    return this.vault.view === 'items' && this.vault.filter.kind === kind;
  }

  isTagActive(tag: string): boolean {
    const filter = this.vault.filter;
    return this.vault.view === 'items' && filter.kind === 'tag' && filter.tag === tag;
  }
}
