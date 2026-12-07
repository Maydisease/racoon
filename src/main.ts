import {platformBrowserDynamic} from '@angular/platform-browser-dynamic';
import {AppModule} from './app/app.module';
import {shell, dialog} from '@tauri-apps/api';
import {initStartupTraceObserver, markStartup} from './app/share/utils/startup-trace';

initStartupTraceObserver();
markStartup('fe.main_ts_enter');

// Save a reference to the original ResizeObserver
const OriginalResizeObserver = window.ResizeObserver;

// Create a new ResizeObserver constructor
(window as any).ResizeObserver = function (callback: any) {
  const wrappedCallback = (entries: any, observer: any) => {
    window.requestAnimationFrame(() => {
      callback(entries, observer);
    });
  };

  // Create an instance of the original ResizeObserver
  // with the wrapped callback
  return new OriginalResizeObserver(wrappedCallback);
};

// Copy over static methods, if any
for (let staticMethod in OriginalResizeObserver) {
  if (OriginalResizeObserver.hasOwnProperty(staticMethod)) {
    (window as any).ResizeObserver[staticMethod] = (OriginalResizeObserver as any)[staticMethod];
  }
}

document.addEventListener('click', async (event) => {
  // 获取被点击的元素
  var target = event.target as HTMLElement;

  // 确保它是一个链接
  if (target.tagName === 'A') {
    // 获取链接的 href 属性
    var href = target.getAttribute('href');

    // 判断链接是否是外部链接
    if (href && href.startsWith('http')) {
      // 阻止默认的链接打开行为
      event.preventDefault();
      // 使用 Tauri API 打开链接

      const confirm = await dialog.confirm('Are you sure you want to open this external link?', {title: "Tips"})
      if (confirm) {
        shell.open(href);
      }
    }
  }
});

// 使用platformBrowserDynamic函数启动根模块AppModule
markStartup('fe.bootstrap_start');
platformBrowserDynamic().bootstrapModule(AppModule)
  .then(() => {
    markStartup('fe.bootstrap_done');
  })
  .catch(err => console.error(err));
