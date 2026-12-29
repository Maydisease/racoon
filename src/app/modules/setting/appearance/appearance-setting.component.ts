import {Component, inject} from '@angular/core';
import {ThemeService} from '../../../share/theme/theme.service';
import {I18nService} from '../../../share/i18n';

@Component({
  selector: 'appearance-setting',
  templateUrl: './appearance-setting.component.html',
  styleUrls: ['./appearance-setting.component.scss'],
})
export class AppearanceSettingComponent {
  readonly theme = inject(ThemeService);
  readonly i18n = inject(I18nService);

  readonly groups = [
    {key: 'light', labelKey: 'setting.appearance.groupLight'},
    {key: 'dark', labelKey: 'setting.appearance.groupDark'},
    {key: 'system', labelKey: 'setting.appearance.groupSystem'},
  ] as const;
}
