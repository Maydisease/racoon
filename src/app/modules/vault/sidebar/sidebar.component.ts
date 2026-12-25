import {ChangeDetectorRef, Component, OnDestroy, OnInit} from '@angular/core';
import {Subscription} from 'rxjs';
import {VaultCategory, VaultService} from "../vault.service";
import {SidebarLayoutService} from "../../../share/services/sidebar-layout.service";
import {TranslationKey} from "../../../share/i18n";

interface CategoryEntry {
  kind: VaultCategory;
  labelKey: TranslationKey;
  icon: string;
}

@Component({
  selector: 'vault-sidebar',
  templateUrl: 'sidebar.component.html',
  styleUrls: ['./sidebar.component.scss']
})
export class VaultSidebarComponent implements OnInit, OnDestroy {

  public readonly categories: CategoryEntry[] = [
    {kind: 'all', labelKey: 'vault.category.all', icon: 'grid'},
    {kind: 'favorites', labelKey: 'vault.category.favorites', icon: 'star'},
    {kind: 'totp', labelKey: 'vault.category.totp', icon: 'smartphone'},
    {kind: 'trash', labelKey: 'vault.category.trash', icon: 'trash'},
  ];

  private sidebarSub?: Subscription;
  public readonly initialSidebarWidth: string;

  constructor(
    public vault: VaultService,
    public sidebarLayout: SidebarLayoutService,
    private cdr: ChangeDetectorRef,
  ) {
    this.initialSidebarWidth = `${this.sidebarLayout.getWidth('vault')}px`;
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
