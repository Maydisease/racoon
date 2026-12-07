export type MonacoNamespace = typeof import('monaco-editor');

let monacoPromise: Promise<MonacoNamespace> | null = null;
let menuCleared = false;

export function loadMonaco(): Promise<MonacoNamespace> {
  if (!monacoPromise) {
    monacoPromise = Promise.all([
      import(/* webpackChunkName: "monaco" */ 'monaco-editor'),
      // @ts-ignore Internal Monaco ESM module has no ambient .d.ts declaration
      import(/* webpackChunkName: "monaco" */ 'monaco-editor/esm/vs/platform/actions/common/actions').catch(() => null),
    ]).then(([monacoMod, actionsMod]: [MonacoNamespace, any]) => {
      if (!menuCleared) {
        menuCleared = true;
        try {
          actionsMod?.MenuRegistry?._menuItems?.clear?.();
        } catch {
          // ignore if internal API shape changes
        }
      }
      return monacoMod;
    });
  }
  return monacoPromise;
}
