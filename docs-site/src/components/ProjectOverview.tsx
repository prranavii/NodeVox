import React from 'react';
import {
  ArrowDown,
  Cpu,
  Github,
  Layers,
  LayoutGrid,
  Mic,
  Radio,
  Wrench,
} from 'lucide-react';
import { COMPACT_STACK, CORE_FEATURES, CoreFeature, REPO } from '../data/nodevoxData';
import { WorkspacePreview } from './WorkspacePreview';

const FEATURE_ICONS: Record<CoreFeature['icon'], React.ElementType> = {
  mic: Mic,
  cpu: Cpu,
  wrench: Wrench,
  radio: Radio,
  layout: LayoutGrid,
  layers: Layers,
};

export const ProjectOverview: React.FC = () => {
  return (
    <section
      id="overview"
      className="relative border-b border-[#1f1f1f] bg-[#080808] pb-16 pt-12 sm:pb-20 sm:pt-16"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 nv-grid-bg [mask-image:radial-gradient(ellipse_75%_55%_at_50%_10%,#000_50%,transparent_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[320px] w-[640px] -translate-x-1/2 rounded-full bg-gradient-to-b from-[#8B5CF6]/16 via-[#3B82F6]/8 to-transparent blur-3xl"
      />

      <div className="relative mx-auto max-w-5xl px-4 sm:px-6">
        {/* Intro */}
        <div className="mx-auto max-w-2xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#292929] bg-[#141414] px-3 py-1 text-[11px] font-medium text-[#A1A1AA]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Local-First · Open Source · Zero Cloud AI Keys
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-[#F5F5F5] sm:text-5xl sm:leading-[1.1]">
            Your Voice. Your Architecture.{' '}
            <span className="nv-gradient-text">Your Local AI.</span>
          </h1>

          <p className="mt-4 text-[15px] leading-relaxed text-[#A1A1AA] sm:text-base">
            NodeVox is a privacy-first architecture design partner that turns spoken or typed
            descriptions into live, auto-laid-out system diagrams—running entirely on your machine
            instead of sending specs to cloud AI APIs.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <a
              href={REPO.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-[#8B5CF6]/20 transition hover:brightness-110"
            >
              <Github className="h-4 w-4" />
              <span>View on GitHub</span>
            </a>
            <a
              href="#run-locally"
              className="inline-flex items-center gap-2 rounded-lg border border-[#292929] bg-[#161616] px-5 py-2.5 text-sm font-medium text-[#F5F5F5] transition hover:border-[#8B5CF6]/60 hover:bg-[#1C1C1C]"
            >
              <span>Run Locally</span>
              <ArrowDown className="h-3.5 w-3.5 text-[#A1A1AA]" />
            </a>
          </div>
        </div>

        {/* Single Architecture Visual */}
        <div className="mt-10 sm:mt-12">
          <WorkspacePreview />
        </div>

        {/* Compact Key Features */}
        <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_FEATURES.map((feature) => {
            const Icon = FEATURE_ICONS[feature.icon];
            return (
              <div
                key={feature.title}
                className="rounded-xl border border-[#262626] bg-[#141414] p-4 transition hover:border-[#8B5CF6]/40"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#1C1C1C] text-[#A78BFA]">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <h2 className="text-[14px] font-semibold text-[#F5F5F5]">{feature.title}</h2>
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-[#A1A1AA]">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* Compact Tech Stack */}
        <div className="mt-8 rounded-xl border border-[#262626] bg-[#111111] p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {COMPACT_STACK.map((group) => (
              <div key={group.group}>
                <div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#71717A]">
                  {group.group}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.items.map((item) => (
                    <span
                      key={item}
                      className="rounded-md border border-[#292929] bg-[#161616] px-2.5 py-1 text-[11.5px] text-[#E4E4E7]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
