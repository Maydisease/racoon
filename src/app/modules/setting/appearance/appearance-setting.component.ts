import {Component, inject} from '@angular/core';
import {ThemeService, themes} from '../../../share/theme/theme.service';

@Component({
  selector: 'appearance-setting',
  templateUrl: './appearance-setting.component.html',
  styleUrls: ['./appearance-setting.component.scss'],
})
export class AppearanceSettingComponent {
  readonly theme = inject(ThemeService);
  readonly choices = [...themes, {id: 'system', label: '跟随系统'}] as const;
  readonly effects = [
    {key: 'glass', title: '液态玻璃', detail: '为按钮和面板添加折射高光与层次阴影'},
    {key: 'spotlight', title: '鼠标追光', detail: '让玻璃边缘随指针移动而亮起'},
    {key: 'reduceMotion', title: '减少动态效果', detail: '缩短界面过渡，减少循环动画'},
  ] as const;

  toggle(key: typeof this.effects[number]['key']) {
    void this.theme.change({[key]: !this.theme.preferences()[key]});
  }
}
