import React, { useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  PartyPopper,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
  X,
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
  const [worldMenuOpen, setWorldMenuOpen] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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
  };

  return (
    <>
      <header className="shrink-0 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 pt-safe px-safe z-30">
        <div className="h-12 lg:h-14 px-2.5 lg:px-3 flex items-center justify-between gap-2">
          {/* Brand */}
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 flex items-center justify-center text-base lg:text-lg shadow shrink-0">
              📸
            </div>
            <div className="leading-tight min-w-0">
              <div className="font-extrabold text-xs sm:text-sm text-white tracking-tight truncate">
                PhotoLive
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                <span className="hidden sm:inline">
                  Героев: {stats.characterCount} · Предметов: {stats.propCount}
                </span>
                <span className="sm:hidden">
                  🧍{stats.characterCount} · 🎁{stats.propCount}
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Inline World Controls */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {/* Global AI Mood */}
            <div className="flex items-center gap-1 bg-slate-800/80 border border-slate-700/70 rounded-xl px-2 py-1">
              <span className="text-[11px] text-slate-400">Поведение:</span>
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
              <span className="text-[11px] text-slate-400">Гравитация:</span>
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
            </div>
          </div>

          {/* Right Playback & Fun Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Mobile World Settings Trigger */}
            <button
              onClick={() => setWorldMenuOpen((v) => !v)}
              className={`lg:hidden px-2.5 h-9 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                worldMenuOpen
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
              title="Настройки мира: поведение, гравитация, фон"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Мир</span>
            </button>

            <button
              onClick={onPartyTime}
              className="h-9 px-2.5 bg-gradient-to-r from-pink-500 to-amber-500 hover:from-pink-400 hover:to-amber-400 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow cursor-pointer"
              title="Устроить вечеринку с шапками, танцами и конфетти!"
            >
              <PartyPopper className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              <span className="hidden xl:inline">Вечеринка!</span>
            </button>

            <button
              onClick={onTogglePause}
              className={`w-9 h-9 flex items-center justify-center rounded-xl border text-xs transition cursor-pointer ${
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
              className={`hidden sm:flex w-9 h-9 items-center justify-center rounded-xl border text-xs transition cursor-pointer ${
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
              className="hidden sm:flex w-9 h-9 items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition cursor-pointer"
              title="Сохранить скриншот сцены (PNG)"
            >
              <Camera className="w-4 h-4" />
            </button>

            <button
              onClick={onToggleMute}
              className="hidden sm:flex w-9 h-9 items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition cursor-pointer"
              title={muted ? 'Включить звук' : 'Выключить звук'}
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              onClick={onClearAll}
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:bg-rose-600/80 hover:border-rose-500 hover:text-white transition cursor-pointer"
              title="Очистить сцену"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <input
          ref={bgInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
      </header>

      {/* Mobile World Settings Popover */}
      {worldMenuOpen && (
        <div
          onClick={() => setWorldMenuOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[2px] flex items-start justify-center p-3 pt-14"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm max-h-[calc(100dvh-72px)] overflow-y-auto bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-3.5 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="font-bold text-sm text-white">🌍 Настройки мира</div>
              <button
                onClick={() => setWorldMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
                title="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Поведение героев
                </span>
                <select
                  value={aiMode}
                  onChange={(e) => onChangeAiMode(e.target.value as AiMode)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm font-semibold text-white focus:outline-none focus:border-cyan-400"
                >
                  {AI_MODE_LIST.map((m) => (
                    <option key={m.id} value={m.id} className="bg-slate-900 text-white">
                      {m.emoji} {m.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Гравитация
                </span>
                <select
                  value={gravity}
                  onChange={(e) => onChangeGravity(e.target.value as GravityMode)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm font-semibold text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="normal" className="bg-slate-900">🌍 Земля</option>
                  <option value="moon" className="bg-slate-900">🌙 Луна</option>
                  <option value="zero" className="bg-slate-900">🛸 Невесомость</option>
                  <option value="inverted" className="bg-slate-900">🙃 Вверх ногами</option>
                  <option value="heavy" className="bg-slate-900">🏋️ Тяжёлая</option>
                </select>
              </label>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Фон / Локация
                </span>
                <div className="flex gap-2">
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
                    className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm font-semibold text-white focus:outline-none focus:border-cyan-400"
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
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 rounded-xl flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                    title="Загрузить своё фото на фон"
                  >
                    <ImagePlus className="w-4 h-4" />
                    Фото
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800">
              <button
                onClick={onToggleSlowMo}
                className={`py-2 px-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  slowMo
                    ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                    : 'bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                <Timer className="w-3.5 h-3.5" />
                Слоу-мо
              </button>
              <button
                onClick={() => {
                  onScreenshot();
                  setWorldMenuOpen(false);
                }}
                className="py-2 px-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Снимок
              </button>
              <button
                onClick={onToggleMute}
                className={`py-2 px-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  muted
                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                    : 'bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                {muted ? 'Тихо' : 'Звук'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
