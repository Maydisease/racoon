import {
  ChangeDetectionStrategy, Component, computed, ElementRef, EventEmitter, HostListener,
  inject, input, Output, signal, TemplateRef, ViewChild,
} from '@angular/core';
import {environment} from '../../../environments/environment';
import {I18nService, TranslationKey, TPipe} from '../../share/i18n';
import {LOCALE_DICTS} from '../../share/i18n/locales';
import {ThemeService} from '../../share/theme/theme.service';
import {ThemeSettingIconComponent} from '../../share/theme/icons/theme-setting-icon.component';
import {SETTING_FEATURES} from './setting-features';
import type {SettingItemKey, SettingModuleGroup} from './setting.component';

export interface SettingDestination {
  item: SettingItemKey;
  key: TranslationKey;
  themeId?: string;
}

interface TreeRow {
  id: string;
  level: number;
  title: string;
  item?: SettingItemKey;
  key?: TranslationKey;
  expanded?: boolean;
  parent?: string;
}

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[\s\-_/·]+/g, '');
}

function labels(key: string): string[] {
  return Object.values(LOCALE_DICTS).map(dict => normalize(dict[key]));
}

@Component({
  standalone: true,
  selector: 'app-setting-search',
  imports: [TPipe, ThemeSettingIconComponent],
  templateUrl: './setting-search.component.html',
  styleUrls: ['./setting-search.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingSearchComponent {
  readonly groups = input.required<SettingModuleGroup[]>();
  readonly touchId = input.required<boolean>();
  readonly touchIdFill = input.required<boolean>();
  @Output() readonly locate = new EventEmitter<SettingDestination>();
  @Output() readonly openPage = new EventEmitter<SettingItemKey>();
  @ViewChild('field') private field!: ElementRef<HTMLInputElement>;
  @ViewChild('tree', {static: true}) tree!: TemplateRef<unknown>;
  @ViewChild('list') private list?: ElementRef<HTMLElement>;

  readonly theme = inject(ThemeService);
  private readonly i18n = inject(I18nService);
  readonly query = signal('');
  readonly open = computed(() => !!this.query().trim());
  private readonly collapsed = signal(new Set<string>());
  readonly cursor = signal('');
  readonly selected = signal('');

  private readonly themeNames = computed(() => this.theme.registry.choices.map(choice => ({
    id: choice.id,
    names: [normalize(choice.id), ...labels(choice.labelKey), ...choice.searchNames.map(normalize)],
  })));

  private readonly index = computed(() => this.groups().map(group => ({
    id: group.key, title: this.i18n.t(group.labelKey), names: labels(group.labelKey),
    pages: group.items.map(item => ({
      id: item.key, title: this.i18n.t(item.labelKey), names: labels(item.labelKey),
      features: SETTING_FEATURES[item.key].flatMap(([key, keywords]) => {
        if (key === 'vault.settings.touchIdTitle' && !this.touchId()) return [];
        if (key === 'vault.settings.requireTouchIdFill' && !this.touchIdFill()) return [];
        if (key === 'vault.settings.devTools' && environment.production) return [];
        return [{
          key, title: this.i18n.t(key),
          names: key === 'setting.appearance.themeHeading'
            ? [...labels(key), ...this.themeNames().flatMap(choice => choice.names)]
            : labels(key),
          aliases: keywords?.split(' ').map(normalize) ?? [],
        }];
      }),
    })),
  })));

  // Parent names can qualify a feature ("白板 热键"), but a parent hit alone
  // must never promote every descendant to a match.
  private readonly matches = computed(() => {
    const terms = this.query().trim().split(/\s+/).map(normalize).filter(Boolean);
    if (!terms.length) return [];
    const includes = (texts: string[], term: string) => texts.some(text => text.includes(term));
    return this.index().flatMap(group => {
      const pages = group.pages.flatMap(page => {
        const parents = [...group.names, ...page.names];
        const pageHit = terms.every(term => includes(parents, term));
        const features = page.features.flatMap(feature => {
          let rank = 0;
          let direct = false;
          for (const term of terms) {
            if (includes(feature.names, term)) {
              direct = true;
              rank += feature.names.includes(term) ? 0 : feature.names.some(n => n.startsWith(term)) ? 1 : 2;
            } else if (includes(feature.aliases, term)) {
              direct = true;
              rank += 3;
            } else if (includes(parents, term)) rank += 4;
            else return [];
          }
          return direct ? [{...feature, rank}] : [];
        }).sort((a, b) => a.rank - b.rank);
        if (!pageHit && !features.length) return [];
        return [{...page, features}];
      });
      return pages.length ? [{...group, pages}] : [];
    });
  });

  // Render and navigate the same visible tree. Collapsed branches have no keyboard stops.
  readonly rows = computed(() => {
    const rows: TreeRow[] = [];
    const closed = this.collapsed();
    for (const group of this.matches()) {
      const duplicate = group.pages.length === 1 && group.pages[0].title === group.title;
      if (!duplicate) {
        rows.push({id: group.id, title: group.title, level: 1, expanded: !closed.has(group.id)});
        if (closed.has(group.id)) continue;
      }
      for (const page of group.pages) {
        const level = duplicate ? 1 : 2;
        const expanded = page.features.length ? !closed.has(page.id) : undefined;
        rows.push({id: page.id, item: page.id, title: page.title, level, expanded,
          parent: duplicate ? undefined : group.id});
        if (!expanded) continue;
        for (const feature of page.features) {
          rows.push({id: feature.key, item: page.id, title: feature.title, level: level + 1,
            parent: page.id, key: feature.key});
        }
      }
    }
    return rows;
  });

  readonly active = computed<TreeRow | undefined>(() => {
    const rows = this.rows();
    return rows.find(row => row.id === this.cursor()) ?? rows.find(row => row.key) ?? rows.find(row => row.item) ?? rows[0];
  });

  readonly pattern = computed(() => {
    const words = this.query().trim().split(/\s+/).filter(Boolean);
    return new RegExp('(' + words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig');
  });

  @HostListener('document:keydown', ['$event'])
  focusShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
        !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'f') return;
    const field = this.field.nativeElement;
    if (!field.getClientRects().length || document.querySelector('[aria-modal="true"]')) return;
    event.preventDefault();
    field.focus();
    field.select();
  }

  search(value: string): void {
    this.query.set(value);
    this.collapsed.set(new Set());
    this.cursor.set('');
    this.selected.set('');
    if (this.list) this.list.nativeElement.scrollTop = 0;
  }

  clear(): void {
    this.search('');
  }

  toggle(row: TreeRow): void {
    const closed = new Set(this.collapsed());
    if (row.expanded) closed.add(row.id);
    else closed.delete(row.id);
    this.collapsed.set(closed);
    this.cursor.set(row.id);
  }

  choose(row: TreeRow): void {
    if (!row.item) return this.toggle(row);
    this.cursor.set(row.id);
    this.selected.set(row.id);
    if (row.key) this.locate.emit({
      item: row.item, key: row.key,
      themeId: row.key === 'setting.appearance.themeHeading' ? this.matchedTheme() : undefined,
    });
    else this.openPage.emit(row.item);
  }

  // A multi-row gallery can exceed the viewport. Only target a card if
  // the query identifies one theme, otherwise reveal the section heading.
  private matchedTheme(): string | undefined {
    const choices = this.themeNames();
    const query = normalize(this.query());
    const exact = choices.find(choice => choice.names.includes(query));
    if (exact) return exact.id;
    const terms = this.query().trim().split(/\s+/).map(normalize).filter(Boolean);
    let candidates = choices;
    for (const term of terms) {
      const hits = choices.filter(choice => choice.names.some(name => name.includes(term)));
      if (hits.length) candidates = candidates.filter(choice => hits.includes(choice));
    }
    return candidates.length === 1 ? candidates[0].id : undefined;
  }

  onKey(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) return;
    const rows = this.rows();
    const active = this.active();
    if (event.key === 'Escape') {
      this.clear();
      this.field.nativeElement.blur();
    } else if (active && event.key === 'Enter') {
      this.choose(active);
    } else if (active && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.moveTo(rows[(rows.indexOf(active) + step + rows.length) % rows.length]);
    } else if (active && this.cursor() && event.key === 'ArrowLeft' && !event.shiftKey && !event.metaKey) {
      if (active.expanded) this.toggle(active);
      else if (active.parent) this.moveTo(rows.find(r => r.id === active.parent)!);
      else return;
    } else if (active && this.cursor() && event.key === 'ArrowRight' && !event.shiftKey && !event.metaKey) {
      if (active.expanded === false) this.toggle(active);
      else if (active.expanded) this.moveTo(rows[rows.indexOf(active) + 1]);
      else return;
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private moveTo(row: TreeRow): void {
    this.cursor.set(row.id);
    document.getElementById('setting-option-' + row.id)?.scrollIntoView({block: 'nearest'});
  }
}
