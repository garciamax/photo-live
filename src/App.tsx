import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { CutoutStudio } from './components/CutoutStudio';
import { InspectorPopover } from './components/InspectorPopover';
import { RosterPanel } from './components/RosterPanel';
import { getToolDef, Toolbar } from './components/Toolbar';
import { TopBar } from './components/TopBar';
import { SandboxEngine } from './engine/SandboxEngine';
import {
  FUNNY_PHRASES,
  type AiMode,
  type CharacterBlueprint,
  type GravityMode,
  type HatId,
  type PropId,
  type SandboxStats,
  type SelectedEntityInfo,
  type ToolId,
  type WorldTheme,
} from './types';
import { sound } from './utils/audio';
import { getBuiltInCharacters } from './utils/samplePhotos';
import {
  deleteCharacterBlueprint,
  loadSavedCharacters,
  saveCharacterBlueprint,
} from './utils/storage';

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SandboxEngine | null>(null);

  const [characters, setCharacters] = useState<CharacterBlueprint[]>([]);
  const [activeTool, setActiveTool] = useState<ToolId>('grab');
  const [aiMode, setAiMode] = useState<AiMode>('wander');
  const [gravity, setGravity] = useState<GravityMode>('normal');
  const [theme, setTheme] = useState<WorldTheme>('lab');
  const [paused, setPaused] = useState(false);
  const [slowMo, setSlowMo] = useState(false);
  const [muted, setMuted] = useState(false);
  const [stats, setStats] = useState<SandboxStats>({ characterCount: 0, propCount: 0, fps: 60 });

  const [studioOpen, setStudioOpen] = useState(false);
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<SelectedEntityInfo | null>(null);
  const [speechModal, setSpeechModal] = useState<{ charId: string; charName: string } | null>(null);
  const [speechInput, setSpeechInput] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [showTip, setShowTip] = useState(true);
  const [mobileSheet, setMobileSheet] = useState<'tools' | 'chars' | 'props' | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2600);
  }, []);

  // Load saved + built-in characters & boot physics engine
  useEffect(() => {
    let alive = true;
    const builtIns = getBuiltInCharacters();

    loadSavedCharacters().then((saved) => {
      if (!alive) return;
      const merged = [...saved, ...builtIns];
      setCharacters(merged);

      // Spawn a fun starter scene right away so the sandbox is alive on load!
      const eng = engineRef.current;
      if (eng) {
        setTimeout(() => {
          if (!engineRef.current) return;
          const canvas = canvasRef.current;
          const w = canvas ? canvas.clientWidth : 900;
          const h = canvas ? canvas.clientHeight : 600;
          if (merged[0]) engineRef.current.spawnCharacter(merged[0], w * 0.36, h * 0.35);
          if (merged[1]) engineRef.current.spawnCharacter(merged[1], w * 0.64, h * 0.35);
          engineRef.current.spawnProp('trampoline', w * 0.5, h - 45);
          engineRef.current.spawnProp('ball', w * 0.5, h * 0.25);
        }, 120);
      }
    });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const eng = new SandboxEngine(canvas, {
      onStats: (s) => setStats(s),
      onSelectEntity: (info) => setSelectedEntity(info),
      onRequestSpeech: (charId, charName) => {
        setSpeechInput('');
        setSpeechModal({ charId, charName });
      },
    });
    engineRef.current = eng;

    const onResize = () => eng.resize();
    window.addEventListener('resize', onResize);

    const parent = canvas.parentElement;
    const ro = parent && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => eng.resize())
      : null;
    if (ro && parent) ro.observe(parent);

    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      eng.destroy();
      engineRef.current = null;
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        studioOpen ||
        speechModal ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        if (e.key === 'Escape') {
          setSpeechModal(null);
          setSelectedEntity(null);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => {
          const next = !p;
          if (engineRef.current) engineRef.current.paused = next;
          return next;
        });
      } else if (e.key.toLowerCase() === 't') {
        setSlowMo((s) => {
          const next = !s;
          if (engineRef.current) engineRef.current.slowMo = next;
          return next;
        });
      } else if (e.key === '1') handleSelectTool('grab');
      else if (e.key === '2') handleSelectTool('blackhole');
      else if (e.key === '3') handleSelectTool('bomb');
      else if (e.key === '4') handleSelectTool('fire');
      else if (e.key === '5') handleSelectTool('freeze');
      else if (e.key === 'Escape') {
        setSelectedEntity(null);
        handleSelectTool('grab');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studioOpen, speechModal]);

  const handleSelectTool = (t: ToolId) => {
    setActiveTool(t);
    if (engineRef.current) engineRef.current.tool = t;
  };

  const handleChangeAiMode = (m: AiMode) => {
    setAiMode(m);
    engineRef.current?.setGlobalAiMode(m);
  };

  const handleChangeGravity = (g: GravityMode) => {
    setGravity(g);
    engineRef.current?.setGravityMode(g);
  };

  const handleChangeTheme = (t: WorldTheme) => {
    setTheme(t);
    engineRef.current?.setTheme(t);
    if (t === 'space') setGravity('zero');
    else if (t === 'moon') setGravity('moon');
    else if (gravity === 'zero' || gravity === 'moon') setGravity('normal');
  };

  const handleUploadBackground = (dataUrl: string) => {
    setTheme('custom_photo');
    engineRef.current?.setCustomBackground(dataUrl);
    showToast('Фон песочницы обновлён!');
  };

  const handleCharacterCreated = async (
    bp: CharacterBlueprint,
    options: { setPhotoAsBackground?: string; keepOpen?: boolean }
  ) => {
    setCharacters((prev) => [bp, ...prev]);
    await saveCharacterBlueprint(bp);

    if (options.setPhotoAsBackground) {
      setTheme('custom_photo');
      engineRef.current?.setCustomBackground(options.setPhotoAsBackground);
    }

    const canvas = canvasRef.current;
    if (engineRef.current && canvas) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const sx = bp.sourceNormPos && options.setPhotoAsBackground ? bp.sourceNormPos.x * w : undefined;
      const sy = bp.sourceNormPos && options.setPhotoAsBackground ? bp.sourceNormPos.y * h : undefined;
      await engineRef.current.spawnCharacter(bp, sx, sy);
    }

    showToast(`Персонаж «${bp.name}» ожил в песочнице!`);
  };

  const handleDeleteBlueprint = async (id: string) => {
    setCharacters((prev) => prev.filter((c) => c.id !== id));
    await deleteCharacterBlueprint(id);
  };

  const handleScreenshot = () => {
    const url = engineRef.current?.takeScreenshot();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `photolive-${Date.now()}.png`;
    a.click();
    showToast('Скриншот сохранён!');
  };

  // Canvas drag & drop (characters, props, OR external image files!)
  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left : undefined;
    const y = rect ? e.clientY - rect.top : undefined;

    const charId = e.dataTransfer.getData('application/x-photolive-char');
    if (charId) {
      const bp = characters.find((c) => c.id === charId);
      if (bp) engineRef.current?.spawnCharacter(bp, x, y);
      return;
    }

    const propId = e.dataTransfer.getData('application/x-photolive-prop') as PropId;
    if (propId) {
      engineRef.current?.spawnProp(propId, x, y);
      return;
    }

    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      setDroppedFile(file);
      setStudioOpen(true);
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopBar
        aiMode={aiMode}
        gravity={gravity}
        theme={theme}
        paused={paused}
        slowMo={slowMo}
        muted={muted}
        stats={stats}
        onChangeAiMode={handleChangeAiMode}
        onChangeGravity={handleChangeGravity}
        onChangeTheme={handleChangeTheme}
        onUploadBackground={handleUploadBackground}
        onTogglePause={() => {
          setPaused((p) => {
            const next = !p;
            if (engineRef.current) engineRef.current.paused = next;
            return next;
          });
        }}
        onToggleSlowMo={() => {
          setSlowMo((s) => {
            const next = !s;
            if (engineRef.current) engineRef.current.slowMo = next;
            return next;
          });
        }}
        onToggleMute={() => {
          setMuted((m) => {
            const next = !m;
            sound.muted = next;
            return next;
          });
        }}
        onPartyTime={() => {
          setAiMode('dance');
          engineRef.current?.partyTime();
          showToast('🎉 ВЕЧЕРИНКА!');
        }}
        onScreenshot={handleScreenshot}
        onClearAll={() => {
          engineRef.current?.clearAll(false);
          showToast('Сцена очищена');
        }}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <Toolbar activeTool={activeTool} onSelectTool={handleSelectTool} />

        {/* Main Interactive Physics Canvas */}
        <main
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleCanvasDrop}
          className="flex-1 relative min-w-0 h-full overflow-hidden bg-slate-950"
        >
          <canvas
            ref={canvasRef}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              engineRef.current?.handlePointerDown(e.clientX, e.clientY, e.button);
            }}
            onPointerMove={(e) => {
              engineRef.current?.handlePointerMove(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              engineRef.current?.handlePointerUp(e.clientX, e.clientY);
            }}
            onDoubleClick={(e) => {
              engineRef.current?.handleDoubleClick(e.clientX, e.clientY);
            }}
            className="block w-full h-full touch-none cursor-crosshair"
          />

          {/* Pause / Slow-Mo Badges */}
          {(paused || slowMo) && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 flex gap-2">
              {paused && (
                <span className="px-3 py-1 rounded-full bg-amber-500/90 text-slate-950 font-bold text-xs shadow-lg">
                  ⏸ ПАУЗА (Пробел)
                </span>
              )}
              {slowMo && !paused && (
                <span className="px-3 py-1 rounded-full bg-indigo-500/90 text-white font-bold text-xs shadow-lg">
                  ⏱ СЛОУ-МО 0.25x
                </span>
              )}
            </div>
          )}

          {/* Toast Notification */}
          {toast && (
            <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-slate-900/90 border border-cyan-400/50 text-cyan-200 text-xs font-semibold shadow-2xl backdrop-blur-md">
              {toast}
            </div>
          )}

          {/* Dismissible Onboarding Hint */}
          {showTip && (
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 w-[94%] max-w-xl bg-slate-900/85 backdrop-blur-md border border-slate-700/80 rounded-2xl px-3 py-2 flex items-center justify-between gap-2.5 shadow-xl">
              <span className="text-[11px] sm:text-xs text-slate-200 leading-snug">
                💡 <span className="hidden lg:inline"><b>Совет:</b> Перетащи своё фото прямо на экран или нажми{' '}</span>
                <button
                  onClick={() => setStudioOpen(true)}
                  className="text-cyan-400 underline font-semibold cursor-pointer"
                >
                  «Вырезать с фото!»
                </button>
                <span className="lg:hidden">. Удерживай или 2× тап по герою — шапки, речь и размер!</span>
                <span className="hidden lg:inline">. Правый клик (или двойной клик) по герою — шапки, речь и размер!</span>
              </span>
              <button
                onClick={() => setShowTip(false)}
                className="text-slate-400 hover:text-white text-xs font-bold p-1 shrink-0 cursor-pointer"
                title="Скрыть подсказку"
              >
                ✕
              </button>
            </div>
          )}
        </main>

        <RosterPanel
          characters={characters}
          onOpenStudio={() => setStudioOpen(true)}
          onSpawnCharacter={(bp) => engineRef.current?.spawnCharacter(bp)}
          onDeleteBlueprint={handleDeleteBlueprint}
          onSpawnProp={(prop) => engineRef.current?.spawnProp(prop)}
        />
      </div>

      {/* Mobile Bottom Dock (< lg) */}
      <nav className="lg:hidden shrink-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 pb-safe px-safe z-30">
        <div className="px-2 py-1.5 grid grid-cols-4 gap-1.5">
          {(() => {
            const curTool = getToolDef(activeTool);
            return (
              <button
                onClick={() => setMobileSheet((s) => (s === 'tools' ? null : 'tools'))}
                className={`min-h-[42px] px-1.5 py-1 rounded-xl border flex flex-col items-center justify-center transition cursor-pointer ${
                  mobileSheet === 'tools'
                    ? 'bg-cyan-500/25 border-cyan-400 text-white'
                    : 'bg-slate-800/80 border-slate-700/80 text-slate-200'
                }`}
              >
                <span className="text-base leading-none">{curTool.emoji}</span>
                <span className="text-[10px] font-semibold leading-tight mt-0.5 truncate max-w-full">
                  {curTool.label}
                </span>
              </button>
            );
          })()}

          <button
            onClick={() => {
              setMobileSheet(null);
              setStudioOpen(true);
            }}
            className="min-h-[42px] px-1.5 py-1 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-500 text-white font-bold flex flex-col items-center justify-center shadow shadow-cyan-500/20 active:scale-95 transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4 leading-none" />
            <span className="text-[10px] font-bold leading-tight mt-0.5 truncate max-w-full">
              С фото!
            </span>
          </button>

          <button
            onClick={() => setMobileSheet((s) => (s === 'chars' ? null : 'chars'))}
            className={`min-h-[42px] px-1.5 py-1 rounded-xl border flex flex-col items-center justify-center transition cursor-pointer ${
              mobileSheet === 'chars'
                ? 'bg-cyan-500/25 border-cyan-400 text-white'
                : 'bg-slate-800/80 border-slate-700/80 text-slate-200'
            }`}
          >
            <span className="text-base leading-none">🧍</span>
            <span className="text-[10px] font-semibold leading-tight mt-0.5 truncate max-w-full">
              Герои ({characters.length})
            </span>
          </button>

          <button
            onClick={() => setMobileSheet((s) => (s === 'props' ? null : 'props'))}
            className={`min-h-[42px] px-1.5 py-1 rounded-xl border flex flex-col items-center justify-center transition cursor-pointer ${
              mobileSheet === 'props'
                ? 'bg-amber-500/25 border-amber-400 text-white'
                : 'bg-slate-800/80 border-slate-700/80 text-slate-200'
            }`}
          >
            <span className="text-base leading-none">🎁</span>
            <span className="text-[10px] font-semibold leading-tight mt-0.5 truncate max-w-full">
              Предметы
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile Collapsible Bottom Sheet (< lg) */}
      {mobileSheet && (
        <div
          onClick={() => setMobileSheet(null)}
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px] flex flex-col justify-end"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full">
            {mobileSheet === 'tools' ? (
              <Toolbar
                variant="sheet"
                activeTool={activeTool}
                onSelectTool={handleSelectTool}
                onClose={() => setMobileSheet(null)}
              />
            ) : (
              <RosterPanel
                variant="sheet"
                initialTab={mobileSheet === 'props' ? 'props' : 'chars'}
                characters={characters}
                onOpenStudio={() => setStudioOpen(true)}
                onSpawnCharacter={(bp) => engineRef.current?.spawnCharacter(bp)}
                onDeleteBlueprint={handleDeleteBlueprint}
                onSpawnProp={(prop) => engineRef.current?.spawnProp(prop)}
                onClose={() => setMobileSheet(null)}
              />
            )}
          </div>
        </div>
      )}

      {/* Right-click / Double-click Entity Inspector */}
      <InspectorPopover
        entity={selectedEntity}
        onClose={() => setSelectedEntity(null)}
        onSpeak={(id, text) => engineRef.current?.makeCharacterSpeak(id, text)}
        onSetHat={(id: string, hat: HatId) => {
          engineRef.current?.setCharacterHat(id, hat);
          setSelectedEntity((prev) => (prev ? { ...prev, hat } : null));
        }}
        onSetAi={(id: string, mode: AiMode) => {
          engineRef.current?.setCharacterAiMode(id, mode);
          setSelectedEntity((prev) => (prev ? { ...prev, aiMode: mode } : null));
        }}
        onScale={(id, factor) => engineRef.current?.scaleCharacter(id, factor)}
        onToggleJetpack={(id) => {
          engineRef.current?.toggleCharacterJetpack(id);
          setSelectedEntity((prev) => (prev ? { ...prev, hasJetpack: !prev.hasJetpack } : null));
        }}
        onToggleFreeze={(id) => {
          engineRef.current?.toggleCharacterFreeze(id);
          setSelectedEntity((prev) => (prev ? { ...prev, isFrozen: !prev.isFrozen } : null));
        }}
        onClone={(id) => engineRef.current?.cloneCharacter(id)}
        onDelete={(id, kind) => {
          if (kind === 'character') engineRef.current?.removeCharacter(id);
          else engineRef.current?.removeProp(id);
        }}
      />

      {/* Quick Speech Bubble Modal (when using Speech tool) */}
      {speechModal && (
        <div
          onClick={() => setSpeechModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-4 shadow-2xl flex flex-col gap-3"
          >
            <div className="font-bold text-sm text-white">
              💬 Что скажет «{speechModal.charName}»?
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const text =
                  speechInput.trim() ||
                  FUNNY_PHRASES[Math.floor(Math.random() * FUNNY_PHRASES.length)];
                engineRef.current?.makeCharacterSpeak(speechModal.charId, text, 3.6);
                setSpeechModal(null);
              }}
              className="flex flex-col gap-2"
            >
              <input
                autoFocus
                type="text"
                value={speechInput}
                onChange={(e) => setSpeechInput(e.target.value)}
                placeholder="Напиши любую фразу..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-cyan-400"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-xl cursor-pointer"
                >
                  Сказать!
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const phrase = FUNNY_PHRASES[Math.floor(Math.random() * FUNNY_PHRASES.length)];
                    engineRef.current?.makeCharacterSpeak(speechModal.charId, phrase, 3.4);
                    setSpeechModal(null);
                  }}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-xl cursor-pointer"
                >
                  🎲 Случайная
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Photo Cutout Studio Modal */}
      <CutoutStudio
        open={studioOpen}
        initialFile={droppedFile}
        onInitialFileConsumed={() => setDroppedFile(null)}
        onClose={() => setStudioOpen(false)}
        onCharacterCreated={handleCharacterCreated}
      />
    </div>
  );
};

export default App;
