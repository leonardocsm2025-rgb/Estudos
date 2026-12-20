import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  Download,
  FolderCheck,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Moon,
  PlayCircle,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AppTheme } from '../services/sessionStorage';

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
  theme: AppTheme;
  onToggleTheme: () => void;
  driveConnectedCount: number;
  dueReviewsCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  onToggleDemo: () => void;
  authLoading: boolean;
}

const PRIMARY_NAV: Array<{ id: AppSection; label: string }> = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'sessao', label: 'Sessão' },
  { id: 'revisoes', label: 'Revisões' },
  { id: 'estatisticas', label: 'Estatísticas' },
];

const SECONDARY_NAV: Array<{ id: AppSection; label: string; subtitle: string }> = [
  { id: 'edital', label: 'Edital 452', subtitle: 'Matriz verticalizada e ciclo' },
  { id: 'materiais', label: 'Materiais & Drive', subtitle: 'PDFs 06–19, guias e Apostila 06' },
  { id: 'pratica', label: 'Questões & Redação', subtitle: 'Banco 2.615, IA inédita e oficina' },
  { id: 'diario', label: 'Diário & Backup', subtitle: 'Histórico, exportação e migração' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onNavigate,
  user,
  mode,
  theme,
  onToggleTheme,
  driveConnectedCount,
  dueReviewsCount,
  onSignIn,
  onSignOut,
  onToggleDemo,
  authLoading,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [iosHintOpen, setIosHintOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const { canInstall, isIOS, promptInstall } = usePWAInstall();

  const isSecondaryActive = SECONDARY_NAV.some((item) => item.id === activeSection);
  const activeSecondaryLabel =
    SECONDARY_NAV.find((item) => item.id === activeSection)?.label ?? 'Mais';

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelectSection = (id: AppSection) => {
    onNavigate(id);
    setMoreOpen(false);
    setMobileMoreOpen(false);
  };

  return (
    <>
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/95 dark:bg-[#0B1120]/95 backdrop-blur border-b border-[#E5E7EB] dark:border-slate-800 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Zone 1 (Left): Editorial Wordmark */}
          <button
            type="button"
            onClick={() => handleSelectSection('hoje')}
            className="flex items-center gap-2.5 text-left shrink-0"
          >
            <div className="w-8 h-8 rounded border border-[#1E3A8A]/25 dark:border-sky-500/40 bg-white dark:bg-slate-900 flex items-center justify-center text-[#1E3A8A] dark:text-sky-400">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <div className="font-serif text-base sm:text-lg font-semibold tracking-tight text-[#111827] dark:text-slate-50 leading-none whitespace-nowrap">
                Estudos TRT 5.0
              </div>
              <div className="hidden sm:block text-[11px] text-[#6B7280] dark:text-slate-400 mt-0.5 whitespace-nowrap">
                TRT-MG · TJAA 2022
              </div>
            </div>
          </button>

          {/* Zone 2 (Center): Clean 5-Slot Desktop Navigation */}
          <nav
            aria-label="Navegação principal"
            className="hidden lg:flex items-center gap-1"
          >
            {PRIMARY_NAV.map((item) => {
              const active = activeSection === item.id;
              const showReviewCount = item.id === 'revisoes' && dueReviewsCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`px-3 py-1.5 rounded text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#1E3A8A] dark:bg-sky-600 text-white'
                      : 'text-[#4B5563] dark:text-slate-300 hover:text-[#111827] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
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

            {/* Compact "Mais" Dropdown for Secondary Modules */}
            <div ref={moreRef} className="relative">
              <button
                type="button"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded text-sm font-medium whitespace-nowrap transition-colors ${
                  isSecondaryActive
                    ? 'bg-[#1E3A8A] dark:bg-sky-600 text-white'
                    : 'text-[#4B5563] dark:text-slate-300 hover:text-[#111827] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                }`}
              >
                <span>{isSecondaryActive ? activeSecondaryLabel : 'Mais'}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {moreOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-lg border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1.5 z-40">
                  {SECONDARY_NAV.map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSection(item.id)}
                        className={`w-full text-left px-3.5 py-2 transition-colors ${
                          active
                            ? 'bg-[#EFF6FF] dark:bg-sky-950/60 text-[#1E3A8A] dark:text-sky-300'
                            : 'text-[#111827] dark:text-slate-100 hover:bg-[#FAF9F6] dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="text-[11px] text-[#6B7280] dark:text-slate-400">
                          {item.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3 (Right): Theme + Install PWA + Drive + Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
              aria-label={theme === 'dark' ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
              className="p-2 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#374151] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {(canInstall || isIOS) && (
              <button
                type="button"
                onClick={() => {
                  if (canInstall) {
                    void promptInstall();
                  } else {
                    setIosHintOpen((v) => !v);
                  }
                }}
                title="Instalar Estudos TRT 5.0 como aplicativo"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#1E3A8A]/30 dark:border-sky-500/40 bg-white dark:bg-slate-900 text-xs font-medium text-[#1E3A8A] dark:text-sky-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Instalar app</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectSection('materiais')}
              title="Volumes PDF conectados no Drive ou cache offline"
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#4B5563] dark:text-slate-300 hover:text-[#111827] dark:hover:text-white whitespace-nowrap"
            >
              <FolderCheck className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-sky-400" />
              <span className="font-mono tabular-nums">{driveConnectedCount}/13</span>
            </button>

            {!user && (
              <button
                type="button"
                onClick={onToggleDemo}
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border whitespace-nowrap transition-colors ${
                  mode === 'demo'
                    ? 'bg-[#FFFBEB] dark:bg-amber-950/60 border-[#D97706] text-[#92400E] dark:text-amber-200'
                    : 'bg-white dark:bg-slate-900 border-[#E5E7EB] dark:border-slate-700 text-[#4B5563] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {mode === 'demo' ? 'Demo ativo' : 'Demo'}
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                title={user.email ?? 'Sair da conta Google'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E3A8A] dark:bg-sky-600 text-white text-xs sm:text-sm font-medium hover:bg-[#172554] dark:hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{authLoading ? 'Conectando...' : 'Entrar'}</span>
              </button>
            )}
          </div>
        </div>

        {iosHintOpen && isIOS && (
          <div className="border-t border-[#E5E7EB] dark:border-slate-800 bg-[#EFF6FF] dark:bg-slate-900 px-4 py-2 text-xs text-[#1E3A8A] dark:text-sky-200 flex items-center justify-between gap-2">
            <span>
              No Safari (iPhone/iPad), toque no botão <strong>Compartilhar</strong> e escolha{' '}
              <strong>Adicionar à Tela de Início</strong> para usar como app.
            </span>
            <button
              type="button"
              onClick={() => setIosHintOpen(false)}
              className="underline font-medium shrink-0"
            >
              Fechar
            </button>
          </div>
        )}
      </header>

      {/* Mobile Secondary Drawer Sheet */}
      {mobileMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40 flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white dark:bg-slate-900 border-t border-[#E5E7EB] dark:border-slate-700 p-4 pb-20 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#E5E7EB] dark:border-slate-800">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-slate-400">
                Outras áreas do Estudos TRT 5.0
              </span>
              {(canInstall || isIOS) && (
                <button
                  type="button"
                  onClick={() => {
                    if (canInstall) void promptInstall();
                    else setIosHintOpen(true);
                    setMobileMoreOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-sky-300"
                >
                  <Download className="w-3.5 h-3.5" />
                  Instalar app
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {SECONDARY_NAV.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`p-3 rounded-lg border text-left min-h-[56px] ${
                      active
                        ? 'border-[#1E3A8A] dark:border-sky-500 bg-[#EFF6FF] dark:bg-sky-950/60 text-[#1E3A8A] dark:text-sky-200'
                        : 'border-[#E5E7EB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 text-[#111827] dark:text-slate-100'
                    }`}
                  >
                    <div className="text-xs font-semibold">{item.label}</div>
                    <div className="text-[11px] text-[#6B7280] dark:text-slate-400 mt-0.5">
                      {item.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
            {!user && (
              <button
                type="button"
                onClick={() => {
                  onToggleDemo();
                  setMobileMoreOpen(false);
                }}
                className="w-full py-2.5 rounded-lg border border-[#E5E7EB] dark:border-slate-700 text-xs font-medium text-[#374151] dark:text-slate-200"
              >
                {mode === 'demo' ? 'Sair do Modo Demo' : 'Ativar Modo Demo para testes'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile Thumb-Zone Bottom Tab Bar (5 items, >=44px touch targets) */}
      <nav
        aria-label="Navegação móvel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FAF9F6]/95 dark:bg-[#0B1120]/95 backdrop-blur border-t border-[#E5E7EB] dark:border-slate-800 px-1 py-1 print:hidden"
      >
        <div className="grid grid-cols-5 gap-1">
          {[
            { id: 'hoje' as const, label: 'Hoje', Icon: Home },
            { id: 'sessao' as const, label: 'Sessão', Icon: PlayCircle },
            { id: 'revisoes' as const, label: 'Revisões', Icon: CalendarCheck },
            { id: 'estatisticas' as const, label: 'Stats', Icon: BarChart3 },
          ].map(({ id, label, Icon }) => {
            const active = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectSection(id)}
                className={`flex flex-col items-center justify-center min-h-[44px] rounded text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-[#1E3A8A] dark:text-sky-300 bg-[#EFF6FF] dark:bg-sky-950/60'
                    : 'text-[#4B5563] dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span>
                  {label}
                  {id === 'revisoes' && dueReviewsCount > 0 ? ` (${dueReviewsCount})` : ''}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMoreOpen((v) => !v)}
            className={`flex flex-col items-center justify-center min-h-[44px] rounded text-[11px] font-medium transition-colors ${
              isSecondaryActive || mobileMoreOpen
                ? 'text-[#1E3A8A] dark:text-sky-300 bg-[#EFF6FF] dark:bg-sky-950/60'
                : 'text-[#4B5563] dark:text-slate-400'
            }`}
          >
            <LayoutGrid className="w-4 h-4 mb-0.5" />
            <span>Mais</span>
          </button>
        </div>
      </nav>
    </>
  );
};
