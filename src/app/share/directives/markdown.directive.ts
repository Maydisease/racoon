import markdownit from 'markdown-it'
import {Directive, ElementRef, Input, OnInit} from '@angular/core';
import {DomSanitizer} from "@angular/platform-browser";
import MarkdownIt from "markdown-it";
//@ts-ignore
import taskLists from 'markdown-it-task-lists';

// 初始化 markdown-it 实例
const md = new MarkdownIt();
// 引入 markdown-it-task-lists 插件
// 使用插件
md.use(taskLists);

@Directive({selector: '[markdown-render]'})
export class MarkdownDirective implements OnInit {

  @Input('markdown-render') markdownContent?: string;

  constructor(
    private sanitizer: DomSanitizer,
    public elementRef: ElementRef
  ) {

  }

  ngOnInit() {
    const element = this.elementRef.nativeElement as HTMLElement;
    if (this.markdownContent) {
      let html = this.render(this.markdownContent);
      const safeHtml = this.sanitizer.bypassSecurityTrustHtml(html);
      element.innerHTML = (safeHtml as any)['changingThisBreaksApplicationSecurity'];
    }
  }

  render(markdownText: string) {
    let html = '';
    if (markdownText) {
      html = md.render(markdownText);
    }
    return html

  }

}
