import React, { useState } from 'react';
import { Bot, Keyboard, Layers, Mic, Volume2 } from 'lucide-react';
import { SHOWCASE_SCENARIOS, ShowcaseScenario } from '../data/nodevoxData';

const CATEGORY_COLORS: Record<string, { color: string; border: string; bg: string }> = {
  client: { color: '#60A5FA', border: 'rgba(59,130,246,0.4)', bg: 'rgba(59,130,246,0.12)' },
  gateway: { color: '#A78BFA', border: 'rgba(139,92,246,0.45)', bg: 'rgba(139,92,246,0.14)' },
  api: { color: '#818CF8', border: 'rgba(129,140,248,0.4)', bg: 'rgba(129,140,248,0.12)' },
  service: { color: '#38BDF8', border: 'rgba(56,189,248,0.38)', bg: 'rgba(56,189,248,0.1)' },
  database: { color: '#34D399', border: 'rgba(52,211,153,0.4)', bg: 'rgba(52,211,153,0.12)' },
  cache: { color: '#FBBF24', border: 'rgba(251,191,36,0.4)', bg: 'rgba(251,191,36,0.12)' },
  queue: { color: '#FB923C', border: 'rgba(251,146,60,0.4)', bg: 'rgba(251,146,60,0.12)' },
  auth: { color: '#F472B6', border: 'rgba(244,114,182,0.4)', bg: 'rgba(244,114,182,0.12)' },
  worker: { color: '#2DD4BF', border: 'rgba(45,212,191,0.4)', bg: 'rgba(45,212,191,0.12)' },
  storage: { color: '#CBD5E1', border: 'rgba(148,163,184,0.35)', bg: 'rgba(148,163,184,0.12)' },
};

function computeLayout(scenario: ShowcaseScenario) {
  const maxCol = Math.max(...scenario.nodes.map((n) => n.col));
  const nodeW = 148;
  const nodeH = 56;
  const colGap = 48;
  const rowGap = 20;
  const padX = 20;
  const padY = 20;
  const viewW = padX * 2 + (maxCol + 1) * nodeW + maxCol * colGap;
  const viewH = padY * 2 + 3 * nodeH + 2 * rowGap;
  const getPos = (id: string) => {
    const node = scenario.nodes.find((n) => n.id === id);
    if (!node) return { x: 0, y: 0 };
    return { x: padX + node.col * (nodeW + colGap), y: padY + node.row * (nodeH + rowGap) };
  };
  return { viewW, viewH, nodeW, nodeH, getPos };
}

export const WorkspacePreview: React.FC = () => {
  const [scenarioId, setScenarioId] = useState(SHOWCASE_SCENARIOS[0].id);
  const scenario = SHOWCASE_SCENARIOS.find((s) => s.id === scenarioId) || SHOWCASE_SCENARIOS[0];
  const { viewW, viewH, nodeW, nodeH, getPos } = computeLayout(scenario);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#292929] bg-[#101010] shadow-nv-card">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242424] bg-[#141414] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-[#F5F5F5]">
          <Layers className="h-3.5 w-3.5 text-[#8B5CF6]" />
          <span className="font-semibold">Architecture Preview</span>
          <span className="hidden font-mono text-[10px] text-[#71717A] sm:inline">
            · static representation
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {SHOWCASE_SCENARIOS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScenarioId(item.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                item.id === scenarioId
                  ? 'bg-[#8B5CF6]/20 text-[#F5F5F5] ring-1 ring-inset ring-[#8B5CF6]/45'
                  : 'text-[#A1A1AA] hover:bg-[#1C1C1C] hover:text-[#F5F5F5]'
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas + Compact Conversation Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_270px]">
        <div className="flex items-center justify-center overflow-x-auto bg-[#0a0a0a] nv-dot-bg p-4">
          <svg
            viewBox={`0 0 ${viewW} ${viewH}`}
            className="h-auto w-full min-w-[500px] max-w-[700px]"
            role="img"
            aria-label={`Example NodeVox diagram: ${scenario.title}`}
          >
            <defs>
              <marker id="nv-arr" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                <path d="M0,1 L6,3.5 L0,6 Z" fill="#6366F1" />
              </marker>
            </defs>
            {scenario.edges.map((edge) => {
              const s = getPos(edge.from);
              const d = getPos(edge.to);
              const x1 = s.x + nodeW;
              const y1 = s.y + nodeH / 2;
              const x2 = d.x;
              const y2 = d.y + nodeH / 2;
              const cx = (x1 + x2) / 2;
              return (
                <g key={`${edge.from}->${edge.to}`}>
                  <path
                    d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="#3B82F6"
                    strokeOpacity="0.5"
                    strokeWidth="1.5"
                    className="animate-flow-dash"
                    markerEnd="url(#nv-arr)"
                  />
                  <rect x={cx - 24} y={(y1 + y2) / 2 - 8} width="48" height="16" rx="4" fill="#161616" stroke="#292929" />
                  <text
                    x={cx}
                    y={(y1 + y2) / 2 + 3}
                    textAnchor="middle"
                    fill="#A1A1AA"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {edge.label}
                  </text>
                </g>
              );
            })}
            {scenario.nodes.map((node) => {
              const p = getPos(node.id);
              const style = CATEGORY_COLORS[node.category] || CATEGORY_COLORS.service;
              return (
                <g key={node.id} transform={`translate(${p.x}, ${p.y})`}>
                  <rect width={nodeW} height={nodeH} rx="9" fill="#161616" stroke={style.border} strokeWidth="1.1" />
                  <rect x="10" y="9" width="58" height="14" rx="4" fill={style.bg} />
                  <text
                    x="15"
                    y="19"
                    fill={style.color}
                    fontSize="8"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ textTransform: 'uppercase' }}
                  >
                    {node.category}
                  </text>
                  <text x="10" y="40" fill="#F5F5F5" fontSize="12" fontWeight="600" fontFamily="Inter, sans-serif">
                    {node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Right Turn Example */}
        <div className="flex flex-col justify-between gap-3 border-t border-[#242424] bg-[#121212] p-4 lg:border-l lg:border-t-0">
          <div className="space-y-2.5 text-[12px]">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F5F5F5]">
              <Bot className="h-3.5 w-3.5 text-[#8B5CF6]" />
              Example Turn
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#1A1A1A] p-2.5 text-[#F5F5F5]">
              <div className="mb-1 flex items-center gap-1 font-mono text-[9.5px] uppercase text-[#A1A1AA]">
                {scenario.inputMode === 'voice' ? (
                  <Mic className="h-2.5 w-2.5 text-[#3B82F6]" />
                ) : (
                  <Keyboard className="h-2.5 w-2.5 text-[#3B82F6]" />
                )}
                {scenario.inputMode} input
              </div>
              <p className="leading-snug">{scenario.prompt}</p>
            </div>
            <div className="rounded-lg border border-[#8B5CF6]/25 bg-[#8B5CF6]/[0.07] p-2.5 text-[#D4D4D8]">
              <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] uppercase text-[#C4B5FD]">
                <span>NodeVox</span>
                {scenario.inputMode === 'voice' && (
                  <span className="inline-flex items-center gap-1">
                    <Volume2 className="h-2.5 w-2.5" /> TTS
                  </span>
                )}
              </div>
              <p className="leading-snug">{scenario.reply}</p>
            </div>
          </div>

          <div className="border-t border-[#242424] pt-2.5 font-mono text-[10px] text-[#71717A]">
            Dagre LR · React Flow v12 · WS /ws/voice
          </div>
        </div>
      </div>
    </div>
  );
};
