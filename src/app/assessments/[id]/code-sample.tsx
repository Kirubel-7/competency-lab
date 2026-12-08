import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import python from "highlight.js/lib/languages/python";
import typescript from "highlight.js/lib/languages/typescript";

hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("python", python);
hljs.registerLanguage("typescript", typescript);

const languages = new Map([["javascript", "JavaScript"], ["python", "Python"], ["typescript", "TypeScript"]]);

export default function CodeSample({ code, packageId }: { code: string; packageId: string }) {
  const language = packageId.toLowerCase();
  const label = languages.get(language);
  // Highlight.js escapes the source before wrapping tokens in span elements.
  const highlighted = label ? hljs.highlight(code, { language, ignoreIllegals: true }).value : null;
  const tokenColors = "[&_.hljs-keyword]:text-accent [&_.hljs-literal]:text-accent [&_.hljs-built_in]:text-accent [&_.hljs-title]:text-success [&_.hljs-string]:text-success [&_.hljs-number]:text-warning [&_.hljs-comment]:text-muted [&_.hljs-type]:text-[#89b0c9]";

  return (
    <section aria-label="Question code" className="min-w-0 overflow-hidden rounded-lg border border-outline bg-sidebar">
      <header className="flex items-center justify-between gap-2 border-b border-outline bg-panel px-4 py-1 font-mono text-mono-sm text-muted">
        <span>Code sample</span>
        {label && <span>{label}</span>}
      </header>
      <pre tabIndex={0} className={`overflow-x-auto p-4 font-mono text-mono-md leading-relaxed focus-visible:outline-offset-[-3px] [scrollbar-width:thin] [scrollbar-color:var(--color-control-outline)_transparent] ${tokenColors}`}>
        {highlighted === null ? <code>{code}</code> : <code dangerouslySetInnerHTML={{ __html: highlighted }} />}
      </pre>
    </section>
  );
}
