export type Editor = { destroyEditor(): void };
type EditorConfig = Record<string, unknown>;
declare global { interface Window { DocsAPI?: { DocEditor: new (id: string, config: EditorConfig) => Editor } } }
let scriptPromise: Promise<void> | null = null;
export function loadOfficeScript(url: string) {
  if (window.DocsAPI) return Promise.resolve();
  if (!scriptPromise) scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script'); script.src = url; script.async = true; script.referrerPolicy = 'no-referrer';
    const timer = setTimeout(() => { script.remove(); scriptPromise = null; reject(Error()); }, 20000);
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => { clearTimeout(timer); script.remove(); scriptPromise = null; reject(Error()); };
    document.head.appendChild(script);
  });
  return scriptPromise;
}
