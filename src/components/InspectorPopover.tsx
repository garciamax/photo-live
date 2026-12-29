import React, { useState } from 'react';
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

  if (!entity) return null;

  const left = Math.max(12, Math.min(window.innerWidth - 290, entity.screenX + 12));
  const top = Math.max(64, Math.min(window.innerHeight - 340, entity.screenY - 20));

  return (
    <div
      style={{ left, top }}
      className="fixed z-40 w-68 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-2xl shadow-2xl p-3 flex flex-col gap-2.5 text-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="font-bold text-sm text-white truncate">{entity.name}</div>
        <button
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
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
              className="flex-1 px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-lg cursor-pointer"
            >
              💬
            </button>
          </form>

          {/* Hats */}
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Аксессуар</div>
            <div className="grid grid-cols-4 gap-1">
              {HAT_LIST.map((h) => (
                <button
                  key={h.id}
                  onClick={() => onSetHat(entity.id, h.id)}
                  title={h.label}
                  className={`py-1 rounded-lg border text-base cursor-pointer transition ${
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
            <div className="grid grid-cols-4 gap-1">
              {AI_MODE_LIST.map((m) => (
                <button
                  key={m.id}
                  onClick={() => onSetAi(entity.id, m.id)}
                  title={m.label}
                  className={`py-1 rounded-lg border text-sm cursor-pointer transition ${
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
              className="py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" /> Больше
            </button>
            <button
              onClick={() => onScale(entity.id, 0.82)}
              className="py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" /> Меньше
            </button>
            <button
              onClick={() => onToggleJetpack(entity.id)}
              className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 cursor-pointer ${
                entity.hasJetpack
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
              }`}
            >
              <Rocket className="w-3.5 h-3.5" /> Джетпак
            </button>
            <button
              onClick={() => onToggleFreeze(entity.id)}
              className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 cursor-pointer ${
                entity.isFrozen
                  ? 'bg-sky-400 text-slate-950 font-semibold'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" /> Лёд
            </button>
            <button
              onClick={() => onClone(entity.id)}
              className="py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Клон
            </button>
            <button
              onClick={() => {
                onDelete(entity.id, 'character');
                onClose();
              }}
              className="py-1.5 px-2 bg-rose-600/80 hover:bg-rose-500 text-white rounded-lg flex items-center justify-center gap-1 cursor-pointer"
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
          className="w-full py-2 bg-rose-600/80 hover:bg-rose-500 text-white font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" /> Удалить предмет
        </button>
      )}
    </div>
  );
};
