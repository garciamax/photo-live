import React, { useRef } from 'react';
import {
  Camera,
  ImagePlus,
  PartyPopper,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AI_MODE_LIST,
  type AiMode,
  type GravityMode,
  type SandboxStats,
  type WorldTheme,
} from '../types';

interface TopBarProps {
  aiMode: AiMode;
  gravity: GravityMode;
  theme: WorldTheme;
  paused: boolean;
  slowMo: boolean;
  muted: boolean;
  stats: SandboxStats;
  onChangeAiMode: (m: AiMode) => void;
  onChangeGravity: (g: GravityMode) => void;
  onChangeTheme: (t: WorldTheme) => void;
  onUploadBackground: (dataUrl: string) => void;
  onTogglePause: () => void;
  onToggleSlowMo: () => void;
  onToggleMute: () => void;
  onPartyTime: () => void;
  onScreenshot: () => void;
  onClearAll: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  aiMode,
  gravity,
  theme,
  paused,
  slowMo,
  muted,
  stats,
  onChangeAiMode,
  onChangeGravity,
  onChangeTheme,
  onUploadBackground,
  onTogglePause,
  onToggleSlowMo,
  onToggleMute,
  onPartyTime,
  onScreenshot,
  onClearAll,
}) => {
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="h-14 shrink-0 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-3 flex items-center justify-between gap-2 overflow-x-auto z-30">
      {/* Brand */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 flex items-center justify-center text-lg shadow">
          📸
        </div>
        <div className="hidden sm:block leading-tight">
          <div className="font-extrabold text-sm text-white tracking-tight">PhotoLive</div>
          <div className="text-[10px] text-slate-400">
            Героев: {stats.characterCount} · Предметов: {stats.propCount}
          </div>
        </div>
      </div>

      {/* Center World Controls */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Global AI Mood */}
        <div className="flex items-center gap-1 bg-slate-800/80 border border-slate-700/70 rounded-xl px-2 py-1">
          <span className="text-[11px] text-slate-400 hidden md:inline">Поведение:</span>
          <select
            value={aiMode}
            onChange={(e) => onChangeAiMode(e.target.value as AiMode)}
            className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
          >
            {AI_MODE_LIST.map((m) => (
              <option key={m.id} value={m.id} className="bg-slate-900 text-white">
                {m.emoji} {m.label}
              </option>
            ))}
          </select>
        </div>

        {/* Gravity */}
        <div className="flex items-center gap-1 bg-slate-800/80 border border-slate-700/70 rounded-xl px-2 py-1">
          <span className="text-[11px] text-slate-400 hidden lg:inline">Гравитация:</span>
          <select
            value={gravity}
            onChange={(e) => onChangeGravity(e.target.value as GravityMode)}
            className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
          >
            <option value="normal" className="bg-slate-900">🌍 Земля</option>
            <option value="moon" className="bg-slate-900">🌙 Луна</option>
            <option value="zero" className="bg-slate-900">🛸 Невесомость</option>
            <option value="inverted" className="bg-slate-900">🙃 Вверх ногами</option>
            <option value="heavy" className="bg-slate-900">🏋️ Тяжёлая</option>
          </select>
        </div>

        {/* Theme / Background */}
        <div className="flex items-center gap-1 bg-slate-800/80 border border-slate-700/70 rounded-xl px-2 py-1">
          <select
            value={theme}
            onChange={(e) => {
              const val = e.target.value as WorldTheme;
              if (val === 'custom_photo') {
                bgInputRef.current?.click();
              } else {
                onChangeTheme(val);
              }
            }}
            className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
          >
            <option value="lab" className="bg-slate-900">🔬 Лаборатория</option>
            <option value="park" className="bg-slate-900">☀️ Парк</option>
            <option value="space" className="bg-slate-900">🌌 Космос</option>
            <option value="moon" className="bg-slate-900">🌕 Луна</option>
            <option value="disco" className="bg-slate-900">🪩 Дискотека</option>
            <option value="custom_photo" className="bg-slate-900">🖼️ Своё фото</option>
          </select>
          <button
            onClick={() => bgInputRef.current?.click()}
            className="p-0.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
            title="Загрузить своё фото на фон"
          >
            <ImagePlus className="w-3.5 h-3.5" />
          </button>
          <input
            ref={bgInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  onUploadBackground(reader.result);
                }
              };
              reader.readAsDataURL(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Right Playback & Fun Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onPartyTime}
          className="px-2.5 py-1.5 bg-gradient-to-r from-pink-500 to-amber-500 hover:from-pink-400 hover:to-amber-400 text-slate-950 font-bold text-xs rounded-xl flex items-center gap-1.5 shadow cursor-pointer"
          title="Устроить вечеринку с шапками, танцами и конфетти!"
        >
          <PartyPopper className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Вечеринка!</span>
        </button>

        <button
          onClick={onTogglePause}
          className={`p-2 rounded-xl border text-xs transition cursor-pointer ${
            paused
              ? 'bg-amber-500/20 border-amber-400 text-amber-300'
              : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
          }`}
          title={paused ? 'Продолжить (Пробел)' : 'Пауза (Пробел)'}
        >
          {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>

        <button
          onClick={onToggleSlowMo}
          className={`p-2 rounded-xl border text-xs transition cursor-pointer ${
            slowMo
              ? 'bg-indigo-500/25 border-indigo-400 text-indigo-300'
              : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
          }`}
          title="Замедление времени (T)"
        >
          <Timer className="w-4 h-4" />
        </button>

        <button
          onClick={onScreenshot}
          className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition cursor-pointer"
          title="Сохранить скриншот сцены (PNG)"
        >
          <Camera className="w-4 h-4" />
        </button>

        <button
          onClick={onToggleMute}
          className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition cursor-pointer"
          title={muted ? 'Включить звук' : 'Выключить звук'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <button
          onClick={onClearAll}
          className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:bg-rose-600/80 hover:border-rose-500 hover:text-white transition cursor-pointer"
          title="Очистить сцену"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
