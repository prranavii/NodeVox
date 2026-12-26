import React from 'react';
import { Github } from 'lucide-react';
import { REPO } from '../data/nodevoxData';
import { NodeVoxLogo } from './Navbar';

export const Footer: React.FC = () => {
  return (
    <footer className="border-t border-[#1f1f1f] bg-[#080808] py-7">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-4 text-[12.5px] text-[#71717A] sm:flex-row sm:px-6">
        <div className="flex items-center gap-2">
          <NodeVoxLogo size={20} />
          <span>
            NodeVox · {REPO.license} License · Built by{' '}
            <a
              href={REPO.developerGitHub}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#A1A1AA] transition hover:text-[#F5F5F5]"
            >
              {REPO.developerName}
            </a>
          </span>
        </div>

        <div className="flex items-center gap-5">
          <a href="#overview" className="transition hover:text-[#F5F5F5]">
            Overview
          </a>
          <a href="#run-locally" className="transition hover:text-[#F5F5F5]">
            Run Locally
          </a>
          <a
            href={REPO.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[#A1A1AA] transition hover:text-[#F5F5F5]"
          >
            <Github className="h-3.5 w-3.5" />
            <span>GitHub</span>
          </a>
        </div>
      </div>
    </footer>
  );
};
