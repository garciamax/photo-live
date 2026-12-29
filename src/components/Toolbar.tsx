import React from 'react';
import type { ToolId } from '../types';

interface ToolbarProps {
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
}

interface ToolDef {
  id: ToolId;
  emoji: string;
  label: string;
  hint: string;
  group: 'basic' | 'chaos' | 'fun';
}

const TOOLS: ToolDef[] = [
  // Basic
  { id: 'grab', emoji: '✋', label: 'Рука', hint: 'Хватать, таскать и швырять (ПКМ / 2x клик — меню героя)', group: 'basic' },
  { id: 'rope', emoji: '🪢', label: 'Верёвка', hint: 'Протяни от объекта к объекту, чтобы связать', group: 'basic' },
  { id: 'spring', emoji: '🌀', label: 'Пружина', hint: 'Эластичная прыгучая связь между объектами', group: 'basic' },
  { id: 'pin', emoji: '📌', label: 'Гвоздь', hint: 'Прибить персонажа или предмет в воздухе', group: 'basic' },
  // Chaos / Powers
  { id: 'blackhole', emoji: '🕳️', label: 'Чёрная дыра', hint: 'Зажми, чтобы затягивать всё в вихрь!', group: 'chaos' },
  { id: 'fan', emoji: '💨', label: 'Ураган', hint: 'Зажми и потяни, чтобы дуть ветром', group: 'chaos' },
  { id: 'zap', emoji: '⚡', label: 'Молния', hint: 'Зажми, чтобы бить током!', group: 'chaos' },
  { id: 'fire', emoji: '🔥', label: 'Огнемёт', hint: 'Поджигай героев и бочки TNT', group: 'chaos' },
  { id: 'water', emoji: '💧', label: 'Водомёт', hint: 'Тушит огонь и толкает струёй воды', group: 'chaos' },
  { id: 'freeze', emoji: '❄️', label: 'Лёд', hint: 'Заморозь любого в ледяную глыбу', group: 'chaos' },
  { id: 'bomb', emoji: '💣', label: 'Бомба', hint: 'Брось тикающую бомбу с взрывом', group: 'chaos' },
  { id: 'cannon', emoji: '🎯', label: 'Пушка', hint: 'Стреляй тортами и шарами для боулинга', group: 'chaos' },
  // Fun / Magic
  { id: 'grow', emoji: '🔍', label: 'Гигант', hint: 'Зажми на герое, чтобы увеличить его', group: 'fun' },
  { id: 'shrink', emoji: '🔬', label: 'Лилипут', hint: 'Зажми на герое, чтобы уменьшить его', group: 'fun' },
  { id: 'hat', emoji: '👑', label: 'Шапки', hint: 'Кликай по герою — меняй короны, очки, шлемы', group: 'fun' },
  { id: 'speech', emoji: '💬', label: 'Речь', hint: 'Кликни по герою — заставь его что-то сказать', group: 'fun' },
  { id: 'confetti', emoji: '🎉', label: 'Конфетти', hint: 'Хлопушка с ярким конфетти!', group: 'fun' },
  { id: 'clone', emoji: '👯', label: 'Клон', hint: 'Кликни по герою или предмету — создай копию', group: 'fun' },
  { id: 'delete', emoji: '🗑️', label: 'Удалить', hint: 'Кликни по объекту или верёвке, чтобы убрать', group: 'fun' },
];

export const Toolbar: React.FC<ToolbarProps> = ({ activeTool, onSelectTool }) => {
  const renderGroup = (group: ToolDef['group'], title: string) => (
    <div className="flex flex-col gap-1">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-1.5 pt-1">
        {title}
      </div>
      <div className="grid grid-cols-2 gap-1">
        {TOOLS.filter((t) => t.group === group).map((t) => {
          const active = activeTool === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onSelectTool(t.id)}
              title={t.hint}
              className={`group flex flex-col items-center justify-center py-1.5 px-1 rounded-xl border text-center transition cursor-pointer ${
                active
                  ? 'bg-cyan-500/25 border-cyan-400 text-white shadow-[0_0_12px_rgba(34,211,238,0.3)] scale-[1.03]'
                  : 'bg-slate-800/60 border-slate-700/50 text-slate-300 hover:bg-slate-700/80 hover:text-white'
              }`}
            >
              <span className="text-lg leading-none mb-0.5">{t.emoji}</span>
              <span className="text-[10px] font-medium leading-tight truncate max-w-full">
                {t.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const activeInfo = TOOLS.find((t) => t.id === activeTool);

  return (
    <aside className="w-36 sm:w-40 shrink-0 h-full bg-slate-900/90 backdrop-blur-md border-r border-slate-800 flex flex-col overflow-hidden z-20">
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-2">
        {renderGroup('basic', 'Базовые')}
        {renderGroup('chaos', 'Стихии')}
        {renderGroup('fun', 'Веселье')}
      </div>
      {activeInfo && (
        <div className="p-2.5 bg-slate-950/90 border-t border-slate-800 text-[11px] text-slate-300 leading-snug">
          <div className="font-semibold text-cyan-300 mb-0.5">
            {activeInfo.emoji} {activeInfo.label}
          </div>
          {activeInfo.hint}
        </div>
      )}
    </aside>
  );
};
