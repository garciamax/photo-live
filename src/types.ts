export interface Point2D {
  x: number;
  y: number;
}

/** Normalized (0..1) joint coordinates inside the cropped character bounding box */
export interface JointRig {
  head: Point2D;
  neck: Point2D;
  hips: Point2D;
  leftHand: Point2D;
  rightHand: Point2D;
  leftFoot: Point2D;
  rightFoot: Point2D;
}

export type PartKey = 'head' | 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';

export interface PartTextureData {
  dataUrl: string;
  /** Offset of this part's image center relative to the part's physics pivot, normalized to cutout height */
  width: number;
  height: number;
  pivotX: number; // 0..1 inside part image
  pivotY: number; // 0..1 inside part image
  /** Center of this part in the full cutout (0..1) */
  anchorX: number;
  anchorY: number;
}

export interface CharacterBlueprint {
  id: string;
  name: string;
  mode: 'ragdoll' | 'whole';
  /** Full transparent cutout PNG dataUrl (also used for thumbnail & whole mode) */
  imageDataUrl: string;
  width: number;
  height: number;
  joints?: JointRig;
  parts?: Record<PartKey, PartTextureData>;
  /** Optional default spawn position (0..1) when revived directly on top of source photo */
  sourceNormPos?: Point2D;
  createdAt: number;
  isBuiltIn?: boolean;
}

export type ToolId =
  | 'grab'
  | 'rope'
  | 'spring'
  | 'pin'
  | 'blackhole'
  | 'fan'
  | 'zap'
  | 'fire'
  | 'water'
  | 'freeze'
  | 'grow'
  | 'shrink'
  | 'bomb'
  | 'cannon'
  | 'confetti'
  | 'speech'
  | 'hat'
  | 'clone'
  | 'delete';

export type PropId =
  | 'trampoline'
  | 'crate'
  | 'barrel_tnt'
  | 'ball'
  | 'bowling'
  | 'balloon'
  | 'jetpack'
  | 'car'
  | 'boombox'
  | 'platform'
  | 'ramp'
  | 'magnet';

export type AiMode =
  | 'wander'
  | 'dance'
  | 'fight'
  | 'follow'
  | 'flee'
  | 'chat'
  | 'ragdoll';

export type HatId =
  | 'none'
  | 'crown'
  | 'party'
  | 'sunglasses'
  | 'halo'
  | 'horns'
  | 'cowboy'
  | 'astronaut';

export type WorldTheme =
  | 'lab'
  | 'park'
  | 'space'
  | 'moon'
  | 'disco'
  | 'custom_photo';

export type GravityMode = 'normal' | 'moon' | 'zero' | 'inverted' | 'heavy';

export interface SelectedEntityInfo {
  id: string;
  kind: 'character' | 'prop';
  name: string;
  aiMode?: AiMode;
  hat?: HatId;
  scale?: number;
  isFrozen?: boolean;
  isOnFire?: boolean;
  hasJetpack?: boolean;
  isPinned?: boolean;
  screenX: number;
  screenY: number;
}

export interface SandboxStats {
  characterCount: number;
  propCount: number;
  fps: number;
}

export const DEFAULT_RIG: JointRig = {
  head: { x: 0.5, y: 0.14 },
  neck: { x: 0.5, y: 0.27 },
  hips: { x: 0.5, y: 0.56 },
  leftHand: { x: 0.18, y: 0.48 },
  rightHand: { x: 0.82, y: 0.48 },
  leftFoot: { x: 0.34, y: 0.90 },
  rightFoot: { x: 0.66, y: 0.90 },
};

export const HAT_LIST: { id: HatId; label: string; emoji: string }[] = [
  { id: 'none', label: 'Без шапки', emoji: '🚫' },
  { id: 'crown', label: 'Корона', emoji: '👑' },
  { id: 'sunglasses', label: 'Очки', emoji: '🕶️' },
  { id: 'party', label: 'Колпак', emoji: '🎉' },
  { id: 'halo', label: 'Нимб', emoji: '😇' },
  { id: 'horns', label: 'Рожки', emoji: '😈' },
  { id: 'cowboy', label: 'Шляпа', emoji: '🤠' },
  { id: 'astronaut', label: 'Шлем', emoji: '👨‍🚀' },
];

export const AI_MODE_LIST: { id: AiMode; label: string; emoji: string; desc: string }[] = [
  { id: 'wander', label: 'Гуляют', emoji: '🚶', desc: 'Ходят, прыгают и изучают мир' },
  { id: 'dance', label: 'Танцуют', emoji: '💃', desc: 'Зажигательная дискотека!' },
  { id: 'fight', label: 'Хаос', emoji: '🥊', desc: 'Толкаются и бегают друг за другом' },
  { id: 'follow', label: 'За тобой', emoji: '🧲', desc: 'Бегут к курсору мыши' },
  { id: 'flee', label: 'Паника', emoji: '😱', desc: 'Разбегаются от курсора' },
  { id: 'chat', label: 'Общаются', emoji: '💬', desc: 'Подходят и болтают друг с другом' },
  { id: 'ragdoll', label: 'Куклы', emoji: '🧸', desc: 'Полный рэгдолл без ИИ' },
];

export const FUNNY_PHRASES = [
  'Привет! Я ожил!',
  'Где я вообще?!',
  'Отпусти меня!!',
  'Ура, батут!',
  'Полетели! 🚀',
  'Эй, не толкайся!',
  'Танцуем! 🎵',
  'Кто выключил гравитацию?',
  'Мне щекотно!',
  'Ой, голова кружится...',
  'Дай пять! ✋',
  'Аааааа!',
  'Красивое фото было...',
  'Я звезда песочницы!',
  'Хочу пиццу 🍕',
  'Смотри как я умею!',
  'Не замораживай меня!',
  'Осторожно, бомба!',
];
