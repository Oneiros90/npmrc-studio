import { Fragment, useRef } from "react";

interface RawNpmrcEditorProps {
  value: string;
  onChange: (next: string) => void;
  wordWrap?: boolean;
}

function renderHighlightedValue(val: string) {
  const trimmed = val.trim();
  if (trimmed === "true" || trimmed === "false") {
    return <span className="text-emerald-400 font-medium">{val}</span>;
  }

  const parts = val.split(/(\$\{[A-Za-z0-9_]+\})/g);
  return parts.map((part, idx) => {
    if (/^\$\{[A-Za-z0-9_]+\}$/.test(part)) {
      return (
        <span key={idx} className="text-cyan-300 font-medium">
          {part}
        </span>
      );
    }
    return (
      <span key={idx} className="text-[var(--text-primary)]">
        {part}
      </span>
    );
  });
}

function renderHighlightedLine(line: string) {
  if (line.length === 0) return "\u00A0";

  const trimmed = line.trimStart();
  if (trimmed.startsWith(";") || trimmed.startsWith("#")) {
    if (trimmed.includes("[npmrc-studio]")) {
      return <span className="text-emerald-400/85 italic">{line}</span>;
    }
    return <span className="text-zinc-500 italic">{line}</span>;
  }

  const eqIdx = line.indexOf("=");
  if (eqIdx === -1) {
    return <span className="text-amber-300">{line}</span>;
  }

  const rawKey = line.slice(0, eqIdx);
  const eqChar = "=";
  const rawVal = line.slice(eqIdx + 1);
  const keyTrimmed = rawKey.trim();

  let keyNode: React.ReactNode = (
    <span className="text-amber-300">{rawKey}</span>
  );

  if (keyTrimmed.startsWith("//")) {
    const splitIdx = rawKey.lastIndexOf("/:");
    if (splitIdx !== -1) {
      const hostPart = rawKey.slice(0, splitIdx + 1);
      const colonSub = rawKey.slice(splitIdx + 1);
      const isSecret =
        /:(_password|_authToken|_auth|password|token|otp)$/i.test(colonSub);
      keyNode = (
        <>
          <span className="text-teal-300">{hostPart}</span>
          <span
            className={
              isSecret ? "text-rose-400 font-medium" : "text-amber-300"
            }
          >
            {colonSub}
          </span>
        </>
      );
    } else {
      keyNode = <span className="text-teal-300">{rawKey}</span>;
    }
  } else if (keyTrimmed.startsWith("@")) {
    const colonIdx = rawKey.indexOf(":");
    if (colonIdx !== -1) {
      keyNode = (
        <>
          <span className="text-fuchsia-300 font-medium">
            {rawKey.slice(0, colonIdx)}
          </span>
          <span className="text-amber-300">{rawKey.slice(colonIdx)}</span>
        </>
      );
    }
  } else if (
    /^(_password|_authToken|_auth|password|otp)$/i.test(keyTrimmed)
  ) {
    keyNode = <span className="text-rose-400 font-medium">{rawKey}</span>;
  }

  return (
    <>
      {keyNode}
      <span className="text-zinc-500">{eqChar}</span>
      {renderHighlightedValue(rawVal)}
    </>
  );
}

export function RawNpmrcEditor({
  value,
  onChange,
  wordWrap = false,
}: RawNpmrcEditorProps) {
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lines = value.split(/\r?\n/);

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  if (wordWrap) {
    return (
      <div className="glass-input relative flex-1 overflow-hidden rounded-2xl">
        {/* Static gutter backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-12 border-r border-[var(--glass-border)] bg-black/20"
        />

        {/* Scroll-synced grid where each logical line aligns its line number with wrapped content */}
        <pre
          ref={preRef}
          aria-hidden="true"
          className="font-mono-code pointer-events-none absolute inset-0 m-0 overflow-y-auto overflow-x-hidden py-4 text-xs leading-6"
        >
          {lines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-[3rem_1fr]">
              <span className="select-none pr-2.5 text-right text-faint-theme">
                {idx + 1}
              </span>
              <span className="min-w-0 whitespace-pre-wrap break-all px-4">
                {renderHighlightedLine(line)}
              </span>
            </div>
          ))}
        </pre>

        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          spellCheck={false}
          wrap="soft"
          className="font-mono-code relative z-10 h-full w-full resize-none overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-all bg-transparent py-4 pl-16 pr-4 text-xs leading-6 text-transparent caret-emerald-400 outline-none selection:bg-emerald-500/30"
        />
      </div>
    );
  }

  return (
    <div className="glass-input relative flex flex-1 overflow-hidden rounded-2xl">
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="font-mono-code w-12 shrink-0 select-none overflow-hidden border-r border-[var(--glass-border)] bg-black/20 py-4 pr-2.5 text-right text-xs leading-6 text-faint-theme"
      >
        {lines.map((_, idx) => (
          <div key={idx}>{idx + 1}</div>
        ))}
      </div>

      <div className="relative flex-1 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          className="font-mono-code pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-4 text-xs leading-6"
        >
          {lines.map((line, idx) => (
            <Fragment key={idx}>
              {renderHighlightedLine(line)}
              {idx < lines.length - 1 ? "\n" : ""}
            </Fragment>
          ))}
        </pre>

        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          spellCheck={false}
          wrap="off"
          className="font-mono-code relative z-10 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-4 text-xs leading-6 text-transparent caret-emerald-400 outline-none selection:bg-emerald-500/30"
        />
      </div>
    </div>
  );
}
