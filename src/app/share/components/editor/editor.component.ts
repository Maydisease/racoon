import {Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild} from '@angular/core';
import type * as monaco from "monaco-editor";
import {listen, TauriEvent, UnlistenFn} from "@tauri-apps/api/event";
import {loadMonaco} from "../../utils/monaco-loader";

type IModelContentChangedEvent = monaco.editor.IModelContentChangedEvent;
type IStandaloneDiffEditor = monaco.editor.IStandaloneDiffEditor;
type EditorInst = monaco.editor.IStandaloneCodeEditor;
type IStandaloneEditorConstructionOptions = monaco.editor.IStandaloneEditorConstructionOptions;


export enum EASY_EDITOR_USE_STATE {
  INIT,
  FAIL,
  SUCCESS
}

@Component({
  selector: 'easy-editor',
  templateUrl: 'editor.component.html',
  styleUrls: ['./editor.component.scss']
})

export class EditorComponent implements OnInit, OnDestroy {

  @Input('content') content = '';
  @Input('language') language = '';
  @Input('height') height = 0;
  @Input('autoHeight') autoHeight = false;
  @Input('isDiffMode') isDiffMode = false;
  @Output('change') change = new EventEmitter<IModelContentChangedEvent>();
  @ViewChild('editorContainer', {static: true}) editorContainer?: ElementRef<HTMLElement>;

  public editor: EditorInst | IStandaloneDiffEditor | undefined;
  public unListenRef: UnlistenFn | undefined;
  public readyPromise: Promise<void> = Promise.resolve();
  private destroyed = false;

  public tips = "";
  public isFocus = false;
  public useState = EASY_EDITOR_USE_STATE.INIT

  constructor() {
  }

  timer: any = null;

  updateUseState(state: EASY_EDITOR_USE_STATE, tips = "", time = 3000) {
    this.useState = state;
    this.tips = tips;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.useState = EASY_EDITOR_USE_STATE.INIT;
      this.tips = "";
    }, time)
  }

  update(content: string) {
    console.log('this.editor:', this);
    if (this.editor && !this.isDiffMode) {
      const model = (this.editor as EditorInst).getModel();
      if(model){
        console.log('update model: ', content)
        model.setValue(content);
      }

    }
  }

  get() {
    let content = "";
    if (this.editor) {
      content = (this.editor as EditorInst)?.getValue() || "";
    }

    return content;
  }

  resizeEditorLayout() {
    requestAnimationFrame(() => {
      this.editor && this.editor.layout();
    })
  }


  ngOnInit() {
    this.readyPromise = this.initMonacoEditor();
  }

  private async initMonacoEditor() {
    if (!this.editorContainer) {
      return;
    }

    const monaco = await loadMonaco();
    if (this.destroyed || !this.editorContainer) {
      return;
    }

    (monaco.languages as any).typescript?.typescriptDefaults?.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: true
    });

    (monaco.languages as any).typescript?.javascriptDefaults?.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: true,
    });

    (monaco.languages as any).css?.scssDefaults?.setOptions({
      validate: false
    });

    (monaco.languages as any).css?.lessDefaults?.setOptions({
      validate: false
    });

    monaco.editor.defineTheme('easyEditorTheme', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#21242B',
        'editorGutter.background': '#21242B',
        'editor.lineHighlightBackground': '#2B303B66',
        'editor.lineHighlightBorder': '#00000000',
        'editorLineNumber.foreground': '#5B677D',
        'editorLineNumber.activeForeground': '#A5B6D2',
        'editor.selectionBackground': '#3B82F644',
        'editor.inactiveSelectionBackground': '#3B82F626',
        'scrollbarSlider.background': '#94A3B826',
        'scrollbarSlider.hoverBackground': '#94A3B848',
        'scrollbarSlider.activeBackground': '#94A3B86B',
        'scrollbar.shadow': '#00000000',
        'editorWidget.background': '#262A33',
        'editorWidget.border': '#FFFFFF18',
        'diffEditor.insertedTextBackground': '#22C55E22',
        'diffEditor.removedTextBackground': '#F43F5E24',
      }
    });

    const options: IStandaloneEditorConstructionOptions = {
      value: this.content,
      theme: 'easyEditorTheme',
      dragAndDrop: true,
      automaticLayout: true,
      wordWrap: "on",
      minimap: {enabled: false},
      overviewRulerLanes: 0,
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      renderLineHighlight: 'line',
      scrollbar: {
        verticalScrollbarSize: 8,
        horizontalScrollbarSize: 8,
        useShadows: false,
      },
      dropIntoEditor: {
        enabled: true
      },
      padding: {
        top: 10,
        bottom: 10,
      },
      fontSize: 13.5,
      unicodeHighlight: {
        ambiguousCharacters: false,
      },
    };

    if (this.language) {
      options.language = this.language;
    }

    let editor;

    if (!this.isDiffMode) {
      editor = monaco.editor.create(this.editorContainer.nativeElement, options);
      this.editor = editor;
      this.editor.onDidChangeModelContent((mode) => {
        this.change.emit(mode);
      });

      this.editor.onDidFocusEditorText(() => {
        this.isFocus = true;
      });

      this.editor.onDidBlurEditorText(() => {
        this.isFocus = false;
      });
    }

    if (this.isDiffMode) {
      editor = monaco.editor.createDiffEditor(this.editorContainer.nativeElement, {
        ...options,
        originalEditable: true,
      });
      this.editor = editor;
    }

    if (!this.editor) {
      return;
    }

    this.unListenRef = await listen(TauriEvent.WINDOW_RESIZED, () => {
      this.resizeEditorLayout();
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    if (this.unListenRef) {
      this.unListenRef();
    }
    this.editor?.dispose();
  }

  protected readonly EASY_EDITOR_USE_STATE = EASY_EDITOR_USE_STATE;
}
