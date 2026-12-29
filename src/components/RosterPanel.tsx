import React, { useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import type { CharacterBlueprint, PropId } from '../types';

interface RosterPanelProps {
  characters: CharacterBlueprint[];
  onOpenStudio: () => void;
  onSpawnCharacter: (bp: CharacterBlueprint) => void;
  onDeleteBlueprint: (id: string) => void;
  onSpawnProp: (prop: PropId) => void;
}

const PROP_ITEMS: { id: PropId; emoji: string; label: string; desc: string }[] = [
  { id: 'trampoline', emoji: '🤸', label: 'Батут', desc: 'Подбрасывает до потолка!' },
  { id: 'barrel_tnt', emoji: '🧨', label: 'Бочка TNT', desc: 'Взрывается от удара или огня' },
  { id: 'balloon', emoji: '🎈', label: 'Шарик', desc: 'Привязывается и поднимает в небо' },
  { id: 'jetpack', emoji: '🚀', label: 'Джетпак', desc: 'Надень на героя для полёта' },
  { id: 'boombox', emoji: '📻', label: 'Бумбокс', desc: 'Включает танцы рядом!' },
  { id: 'car', emoji: '🚗', label: 'Машина', desc: 'Гоночная тачка с мотором' },
  { id: 'ball', emoji: '🏖️', label: 'Мяч', desc: 'Лёгкий прыгучий мячик' },
  { id: 'bowling', emoji: '🎳', label: 'Боулинг', desc: 'Тяжёлый шар для страйка' },
  { id: 'crate', emoji: '📦', label: 'Ящик', desc: 'Строй башни и баррикады' },
  { id: 'magnet', emoji: '🧲', label: 'Магнит', desc: 'Притягивает всё вокруг' },
  { id: 'platform', emoji: '🧱', label: 'Платформа', desc: 'Статичная полка (можно двигать)' },
  { id: 'ramp', emoji: '📐', label: 'Рампа', desc: 'Горка для прыжков и машин' },
];

export const RosterPanel: React.FC<RosterPanelProps> = ({
  characters,
  onOpenStudio,
  onSpawnCharacter,
  onDeleteBlueprint,
  onSpawnProp,
}) => {
  const [tab, setTab] = useState<'chars' | 'props'>('chars');

  return (
    <aside className="w-56 sm:w-64 shrink-0 h-full bg-slate-900/90 backdrop-blur-md border-l border-slate-800 flex flex-col overflow-hidden z-20">
      {/* Big CTA to cut out from a photo */}
      <div className="p-2.5 border-b border-slate-800">
        <button
          onClick={onOpenStudio}
          className="w-full py-2.5 px-3 bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          Вырезать с фото!
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 p-1.5 gap-1 bg-slate-950/60 border-b border-slate-800">
        <button
          onClick={() => setTab('chars')}
          className={`py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
            tab === 'chars'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          🧍 Герои ({characters.length})
        </button>
        <button
          onClick={() => setTab('props')}
          className={`py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
            tab === 'props'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          🎁 Предметы
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {tab === 'chars' ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] text-slate-400 leading-snug px-0.5">
              Кликни или перетащи героя на экран, чтобы оживить его!
            </p>
            <div className="grid grid-cols-2 gap-2">
              {characters.map((bp) => (
                <div
                  key={bp.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-photolive-char', bp.id);
                  }}
                  onClick={() => onSpawnCharacter(bp)}
                  className="group relative bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 hover:border-cyan-400/70 rounded-xl p-2 flex flex-col items-center cursor-pointer transition active:scale-95"
                  title={`Добавить «${bp.name}» в песочницу`}
                >
                  <div className="w-full aspect-square checkerboard rounded-lg overflow-hidden flex items-center justify-center p-1.5 mb-1.5">
                    <img
                      src={bp.imageDataUrl}
                      alt={bp.name}
                      draggable={false}
                      className="max-w-full max-h-full object-contain drop-shadow"
                    />
                  </div>
                  <div className="w-full text-center text-xs font-semibold text-slate-100 truncate">
                    {bp.name}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {bp.mode === 'ragdoll' ? '🕺 Живой' : '🧸 Объект'}
                  </div>

                  {!bp.isBuiltIn && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBlueprint(bp.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 p-1 bg-slate-950/80 hover:bg-rose-600 text-slate-300 hover:text-white rounded-md transition cursor-pointer"
                      title="Удалить из списка"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}

              {/* Quick + card */}
              <button
                onClick={onOpenStudio}
                className="border-2 border-dashed border-slate-700 hover:border-cyan-400 bg-slate-900/40 hover:bg-slate-800/50 rounded-xl p-3 flex flex-col items-center justify-center gap-1.5 text-slate-400 hover:text-cyan-300 transition min-h-[126px] cursor-pointer"
              >
                <Plus className="w-6 h-6" />
                <span className="text-[11px] font-semibold text-center leading-tight">
                  Новое фото
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] text-slate-400 leading-snug px-0.5">
              Кликни или перетащи любой предмет прямо на сцену!
            </p>
            <div className="grid grid-cols-2 gap-2">
              {PROP_ITEMS.map((item) => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-photolive-prop', item.id);
                  }}
                  onClick={() => onSpawnProp(item.id)}
                  title={item.desc}
                  className="bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700/70 hover:border-amber-400/70 rounded-xl p-2.5 flex flex-col items-center text-center cursor-pointer transition active:scale-95"
                >
                  <span className="text-2xl mb-1">{item.emoji}</span>
                  <span className="text-xs font-semibold text-slate-100 leading-tight">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
