import React, { useEffect, useState } from 'react';
import { Copy, Rocket, Snowflake, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AI_MODE_LIST,
  HAT_LIST,
  type AiMode,
  type HatId,
  type SelectedEntityInfo,
} from '../types';

interface InspectorPopoverProps {
  entity: SelectedEntityInfo | null;
  onClose: () => void;
  onSpeak: (id: string, text: string) => void;
  onSetHat: (id: string, hat: HatId) => void;
  onSetAi: (id: string, mode: AiMode) => void;
  onScale: (id: string, factor: number) => void;
  onToggleJetpack: (id: string) => void;
  onToggleFreeze: (id: string) => void;
  onClone: (id: string) => void;
  onDelete: (id: string, kind: 'character' | 'prop') => void;
}

export const InspectorPopover: React.FC<InspectorPopoverProps> = ({
  entity,
  onClose,
  onSpeak,
  onSetHat,
  onSetAi,
  onScale,
  onToggleJetpack,
  onToggleFreeze,
  onClone,
  onDelete,
}) => {
  const [phrase, setPhrase] = useState('');
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!entity) return null;

  const left = Math.max(12, Math.min(window.innerWidth - 290, entity.screenX + 12));
  const top = Math.max(64, Math.min(Math.max(64, window.innerHeight - 420), entity.screenY - 20));

  const card = (
    <div
      onClick={(e) => e.stopPropagation()}
      style={isDesktop ? { left, top } : undefined}
      className={
        isDesktop
          ? 'fixed z-40 w-72 max-h-[calc(100dvh-76px)] overflow-y-auto bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-2xl shadow-2xl p-3 flex flex-col gap-2.5 text-xs'
          : 'w-full max-w-sm max-h-[calc(100dvh-20px)] overflow-y-auto bg-slate-900/98 backdrop-blur-md border border-slate-700 rounded-2xl shadow-2xl p-3.5 pb-safe flex flex-col gap-2.5 text-xs'
      }
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2 shrink-0">
        <div className="font-bold text-sm text-white truncate">{entity.name}</div>
        <button
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          title="Закрыть"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {entity.kind === 'character' && (
        <>
          {/* Speech input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!phrase.trim()) return;
              onSpeak(entity.id, phrase.trim());
              setPhrase('');
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="Сказать фразу..."
              className="flex-1 px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-base lg:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-lg cursor-pointer"
            >
              💬
            </button>
          </form>

          {/* Hats */}
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Аксессуар</div>
            <div className="grid grid-cols-4 gap-1.5">
              {HAT_LIST.map((h) => (
                <button
                  key={h.id}
                  onClick={() => onSetHat(entity.id, h.id)}
                  title={h.label}
                  className={`py-1.5 rounded-lg border text-base cursor-pointer transition ${
                    entity.hat === h.id
                      ? 'bg-cyan-500/25 border-cyan-400'
                      : 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {h.emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Individual AI */}
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Поведение</div>
            <div className="grid grid-cols-4 gap-1.5">
              {AI_MODE_LIST.map((m) => (
                <button
                  key={m.id}
                  onClick={() => onSetAi(entity.id, m.id)}
                  title={m.label}
                  className={`py-1.5 rounded-lg border text-sm cursor-pointer transition ${
                    entity.aiMode === m.id
                      ? 'bg-indigo-500/30 border-indigo-400'
                      : 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {m.emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              onClick={() => onScale(entity.id, 1.2)}
              className="py-2 lg:py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" /> Больше
            </button>
            <button
              onClick={() => onScale(entity.id, 0.82)}
              className="py-2 lg:py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" /> Меньше
            </button>
            <button
              onClick={() => onToggleJetpack(entity.id)}
              className={`py-2 lg:py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 cursor-pointer ${
                entity.hasJetpack
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
              }`}
            >
              <Rocket className="w-3.5 h-3.5" /> Джетпак
            </button>
            <button
              onClick={() => onToggleFreeze(entity.id)}
              className={`py-2 lg:py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 cursor-pointer ${
                entity.isFrozen
                  ? 'bg-sky-400 text-slate-950 font-semibold'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" /> Лёд
            </button>
            <button
              onClick={() => onClone(entity.id)}
              className="py-2 lg:py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Клон
            </button>
            <button
              onClick={() => {
                onDelete(entity.id, 'character');
                onClose();
              }}
              className="py-2 lg:py-1.5 px-2 bg-rose-600/80 hover:bg-rose-500 text-white rounded-lg flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Удалить
            </button>
          </div>
        </>
      )}

      {entity.kind === 'prop' && (
        <button
          onClick={() => {
            onDelete(entity.id, 'prop');
            onClose();
          }}
          className="w-full py-2.5 bg-rose-600/80 hover:bg-rose-500 text-white font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" /> Удалить предмет
        </button>
      )}
    </div>
  );

  if (isDesktop) {
    return card;
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-2.5"
    >
      {card}
    </div>
  );
};
