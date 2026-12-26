import React from 'react';
import { Github } from 'lucide-react';
import { REPO } from '../data/nodevoxData';

export const NodeVoxLogo: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect width="32" height="32" rx="8" fill="#161616" stroke="#292929" />
    <path
      d="M16 7.5L8.5 11.75L16 16L23.5 11.75L16 7.5Z"
      stroke="#8B5CF6"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M8.5 16L16 20.25L23.5 16"
      stroke="#3B82F6"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M8.5 20.25L16 24.5L23.5 20.25"
      stroke="#F5F5F5"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const Navbar: React.FC = () => {
  return (
    <header className="sticky top-0 z-50 border-b border-[#222222] bg-[#080808]/85 backdrop-blur-xl">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6"
      >
        <a
          href="#overview"
          className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[#F5F5F5]"
        >
          <NodeVoxLogo size={26} />
          <span>NodeVox</span>
        </a>

        <div className="flex items-center gap-1 sm:gap-2">
          <a
            href="#overview"
            className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[#A1A1AA] transition hover:text-[#F5F5F5]"
          >
            Overview
          </a>
          <a
            href="#run-locally"
            className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[#A1A1AA] transition hover:text-[#F5F5F5]"
          >
            Run Locally
          </a>
          <a
            href={REPO.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#161616] px-3 py-1.5 text-[12.5px] font-medium text-[#F5F5F5] transition hover:border-[#8B5CF6]/60 hover:bg-[#1C1C1C]"
          >
            <Github className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">GitHub</span>
          </a>
        </div>
      </nav>
    </header>
  );
};
