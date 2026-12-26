import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

interface CodeBlockProps {
  code: string;
  label?: string;
  expectedOutput?: string;
  optional?: boolean;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  label,
  expectedOutput,
  optional = false,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = code;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-[#292929] bg-[#0c0c0c]">
      <div className="flex items-center justify-between border-b border-[#292929] bg-[#131313] px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
          <Terminal className="h-3.5 w-3.5 text-[#8B5CF6]" />
          <span className="font-mono text-[11px]">{label || 'terminal'}</span>
          {optional && (
            <span className="rounded border border-[#292929] bg-[#1C1C1C] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#A1A1AA]">
              Optional
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? 'Copied command' : 'Copy command'}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#292929] bg-[#1C1C1C] px-2.5 py-1 text-[11px] font-medium text-[#F5F5F5] transition hover:border-[#8B5CF6]/60 hover:bg-[#232323]"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3 text-[#A1A1AA]" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3.5 text-[12.5px] leading-relaxed text-[#F5F5F5]">
        <code className="font-mono whitespace-pre">{code}</code>
      </pre>
      {expectedOutput && (
        <div className="border-t border-[#222222] bg-[#101010] px-4 py-2.5">
          <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[#71717A]">
            Expected Output
          </div>
          <pre className="overflow-x-auto font-mono text-[11.5px] leading-relaxed text-[#A1A1AA]">
            {expectedOutput}
          </pre>
        </div>
      )}
    </div>
  );
};
