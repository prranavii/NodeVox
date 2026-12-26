import React, { useState } from 'react';
import { AlertCircle, ChevronDown, Terminal, Zap } from 'lucide-react';
import { COMMON_ISSUES, REPO } from '../data/nodevoxData';
import { CodeBlock } from './CodeBlock';

type OsKey = 'windows' | 'unix';

export const RunLocally: React.FC = () => {
  const [os, setOs] = useState<OsKey>('windows');
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  return (
    <section id="run-locally" className="bg-[#0d0d0d] py-16 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        {/* Section Header + OS Toggle */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#A78BFA]">
              <Terminal className="h-3.5 w-3.5" />
              Local Setup
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#F5F5F5] sm:text-3xl">
              Run NodeVox Locally
            </h2>
            <p className="mt-1.5 text-[14px] text-[#A1A1AA]">
              Follow these five steps to run the complete voice and diagram studio on your machine.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Operating system"
            className="inline-flex w-fit rounded-lg border border-[#292929] bg-[#161616] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={os === 'windows'}
              onClick={() => setOs('windows')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                os === 'windows'
                  ? 'bg-[#252525] text-[#F5F5F5]'
                  : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
              }`}
            >
              Windows
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={os === 'unix'}
              onClick={() => setOs('unix')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                os === 'unix'
                  ? 'bg-[#252525] text-[#F5F5F5]'
                  : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
              }`}
            >
              Linux / macOS
            </button>
          </div>
        </div>

        {/* Prerequisites */}
        <div className="mt-8 rounded-xl border border-[#262626] bg-[#141414] p-4">
          <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Prerequisites
          </div>
          <div className="grid grid-cols-1 gap-2 text-[13px] text-[#D4D4D8] sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#242424] bg-[#101010] px-3 py-2">
              <div className="font-medium text-[#F5F5F5]">Python 3.11 / 3.12</div>
              <div className="text-[11.5px] text-[#71717A]">Backend &amp; voice models</div>
            </div>
            <div className="rounded-lg border border-[#242424] bg-[#101010] px-3 py-2">
              <div className="font-medium text-[#F5F5F5]">Node.js 18+ &amp; npm</div>
              <div className="text-[11.5px] text-[#71717A]">React Flow studio</div>
            </div>
            <div className="rounded-lg border border-[#242424] bg-[#101010] px-3 py-2">
              <div className="font-medium text-[#F5F5F5]">Ollama</div>
              <div className="text-[11.5px] text-[#71717A]">Local LLM server</div>
            </div>
            <div className="rounded-lg border border-[#242424] bg-[#101010] px-3 py-2">
              <div className="font-medium text-[#F5F5F5]">eSpeak-NG</div>
              <div className="text-[11.5px] text-[#71717A]">Optional (for Kokoro TTS)</div>
            </div>
          </div>
        </div>

        {/* Windows Optional One-Click Launcher */}
        {os === 'windows' && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-[13px] text-[#D4D4D8]">
              <Zap className="mt-0.5 h-4 w-4 shrink-0 text-[#A78BFA]" />
              <span>
                <strong className="text-[#F5F5F5]">Shortcut:</strong> Run{' '}
                <code className="text-[#C4B5FD]">start-nodevox.ps1</code> or{' '}
                <code className="text-[#C4B5FD]">start-nodevox.bat</code> after cloning to automate
                venv setup, <code className="text-[#C4B5FD]">qwen2.5:1.5b</code> pull, and server
                startup.
              </span>
            </div>
          </div>
        )}

        {/* Steps */}
        <div className="mt-8 space-y-6">
          {/* Step 1 */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-[#F5F5F5]">
              <span className="flex h-6 w-6 items-center justify-center rounded bg-[#8B5CF6]/15 font-mono text-xs text-[#C4B5FD]">
                1
              </span>
              Clone the repository
            </h3>
            <CodeBlock
              label={os === 'windows' ? 'powershell' : 'bash / zsh'}
              code={`git clone ${REPO.gitUrl}\ncd NodeVox`}
            />
          </div>

          {/* Step 2 */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-[#F5F5F5]">
              <span className="flex h-6 w-6 items-center justify-center rounded bg-[#8B5CF6]/15 font-mono text-xs text-[#C4B5FD]">
                2
              </span>
              Configure Ollama &amp; pull a model
            </h3>
            <p className="text-[13px] text-[#A1A1AA]">
              Use <code className="text-[#D4D4D8]">qwen2.5:1.5b</code> (default, lightweight CPU) or{' '}
              <code className="text-[#D4D4D8]">qwen2.5:7b</code> (recommended in{' '}
              <code className="text-[#D4D4D8]">.env.example</code> for stronger tool calling).
            </p>
            <CodeBlock
              label="terminal 1 — ollama"
              code={`ollama serve\n# In another terminal:\nollama pull qwen2.5:1.5b   # or: ollama pull qwen2.5:7b`}
            />
          </div>

          {/* Step 3 */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-[#F5F5F5]">
              <span className="flex h-6 w-6 items-center justify-center rounded bg-[#8B5CF6]/15 font-mono text-xs text-[#C4B5FD]">
                3
              </span>
              Install backend dependencies
            </h3>
            <p className="text-[13px] text-[#A1A1AA]">
              Optional: copy <code className="text-[#D4D4D8]">.env.example</code> to{' '}
              <code className="text-[#D4D4D8]">.env</code> if you want to override{' '}
              <code className="text-[#D4D4D8]">OLLAMA_MODEL</code> or voice settings. (eSpeak-NG:{' '}
              {os === 'windows' ? (
                <span>install from eSpeak-NG releases</span>
              ) : (
                <code className="text-[#D4D4D8]">apt install espeak-ng / brew install espeak-ng</code>
              )}
              .)
            </p>
            <CodeBlock
              label={os === 'windows' ? 'powershell — repo root' : 'bash / zsh — repo root'}
              code={
                os === 'windows'
                  ? `Copy-Item .env.example .env\npython -m venv venv\n.\\venv\\Scripts\\Activate.ps1\npip install -r backend/requirements.txt`
                  : `cp .env.example .env\npython3 -m venv venv\nsource venv/bin/activate\npip install -r backend/requirements.txt`
              }
            />
          </div>

          {/* Step 4 */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-[#F5F5F5]">
              <span className="flex h-6 w-6 items-center justify-center rounded bg-[#8B5CF6]/15 font-mono text-xs text-[#C4B5FD]">
                4
              </span>
              Install frontend dependencies
            </h3>
            <CodeBlock label="terminal — frontend" code={`cd frontend\nnpm install`} />
          </div>

          {/* Step 5 */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-[#F5F5F5]">
              <span className="flex h-6 w-6 items-center justify-center rounded bg-[#8B5CF6]/15 font-mono text-xs text-[#C4B5FD]">
                5
              </span>
              Start backend &amp; frontend
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <CodeBlock
                label="terminal 2 — backend (:8000)"
                code={
                  os === 'windows'
                    ? `.\\venv\\Scripts\\Activate.ps1\nuvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload`
                    : `source venv/bin/activate\nuvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload`
                }
              />
              <CodeBlock
                label="terminal 3 — frontend (:5173)"
                code={`cd frontend\nnpm run dev`}
              />
            </div>
            <p className="text-[13px] text-[#A1A1AA]">
              Open <code className="text-[#93C5FD]">http://127.0.0.1:5173</code> in your browser
              (verify backend health at <code className="text-[#C4B5FD]">http://127.0.0.1:8000/health</code>).
              Note: first run downloads Whisper, Kokoro, and Silero VAD weights locally.
            </p>
          </div>
        </div>

        {/* Common Troubleshooting */}
        <div className="mt-10">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]">
            <AlertCircle className="h-4 w-4 text-amber-400" />
            Common Issues
          </div>
          <div className="divide-y divide-[#242424] overflow-hidden rounded-xl border border-[#262626] bg-[#141414]">
            {COMMON_ISSUES.map((item, idx) => {
              const open = openIdx === idx;
              return (
                <div key={item.issue}>
                  <button
                    type="button"
                    onClick={() => setOpenIdx(open ? null : idx)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-[13.5px] font-medium text-[#F5F5F5] transition hover:bg-[#181818]"
                  >
                    <span>{item.issue}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#A1A1AA] transition-transform ${
                        open ? 'rotate-180 text-[#C4B5FD]' : ''
                      }`}
                    />
                  </button>
                  {open && (
                    <div className="space-y-2.5 border-t border-[#222222] bg-[#101010] px-4 py-3 text-[12.5px] text-[#A1A1AA]">
                      <p>{item.fix}</p>
                      {item.command && <CodeBlock label="command" code={item.command} />}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
