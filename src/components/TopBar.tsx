import React from 'react';
import { BookOpen, FolderCheck, LogIn, LogOut, Sparkles } from 'lucide-react';
import type { User } from 'firebase/auth';

export type AppSection =
  | 'hoje'
  | 'sessao'
  | 'revisoes'
  | 'estatisticas'
  | 'edital'
  | 'materiais'
  | 'pratica'
  | 'diario';

interface TopBarProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  user: User | null;
  mode: 'real' | 'demo';
  driveConnectedCount: number;
  dueReviewsCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  onToggleDemo: () => void;
  authLoading: boolean;
}

const NAV_ITEMS: Array<{ id: AppSection; label: string }> = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'sessao', label: 'Sessão' },
  { id: 'revisoes', label: 'Revisões' },
  { id: 'estatisticas', label: 'Estatísticas' },
  { id: 'edital', label: 'Edital 452' },
  { id: 'materiais', label: 'Materiais' },
  { id: 'pratica', label: 'Questões' },
  { id: 'diario', label: 'Diário' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onNavigate,
  user,
  mode,
  driveConnectedCount,
  dueReviewsCount,
  onSignIn,
  onSignOut,
  onToggleDemo,
  authLoading,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur border-b border-[#E5E7EB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Left: Editorial Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('hoje')}
          className="flex items-center gap-2.5 text-left shrink-0 group"
        >
          <div className="w-8 h-8 rounded border border-[#1E3A8A]/25 bg-white flex items-center justify-center text-[#1E3A8A]">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <div className="font-serif text-lg font-semibold tracking-tight text-[#111827] leading-none">
              Estudos TRT 4.1
            </div>
            <div className="text-[11px] text-[#6B7280] mt-0.5 whitespace-nowrap">
              TRT-MG · TJAA 2022
            </div>
          </div>
        </button>

        {/* Center: Clean Horizontal Navigation */}
        <nav className="hidden lg:flex items-center gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            const showReviewCount = item.id === 'revisoes' && dueReviewsCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`px-3 py-1.5 rounded text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F1F5F9]'
                }`}
              >
                {item.label}
                {showReviewCount && (
                  <span className="ml-1.5 font-mono text-xs tabular-nums opacity-90">
                    ({dueReviewsCount})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Primary Auth & Isolated Demo Control */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('materiais')}
            title="Arquivos conectados no Google Drive"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#E5E7EB] bg-white text-xs text-[#4B5563] hover:text-[#111827] whitespace-nowrap"
          >
            <FolderCheck className="w-3.5 h-3.5 text-[#1E3A8A]" />
            <span className="font-mono tabular-nums">{driveConnectedCount}/13</span>
            <span>Drive</span>
          </button>

          {!user && (
            <button
              type="button"
              onClick={onToggleDemo}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border whitespace-nowrap transition-colors ${
                mode === 'demo'
                  ? 'bg-[#FFFBEB] border-[#D97706] text-[#92400E]'
                  : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:bg-[#F1F5F9]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {mode === 'demo' ? 'Modo Demo Ativo' : 'Testar em Modo Demo'}
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden md:inline text-xs text-[#4B5563] max-w-[140px] truncate">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#1E3A8A] text-white text-xs sm:text-sm font-medium hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              {authLoading ? 'Conectando...' : 'Entrar com Google'}
            </button>
          )}
        </div>
      </div>

      {/* Compact Mobile Navigation Row */}
      <div className="lg:hidden border-t border-[#E5E7EB] px-3 py-1.5 flex items-center gap-1 overflow-x-auto bg-[#FAF9F6]">
        {NAV_ITEMS.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                active ? 'bg-[#1E3A8A] text-white' : 'text-[#4B5563]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
