import Matter from 'matter-js';
import {
  DEFAULT_RIG,
  FUNNY_PHRASES,
  HAT_LIST,
  type AiMode,
  type CharacterBlueprint,
  type GravityMode,
  type HatId,
  type PartKey,
  type Point2D,
  type PropId,
  type SandboxStats,
  type SelectedEntityInfo,
  type ToolId,
  type WorldTheme,
} from '../types';
import { sound } from '../utils/audio';

const { Engine, World, Bodies, Body, Composite, Constraint, Vector } = Matter;

interface LoadedImages {
  full: HTMLImageElement;
  parts?: Record<PartKey, HTMLImageElement>;
}

interface CharacterEntity {
  id: string;
  blueprint: CharacterBlueprint;
  images: LoadedImages;
  composite: Matter.Composite;
  parts: Partial<Record<PartKey, Matter.Body>>;
  initialAngles: Partial<Record<PartKey, number>>;
  mainBody: Matter.Body; // torso for ragdoll, single body for whole
  headBody: Matter.Body;
  scale: number;
  baseHeight: number;
  aiMode: AiMode;
  hat: HatId;
  facing: 1 | -1;
  walkPhase: number;
  aiTimer: number;
  aiDir: number;
  stunTimer: number;
  isFrozen: boolean;
  isOnFire: boolean;
  fireTimer: number;
  electrifiedTimer: number;
  hasJetpack: boolean;
  jetpackTimer: number;
  speechText: string | null;
  speechTimer: number;
  moodEmoji: string | null;
  moodTimer: number;
  pinnedConstraint: Matter.Constraint | null;
}

interface PropEntity {
  id: string;
  propType: PropId | 'bomb' | 'pie';
  body: Matter.Body;
  composite?: Matter.Composite;
  extraBodies?: Matter.Body[];
  width: number;
  height: number;
  color: string;
  scale: number;
  fuseTimer?: number;
  isFrozen: boolean;
  isOnFire: boolean;
  fireTimer: number;
  bounceAnim: number;
  attachedToCharId?: string;
  attachedConstraint?: Matter.Constraint;
  pinnedConstraint: Matter.Constraint | null;
}

interface CustomLink {
  id: string;
  kind: 'rope' | 'spring';
  constraint: Matter.Constraint;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'circle' | 'confetti' | 'ring' | 'spark' | 'text' | 'smoke';
  rotation?: number;
  vRot?: number;
  text?: string;
}

interface LightningArc {
  points: Point2D[];
  life: number;
}

export class SandboxEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private engine: Matter.Engine;
  private walls: Matter.Body[] = [];

  private width = 1200;
  private height = 720;
  private dpr = 1;

  private characters: CharacterEntity[] = [];
  private props: PropEntity[] = [];
  private links: CustomLink[] = [];
  private particles: Particle[] = [];
  private lightningArcs: LightningArc[] = [];
  private imageCache = new Map<string, LoadedImages>();

  // State
  public tool: ToolId = 'grab';
  public globalAiMode: AiMode = 'wander';
  public theme: WorldTheme = 'lab';
  public gravityMode: GravityMode = 'normal';
  public paused = false;
  public slowMo = false;
  private customBgImg: HTMLImageElement | null = null;

  // Pointer & Drag state
  private pointer: Point2D = { x: 0, y: 0 };
  private pointerDown = false;
  private pointerStart: Point2D = { x: 0, y: 0 };
  private grabConstraint: Matter.Constraint | null = null;
  private grabbedBody: Matter.Body | null = null;
  private linkStartBody: Matter.Body | null = null;
  private linkStartLocal: Point2D | null = null;
  private linkStartWorld: Point2D | null = null;
  private toolActionCooldown = 0;
  private longPressTimer: number | null = null;
  private lastTapTime = 0;
  private lastTapPos: Point2D = { x: 0, y: 0 };

  // Visual juice
  private shakeIntensity = 0;
  private time = 0;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastStatsPush = 0;
  private physicsAccumMs = 0;

  // Callbacks to React UI
  private onStats?: (stats: SandboxStats) => void;
  private onSelectEntity?: (info: SelectedEntityInfo | null) => void;
  private onRequestSpeech?: (charId: string, charName: string) => void;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks?: {
      onStats?: (stats: SandboxStats) => void;
      onSelectEntity?: (info: SelectedEntityInfo | null) => void;
      onRequestSpeech?: (charId: string, charName: string) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onStats = callbacks?.onStats;
    this.onSelectEntity = callbacks?.onSelectEntity;
    this.onRequestSpeech = callbacks?.onRequestSpeech;

    this.engine = Engine.create({
      positionIterations: 8,
      velocityIterations: 6,
    });
    this.engine.gravity.y = 1.15;

    this.setupCollisionEvents();
    this.resize();
    this.start();
  }

  public destroy() {
    this.clearLongPress();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    sound.setBoomboxPlaying(false);
    World.clear(this.engine.world, false);
    Engine.clear(this.engine);
  }

  private clearLongPress() {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  public resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(160, Math.floor(rect.width));
    this.height = Math.max(160, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.rebuildWalls();
    this.clampEntitiesToBounds();
  }

  private clampEntitiesToBounds() {
    const padX = 24;
    const padTop = 20;
    const padBottom = 16;
    const maxX = Math.max(padX + 20, this.width - padX);
    const maxY = Math.max(padTop + 20, this.height - padBottom);

    for (const ch of this.characters) {
      const bodies = Composite.allBodies(ch.composite);
      if (bodies.length === 0) continue;
      let minX = Infinity;
      let maxBX = -Infinity;
      let minY = Infinity;
      let maxBY = -Infinity;
      for (const b of bodies) {
        if (b.bounds.min.x < minX) minX = b.bounds.min.x;
        if (b.bounds.max.x > maxBX) maxBX = b.bounds.max.x;
        if (b.bounds.min.y < minY) minY = b.bounds.min.y;
        if (b.bounds.max.y > maxBY) maxBY = b.bounds.max.y;
      }
      let dx = 0;
      let dy = 0;
      if (maxBX > maxX) dx = maxX - maxBX;
      if (minX + dx < padX) dx = padX - minX;
      if (maxBY > maxY) dy = maxY - maxBY;
      if (minY + dy < padTop) dy = padTop - minY;

      if (dx !== 0 || dy !== 0) {
        Composite.translate(ch.composite, { x: dx, y: dy });
        for (const b of bodies) {
          Body.setVelocity(b, { x: b.velocity.x * 0.25, y: Math.min(b.velocity.y, 0) });
        }
        if (ch.pinnedConstraint?.pointA) {
          ch.pinnedConstraint.pointA.x = Math.max(padX, Math.min(maxX, ch.pinnedConstraint.pointA.x + dx));
          ch.pinnedConstraint.pointA.y = Math.max(padTop, Math.min(maxY, ch.pinnedConstraint.pointA.y + dy));
        }
      }
    }

    for (const prop of this.props) {
      const bodies = prop.composite ? Composite.allBodies(prop.composite) : [prop.body];
      let minX = Infinity;
      let maxBX = -Infinity;
      let minY = Infinity;
      let maxBY = -Infinity;
      for (const b of bodies) {
        if (b.bounds.min.x < minX) minX = b.bounds.min.x;
        if (b.bounds.max.x > maxBX) maxBX = b.bounds.max.x;
        if (b.bounds.min.y < minY) minY = b.bounds.min.y;
        if (b.bounds.max.y > maxBY) maxBY = b.bounds.max.y;
      }
      let dx = 0;
      let dy = 0;
      if (maxBX > maxX) dx = maxX - maxBX;
      if (minX + dx < padX) dx = padX - minX;
      if (maxBY > maxY) dy = maxY - maxBY;
      if (minY + dy < padTop) dy = padTop - minY;

      if (dx !== 0 || dy !== 0) {
        if (prop.composite) {
          Composite.translate(prop.composite, { x: dx, y: dy });
        } else {
          Body.setPosition(prop.body, {
            x: prop.body.position.x + dx,
            y: prop.body.position.y + dy,
          });
        }
        if (!prop.body.isStatic) {
          Body.setVelocity(prop.body, { x: prop.body.velocity.x * 0.25, y: Math.min(prop.body.velocity.y, 0) });
        }
        if (prop.pinnedConstraint?.pointA) {
          prop.pinnedConstraint.pointA.x = Math.max(padX, Math.min(maxX, prop.pinnedConstraint.pointA.x + dx));
          prop.pinnedConstraint.pointA.y = Math.max(padTop, Math.min(maxY, prop.pinnedConstraint.pointA.y + dy));
        }
      }
    }
  }

  private rebuildWalls() {
    for (const w of this.walls) {
      Composite.remove(this.engine.world, w);
    }
    const t = 80;
    const wallOpts: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      restitution: 0.45,
      friction: 0.8,
      label: 'wall',
    };
    const floor = Bodies.rectangle(this.width / 2, this.height + t / 2 - 4, this.width + t * 2, t, {
      ...wallOpts,
      label: 'floor',
    });
    const ceiling = Bodies.rectangle(this.width / 2, -t / 2, this.width + t * 2, t, wallOpts);
    const leftWall = Bodies.rectangle(-t / 2, this.height / 2, t, this.height + t * 2, wallOpts);
    const rightWall = Bodies.rectangle(
      this.width + t / 2,
      this.height / 2,
      t,
      this.height + t * 2,
      wallOpts
    );
    this.walls = [floor, ceiling, leftWall, rightWall];
    Composite.add(this.engine.world, this.walls);
  }

  public setGravityMode(mode: GravityMode) {
    this.gravityMode = mode;
    switch (mode) {
      case 'normal':
        this.engine.gravity.x = 0;
        this.engine.gravity.y = 1.15;
        break;
      case 'moon':
        this.engine.gravity.x = 0;
        this.engine.gravity.y = 0.28;
        break;
      case 'zero':
        this.engine.gravity.x = 0;
        this.engine.gravity.y = 0;
        break;
      case 'inverted':
        this.engine.gravity.x = 0;
        this.engine.gravity.y = -0.85;
        break;
      case 'heavy':
        this.engine.gravity.x = 0;
        this.engine.gravity.y = 2.4;
        break;
    }
  }

  public setTheme(theme: WorldTheme) {
    this.theme = theme;
    if (theme === 'space') this.setGravityMode('zero');
    else if (theme === 'moon') this.setGravityMode('moon');
    else if (this.gravityMode === 'zero' || this.gravityMode === 'moon') {
      this.setGravityMode('normal');
    }
  }

  public setCustomBackground(dataUrl: string) {
    const img = new Image();
    img.onload = () => {
      this.customBgImg = img;
      this.theme = 'custom_photo';
    };
    img.src = dataUrl;
  }

  public setGlobalAiMode(mode: AiMode) {
    this.globalAiMode = mode;
    for (const c of this.characters) {
      c.aiMode = mode;
      if (mode === 'dance') {
        this.makeCharacterSpeak(c, 'Танцуем! 🎵', 2.2);
      } else if (mode === 'fight') {
        c.moodEmoji = '😡';
        c.moodTimer = 2.5;
      } else if (mode === 'flee') {
        c.moodEmoji = '😱';
        c.moodTimer = 2.5;
      }
    }
  }

  // --- Image Loading Helper ---
  private loadBlueprintImages(bp: CharacterBlueprint): Promise<LoadedImages> {
    const existing = this.imageCache.get(bp.id);
    if (existing) return Promise.resolve(existing);

    const loadImg = (src: string) =>
      new Promise<HTMLImageElement>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(img);
        img.src = src;
      });

    return new Promise((resolve) => {
      const promises: Promise<void>[] = [];
      let fullImg!: HTMLImageElement;
      const partsImgs: Partial<Record<PartKey, HTMLImageElement>> = {};

      promises.push(
        loadImg(bp.imageDataUrl).then((im) => {
          fullImg = im;
        })
      );

      if (bp.parts) {
        (Object.keys(bp.parts) as PartKey[]).forEach((k) => {
          promises.push(
            loadImg(bp.parts![k].dataUrl).then((im) => {
              partsImgs[k] = im;
            })
          );
        });
      }

      Promise.all(promises).then(() => {
        const loaded: LoadedImages = {
          full: fullImg,
          parts: bp.parts ? (partsImgs as Record<PartKey, HTMLImageElement>) : undefined,
        };
        this.imageCache.set(bp.id, loaded);
        resolve(loaded);
      });
    });
  }

  // --- Spawning Characters ---
  public async spawnCharacter(
    bp: CharacterBlueprint,
    x?: number,
    y?: number,
    scale = 1
  ): Promise<string> {
    const images = await this.loadBlueprintImages(bp);
    const spawnX = x ?? this.width * (0.25 + Math.random() * 0.5);
    const spawnY = y ?? Math.min(this.height * 0.45, 220 + Math.random() * 120);

    const minDim = Math.min(this.width, this.height);
    const baseHeight = Math.round(Math.max(96, Math.min(148, minDim * 0.38)));
    const targetH = baseHeight * scale;
    const aspect = bp.width / Math.max(1, bp.height);
    const targetW = targetH * aspect;

    const charId = `ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const group = Body.nextGroup(true); // Negative group -> own limbs don't collide!

    const comp = Composite.create({ label: charId });
    const partsMap: Partial<Record<PartKey, Matter.Body>> = {};
    const initialAngles: Partial<Record<PartKey, number>> = {};
    let mainBody: Matter.Body;
    let headBody: Matter.Body;

    if (bp.mode === 'ragdoll' && bp.parts) {
      const rig = bp.joints ?? DEFAULT_RIG;
      const ox = spawnX - targetW / 2;
      const oy = spawnY - targetH / 2;

      const toWorld = (pt: Point2D) => ({
        x: ox + pt.x * targetW,
        y: oy + pt.y * targetH,
      });

      const neckW = toWorld(rig.neck);
      const hipsW = toWorld(rig.hips);
      const headW = toWorld(rig.head);
      const lHandW = toWorld(rig.leftHand);
      const rHandW = toWorld(rig.rightHand);
      const lFootW = toWorld(rig.leftFoot);
      const rFootW = toWorld(rig.rightFoot);

      const torsoWRef = Math.max(
        targetW * 0.14,
        Math.hypot(rHandW.x - lHandW.x, rHandW.y - lHandW.y) * 0.22
      );
      const torsoWidth = Math.max(24 * scale, Math.min(targetW * 0.42, 48 * scale));
      const torsoHeight = Math.max(28 * scale, Math.hypot(hipsW.x - neckW.x, hipsW.y - neckW.y));
      const torsoCenter = { x: (neckW.x + hipsW.x) / 2, y: (neckW.y + hipsW.y) / 2 };

      const commonOpts = {
        collisionFilter: { group },
        friction: 0.65,
        frictionAir: 0.018,
        restitution: 0.25,
        density: 0.0022,
      };

      const torso = Bodies.rectangle(
        torsoCenter.x,
        torsoCenter.y,
        torsoWidth,
        torsoHeight,
        { ...commonOpts, chamfer: { radius: 8 * scale }, label: `${charId}:torso` }
      );

      const headRadius = Math.max(15 * scale, Math.min(targetH * 0.14, 24 * scale));
      const head = Bodies.circle(headW.x, headW.y, headRadius, {
        ...commonOpts,
        density: 0.0016,
        label: `${charId}:head`,
      });

      const lShoulder = {
        x: neckW.x - torsoWRef * 0.72,
        y: neckW.y + (hipsW.y - neckW.y) * 0.14,
      };
      const rShoulder = {
        x: neckW.x + torsoWRef * 0.72,
        y: neckW.y + (hipsW.y - neckW.y) * 0.14,
      };
      const lHip = { x: hipsW.x - torsoWRef * 0.45, y: hipsW.y };
      const rHip = { x: hipsW.x + torsoWRef * 0.45, y: hipsW.y };

      const makeLimb = (
        a: Point2D,
        b: Point2D,
        thickness: number,
        key: PartKey
      ): { body: Matter.Body; joint: Matter.Constraint; angle: number } => {
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        const len = Math.max(18 * scale, Math.hypot(b.x - a.x, b.y - a.y));
        const angle = Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2;
        const limb = Bodies.rectangle(cx, cy, thickness, len, {
          ...commonOpts,
          density: 0.0015,
          chamfer: { radius: Math.min(thickness * 0.45, 7 * scale) },
          label: `${charId}:${key}`,
        });
        Body.setAngle(limb, angle);

        const localA = { x: a.x - torsoCenter.x, y: a.y - torsoCenter.y };
        const localB = Vector.rotate({ x: a.x - cx, y: a.y - cy }, -angle);

        const joint = Constraint.create({
          bodyA: torso,
          pointA: localA,
          bodyB: limb,
          pointB: localB,
          stiffness: 0.72,
          damping: 0.22,
          length: 1,
        });
        return { body: limb, joint, angle };
      };

      const limbThick = Math.max(12 * scale, 15 * scale);
      const lArm = makeLimb(lShoulder, lHandW, limbThick * 0.9, 'leftArm');
      const rArm = makeLimb(rShoulder, rHandW, limbThick * 0.9, 'rightArm');
      const lLeg = makeLimb(lHip, lFootW, limbThick * 1.15, 'leftLeg');
      const rLeg = makeLimb(rHip, rFootW, limbThick * 1.15, 'rightLeg');

      // Neck joint
      const neckJoint = Constraint.create({
        bodyA: torso,
        pointA: { x: neckW.x - torsoCenter.x, y: neckW.y - torsoCenter.y },
        bodyB: head,
        pointB: { x: neckW.x - headW.x, y: neckW.y - headW.y },
        stiffness: 0.78,
        damping: 0.25,
        length: 1,
      });

      // Soft stabilizer spring from torso center to head top so head doesn't spin 360 awkwardly
      const headSpring = Constraint.create({
        bodyA: torso,
        pointA: { x: 0, y: -torsoHeight * 0.3 },
        bodyB: head,
        pointB: { x: 0, y: -headRadius * 0.5 },
        stiffness: 0.08,
        damping: 0.15,
        length: Math.hypot(
          headW.x - torsoCenter.x,
          headW.y - headRadius * 0.5 - (torsoCenter.y - torsoHeight * 0.3)
        ),
      });

      Composite.add(comp, [
        torso,
        head,
        lArm.body,
        rArm.body,
        lLeg.body,
        rLeg.body,
        neckJoint,
        headSpring,
        lArm.joint,
        rArm.joint,
        lLeg.joint,
        rLeg.joint,
      ]);

      partsMap.torso = torso;
      partsMap.head = head;
      partsMap.leftArm = lArm.body;
      partsMap.rightArm = rArm.body;
      partsMap.leftLeg = lLeg.body;
      partsMap.rightLeg = rLeg.body;
      initialAngles.torso = 0;
      initialAngles.head = 0;
      initialAngles.leftArm = lArm.angle;
      initialAngles.rightArm = rArm.angle;
      initialAngles.leftLeg = lLeg.angle;
      initialAngles.rightLeg = rLeg.angle;
      mainBody = torso;
      headBody = head;
    } else {
      // Whole-body character / object (pets, heads, memes, props)
      const bodyW = Math.max(32 * scale, Math.min(targetW, 180 * scale));
      const bodyH = Math.max(32 * scale, Math.min(targetH, 180 * scale));
      const body = Bodies.rectangle(spawnX, spawnY, bodyW * 0.85, bodyH * 0.88, {
        friction: 0.55,
        frictionAir: 0.015,
        restitution: 0.42,
        density: 0.002,
        chamfer: { radius: Math.min(bodyW, bodyH) * 0.25 },
        label: `${charId}:whole`,
      });
      Composite.add(comp, body);
      mainBody = body;
      headBody = body;
    }

    Composite.add(this.engine.world, comp);

    const entity: CharacterEntity = {
      id: charId,
      blueprint: bp,
      images,
      composite: comp,
      parts: partsMap,
      initialAngles,
      mainBody,
      headBody,
      scale,
      baseHeight,
      aiMode: this.globalAiMode,
      hat: 'none',
      facing: Math.random() > 0.5 ? 1 : -1,
      walkPhase: Math.random() * Math.PI * 2,
      aiTimer: 1 + Math.random() * 2,
      aiDir: Math.random() > 0.5 ? 1 : -1,
      stunTimer: 0,
      isFrozen: false,
      isOnFire: false,
      fireTimer: 0,
      electrifiedTimer: 0,
      hasJetpack: false,
      jetpackTimer: 0,
      speechText: 'Привет! 👋',
      speechTimer: 2.0,
      moodEmoji: null,
      moodTimer: 0,
      pinnedConstraint: null,
    };

    this.characters.push(entity);
    sound.playPop(1 + Math.random() * 0.2);
    this.spawnBurstParticles(spawnX, spawnY, '#38bdf8', 14);
    this.pushStats();
    return charId;
  }

  // --- Spawning Props & Contraptions ---
  public spawnProp(propType: PropId | 'bomb' | 'pie', x?: number, y?: number): string {
    const sx = x ?? this.width * (0.2 + Math.random() * 0.6);
    const sy = y ?? Math.min(this.height * 0.45, 220);
    const id = `prop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    let body: Matter.Body;
    let composite: Matter.Composite | undefined;
    let extraBodies: Matter.Body[] | undefined;
    let w = 60;
    let h = 60;
    let color = '#f59e0b';
    let fuseTimer: number | undefined;

    switch (propType) {
      case 'trampoline': {
        w = 150;
        h = 26;
        color = '#22c55e';
        body = Bodies.rectangle(sx, sy, w, h, {
          restitution: 1.35,
          friction: 0.7,
          density: 0.008,
          chamfer: { radius: 8 },
          label: `${id}:trampoline`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'crate': {
        w = 58;
        h = 58;
        color = '#d97706';
        body = Bodies.rectangle(sx, sy, w, h, {
          restitution: 0.2,
          friction: 0.7,
          density: 0.0025,
          chamfer: { radius: 4 },
          label: `${id}:crate`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'barrel_tnt': {
        w = 46;
        h = 62;
        color = '#ef4444';
        body = Bodies.rectangle(sx, sy, w, h, {
          restitution: 0.25,
          friction: 0.6,
          density: 0.003,
          chamfer: { radius: 6 },
          label: `${id}:barrel_tnt`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'bomb': {
        w = 36;
        h = 36;
        color = '#1e293b';
        fuseTimer = 2.1;
        body = Bodies.circle(sx, sy, 18, {
          restitution: 0.5,
          friction: 0.4,
          density: 0.004,
          label: `${id}:bomb`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'pie': {
        w = 34;
        h = 18;
        color = '#fef3c7';
        body = Bodies.rectangle(sx, sy, w, h, {
          restitution: 0.1,
          friction: 0.8,
          density: 0.0015,
          label: `${id}:pie`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'ball': {
        w = 56;
        h = 56;
        color = '#ec4899';
        body = Bodies.circle(sx, sy, 28, {
          restitution: 0.92,
          friction: 0.15,
          frictionAir: 0.008,
          density: 0.0008,
          label: `${id}:ball`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'bowling': {
        w = 48;
        h = 48;
        color = '#312e81';
        body = Bodies.circle(sx, sy, 24, {
          restitution: 0.35,
          friction: 0.15,
          density: 0.014,
          label: `${id}:bowling`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'balloon': {
        w = 42;
        h = 50;
        const colors = ['#f43f5e', '#38bdf8', '#facc15', '#a855f7', '#4ade80', '#fb923c'];
        color = colors[Math.floor(Math.random() * colors.length)];
        body = Bodies.circle(sx, sy, 22, {
          restitution: 0.7,
          frictionAir: 0.04,
          density: 0.0004,
          label: `${id}:balloon`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'jetpack': {
        w = 34;
        h = 48;
        color = '#06b6d4';
        body = Bodies.rectangle(sx, sy, w, h, {
          restitution: 0.3,
          friction: 0.5,
          density: 0.002,
          chamfer: { radius: 8 },
          label: `${id}:jetpack`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'car': {
        w = 136;
        h = 42;
        color = '#f43f5e';
        const group = Body.nextGroup(true);
        const chassis = Bodies.rectangle(sx, sy, w, 30, {
          collisionFilter: { group },
          density: 0.0035,
          friction: 0.4,
          chamfer: { radius: 10 },
          label: `${id}:car`,
        });
        const wheelA = Bodies.circle(sx - 40, sy + 20, 20, {
          collisionFilter: { group },
          friction: 0.9,
          restitution: 0.3,
          density: 0.004,
          label: `${id}:car_wheel`,
        });
        const wheelB = Bodies.circle(sx + 40, sy + 20, 20, {
          collisionFilter: { group },
          friction: 0.9,
          restitution: 0.3,
          density: 0.004,
          label: `${id}:car_wheel`,
        });
        const axelA = Constraint.create({
          bodyA: chassis,
          pointA: { x: -40, y: 18 },
          bodyB: wheelA,
          stiffness: 0.4,
          damping: 0.25,
          length: 0,
        });
        const axelB = Constraint.create({
          bodyA: chassis,
          pointA: { x: 40, y: 18 },
          bodyB: wheelB,
          stiffness: 0.4,
          damping: 0.25,
          length: 0,
        });
        composite = Composite.create({ label: id });
        Composite.add(composite, [chassis, wheelA, wheelB, axelA, axelB]);
        Composite.add(this.engine.world, composite);
        body = chassis;
        extraBodies = [wheelA, wheelB];
        break;
      }
      case 'boombox': {
        w = 88;
        h = 52;
        color = '#a855f7';
        body = Bodies.rectangle(sx, sy, w, h, {
          restitution: 0.3,
          friction: 0.7,
          density: 0.0035,
          chamfer: { radius: 8 },
          label: `${id}:boombox`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'platform': {
        w = 220;
        h = 22;
        color = '#475569';
        body = Bodies.rectangle(sx, sy, w, h, {
          isStatic: true,
          friction: 0.85,
          restitution: 0.2,
          chamfer: { radius: 6 },
          label: `${id}:platform`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'ramp': {
        w = 220;
        h = 22;
        color = '#0284c7';
        body = Bodies.rectangle(sx, sy, w, h, {
          isStatic: true,
          angle: -0.32,
          friction: 0.3,
          restitution: 0.2,
          chamfer: { radius: 6 },
          label: `${id}:ramp`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
      case 'magnet': {
        w = 54;
        h = 54;
        color = '#ef4444';
        body = Bodies.rectangle(sx, sy, w, h, {
          restitution: 0.25,
          friction: 0.65,
          density: 0.005,
          chamfer: { radius: 10 },
          label: `${id}:magnet`,
        });
        Composite.add(this.engine.world, body);
        break;
      }
    }

    const prop: PropEntity = {
      id,
      propType,
      body,
      composite,
      extraBodies,
      width: w,
      height: h,
      color,
      scale: 1,
      fuseTimer,
      isFrozen: false,
      isOnFire: false,
      fireTimer: 0,
      bounceAnim: 0,
      pinnedConstraint: null,
    };

    // If balloon spawned near a character, auto-tie it to their head/torso!
    if (propType === 'balloon') {
      const nearest = this.findNearestCharacter(sx, sy, 120);
      if (nearest) {
        const tie = Constraint.create({
          bodyA: nearest.headBody,
          pointA: { x: 0, y: -12 * nearest.scale },
          bodyB: body,
          pointB: { x: 0, y: 20 },
          length: 65,
          stiffness: 0.15,
          damping: 0.08,
        });
        Composite.add(this.engine.world, tie);
        prop.attachedToCharId = nearest.id;
        prop.attachedConstraint = tie;
        this.makeCharacterSpeak(nearest, 'Я взлетаю! 🎈', 2.0);
      }
    }

    // If jetpack spawned near a character, auto-equip it!
    if (propType === 'jetpack') {
      const nearest = this.findNearestCharacter(sx, sy, 100);
      if (nearest && !nearest.hasJetpack) {
        nearest.hasJetpack = true;
        nearest.jetpackTimer = 8;
        this.makeCharacterSpeak(nearest, 'ПОЕХАЛИ!! 🚀', 2.5);
        Composite.remove(this.engine.world, body);
        sound.playPop(1.3);
        return nearest.id;
      }
    }

    this.props.push(prop);
    sound.playPop(0.85 + Math.random() * 0.25);
    this.updateBoomboxAudio();
    this.pushStats();
    return id;
  }

  private updateBoomboxAudio() {
    const hasBoombox = this.props.some((p) => p.propType === 'boombox');
    sound.setBoomboxPlaying(hasBoombox && !this.paused);
  }

  // --- Collision Events ---
  private setupCollisionEvents() {
    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      for (const pair of event.pairs) {
        const { bodyA, bodyB } = pair;
        const relVel = Vector.magnitude(Vector.sub(bodyA.velocity, bodyB.velocity));

        // Trampoline bounce!
        const checkTrampoline = (trampBody: Matter.Body, other: Matter.Body) => {
          if (!trampBody.label.endsWith(':trampoline') || other.isStatic) return;
          if (other.position.y < trampBody.position.y + 8) {
            Body.setVelocity(other, {
              x: other.velocity.x * 1.15,
              y: -Math.max(17, Math.min(28, Math.abs(other.velocity.y) * 1.4 + 14)),
            });
            const prop = this.props.find((p) => p.body === trampBody);
            if (prop) prop.bounceAnim = 1;
            sound.playBoing();
            this.spawnBurstParticles(other.position.x, trampBody.position.y - 10, '#4ade80', 10);

            const ch = this.findCharacterByBody(other);
            if (ch && Math.random() < 0.45) {
              this.makeCharacterSpeak(ch, 'Уииии! 🤸', 1.6);
            }
          }
        };
        checkTrampoline(bodyA, bodyB);
        checkTrampoline(bodyB, bodyA);

        // Jetpack pickup on collision
        const checkJetpack = (jpBody: Matter.Body, other: Matter.Body) => {
          if (!jpBody.label.endsWith(':jetpack')) return;
          const ch = this.findCharacterByBody(other);
          const prop = this.props.find((p) => p.body === jpBody);
          if (ch && prop && !ch.hasJetpack) {
            ch.hasJetpack = true;
            ch.jetpackTimer = 8;
            this.makeCharacterSpeak(ch, 'Джетпак! 🚀', 2.0);
            this.removeProp(prop.id);
          }
        };
        checkJetpack(bodyA, bodyB);
        checkJetpack(bodyB, bodyA);

        // TNT Barrel impact explosion
        if (relVel > 10.5) {
          const checkTnt = (b: Matter.Body) => {
            if (!b.label.endsWith(':barrel_tnt')) return;
            const prop = this.props.find((p) => p.body === b);
            if (prop) {
              const pos = { ...prop.body.position };
              this.removeProp(prop.id);
              this.explode(pos.x, pos.y, 260, 0.24);
            }
          };
          checkTnt(bodyA);
          checkTnt(bodyB);
        }

        // Pie splat!
        const checkPie = (pieBody: Matter.Body, other: Matter.Body) => {
          if (!pieBody.label.endsWith(':pie') || relVel < 5) return;
          const prop = this.props.find((p) => p.body === pieBody);
          if (!prop) return;
          const ch = this.findCharacterByBody(other);
          this.spawnBurstParticles(pieBody.position.x, pieBody.position.y, '#fef3c7', 16);
          sound.playPop(0.6);
          if (ch) {
            this.makeCharacterSpeak(ch, 'Вкусный торт! 🍰', 2.0);
            ch.stunTimer = Math.max(ch.stunTimer, 0.8);
          }
          this.removeProp(prop.id);
        };
        checkPie(bodyA, bodyB);
        checkPie(bodyB, bodyA);

        // Heavy bonk impact on characters
        if (relVel > 8.5) {
          const chA = this.findCharacterByBody(bodyA);
          const chB = this.findCharacterByBody(bodyB);
          const applyBonk = (ch: CharacterEntity, pt: Point2D) => {
            if (ch.isFrozen && relVel > 12) {
              ch.isFrozen = false;
              this.spawnBurstParticles(pt.x, pt.y, '#7dd3fc', 18);
              sound.playFreeze();
            }
            if (relVel > 12) {
              ch.stunTimer = Math.max(ch.stunTimer, 1.5);
              ch.moodEmoji = '💫';
              ch.moodTimer = 1.6;
              this.spawnBurstParticles(pt.x, pt.y, '#facc15', 7);
              sound.playBonk(Math.min(1, relVel / 22));
            }
          };
          if (chA && chA !== chB) applyBonk(chA, bodyA.position);
          if (chB && chB !== chA) applyBonk(chB, bodyB.position);
        }
      }
    });
  }

  // --- Explosions & Forces ---
  public explode(x: number, y: number, radius = 250, power = 0.22) {
    sound.playExplosion();
    this.shakeIntensity = Math.min(22, this.shakeIntensity + 14);

    // Expanding shockwave ring
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 16,
      color: '#fb923c',
      alpha: 0.95,
      life: 0.42,
      maxLife: 0.42,
      gravity: 0,
      kind: 'ring',
    });

    // Fire & smoke burst
    for (let i = 0; i < 36; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 14;
      const isSmoke = i % 3 === 0;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (isSmoke ? 2 : 0),
        size: isSmoke ? 12 + Math.random() * 18 : 5 + Math.random() * 10,
        color: isSmoke
          ? '#64748b'
          : ['#fef08a', '#fb923c', '#ef4444', '#f97316'][Math.floor(Math.random() * 4)],
        alpha: 1,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
        gravity: isSmoke ? -0.06 : 0.16,
        kind: isSmoke ? 'smoke' : 'circle',
      });
    }

    // Apply radial blast impulse to all dynamic bodies
    const allBodies = Composite.allBodies(this.engine.world);
    const chainTnts: PropEntity[] = [];

    for (const b of allBodies) {
      if (b.isStatic) continue;
      const dx = b.position.x - x;
      const dy = b.position.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius && dist > 1) {
        const falloff = 1 - dist / radius;
        const f = power * falloff * b.mass * 0.12;
        Body.applyForce(b, b.position, {
          x: (dx / dist) * f,
          y: (dy / dist) * f - falloff * 0.04 * b.mass,
        });

        const ch = this.findCharacterByBody(b);
        if (ch) {
          ch.stunTimer = Math.max(ch.stunTimer, 2.2);
          ch.isFrozen = false;
          if (falloff > 0.55 && Math.random() < 0.45) {
            ch.isOnFire = true;
            ch.fireTimer = 4;
          }
          ch.moodEmoji = '😵';
          ch.moodTimer = 2.2;
          if (Math.random() < 0.5) {
            this.makeCharacterSpeak(ch, 'БУУУМ!! 💥', 1.8);
          }
        }

        if (b.label.endsWith(':barrel_tnt') && falloff > 0.25) {
          const prop = this.props.find((p) => p.body === b);
          if (prop && !chainTnts.includes(prop)) chainTnts.push(prop);
        }
      }
    }

    // Chain-detonate nearby TNT barrels with a cool slight delay
    chainTnts.forEach((p, idx) => {
      setTimeout(() => {
        if (this.props.includes(p)) {
          const pos = { ...p.body.position };
          this.removeProp(p.id);
          this.explode(pos.x, pos.y, 240, 0.22);
        }
      }, 110 + idx * 70);
    });
  }

  public spawnConfettiBurst(x: number, y: number, count = 42) {
    sound.playConfetti();
    const colors = ['#f43f5e', '#38bdf8', '#facc15', '#4ade80', '#a855f7', '#fb923c', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const spd = 4 + Math.random() * 11;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2,
        size: 6 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: 1.8 + Math.random() * 1.4,
        maxLife: 3.2,
        gravity: 0.12,
        kind: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.3,
      });
    }
  }

  private spawnBurstParticles(x: number, y: number, color: string, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 5,
        color,
        alpha: 1,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        gravity: 0.12,
        kind: 'circle',
      });
    }
  }

  // --- Queries & Entity Helpers ---
  private findCharacterByBody(body: Matter.Body): CharacterEntity | undefined {
    const prefix = body.label.split(':')[0];
    if (!prefix.startsWith('ent_')) return undefined;
    return this.characters.find((c) => c.id === prefix);
  }

  private findPropByBody(body: Matter.Body): PropEntity | undefined {
    const prefix = body.label.split(':')[0];
    if (!prefix.startsWith('prop_')) return undefined;
    return this.props.find((p) => p.id === prefix);
  }

  private findNearestCharacter(x: number, y: number, maxDist: number): CharacterEntity | null {
    let best: CharacterEntity | null = null;
    let bestD = maxDist;
    for (const c of this.characters) {
      const d = Math.hypot(c.mainBody.position.x - x, c.mainBody.position.y - y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private queryBodyAt(x: number, y: number, includeStatic = false): Matter.Body | null {
    const bodies = Composite.allBodies(this.engine.world).filter(
      (b) => (includeStatic || !b.isStatic) && b.label !== 'wall' && b.label !== 'floor'
    );
    const hits = Matter.Query.point(bodies, { x, y });
    if (hits.length > 0) return hits[hits.length - 1];

    // Forgiving radius pickup for easier grabbing on touch/mouse
    let closest: Matter.Body | null = null;
    let minD = 26;
    for (const b of bodies) {
      const d = Math.hypot(b.position.x - x, b.position.y - y);
      if (d < minD) {
        minD = d;
        closest = b;
      }
    }
    return closest;
  }

  // --- Entity Manipulation API (called from UI Inspector & Tools) ---
  public makeCharacterSpeak(charOrId: CharacterEntity | string, text: string, duration = 3.2) {
    const ch =
      typeof charOrId === 'string'
        ? this.characters.find((c) => c.id === charOrId)
        : charOrId;
    if (!ch) return;
    ch.speechText = text;
    ch.speechTimer = duration;
    sound.playVoiceBlip();
  }

  public setCharacterHat(charId: string, hat: HatId) {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return;
    ch.hat = hat;
    sound.playPop(1.25);
    this.spawnBurstParticles(ch.headBody.position.x, ch.headBody.position.y - 16, '#facc15', 10);
  }

  public setCharacterAiMode(charId: string, mode: AiMode) {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return;
    ch.aiMode = mode;
  }

  public toggleCharacterJetpack(charId: string) {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return;
    ch.hasJetpack = !ch.hasJetpack;
    ch.jetpackTimer = ch.hasJetpack ? 10 : 0;
    if (ch.hasJetpack) {
      this.makeCharacterSpeak(ch, 'Взлетаем! 🚀', 2.0);
    }
  }

  public toggleCharacterFreeze(charId: string) {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return;
    ch.isFrozen = !ch.isFrozen;
    if (ch.isFrozen) {
      ch.isOnFire = false;
      sound.playFreeze();
    }
  }

  public scaleCharacter(charId: string, factor: number) {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return;
    const nextScale = Math.max(0.45, Math.min(2.4, ch.scale * factor));
    const ratio = nextScale / ch.scale;
    if (Math.abs(ratio - 1) < 0.005) return;

    const anchor = { ...ch.mainBody.position };
    const bodies = Composite.allBodies(ch.composite);
    for (const b of bodies) {
      Body.scale(b, ratio, ratio);
      const dx = (b.position.x - anchor.x) * ratio;
      const dy = (b.position.y - anchor.y) * ratio;
      Body.setPosition(b, { x: anchor.x + dx, y: anchor.y + dy });
    }
    const constraints = Composite.allConstraints(ch.composite);
    for (const c of constraints) {
      if (c.pointA) {
        c.pointA.x *= ratio;
        c.pointA.y *= ratio;
      }
      if (c.pointB) {
        c.pointB.x *= ratio;
        c.pointB.y *= ratio;
      }
      if (c.length) {
        c.length *= ratio;
      }
    }
    ch.scale = nextScale;
    sound.playResize(ratio > 1);
  }

  public cloneCharacter(charId: string) {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return;
    this.spawnCharacter(
      ch.blueprint,
      ch.mainBody.position.x + 55,
      ch.mainBody.position.y - 20,
      ch.scale
    );
  }

  public removeCharacter(charId: string) {
    const idx = this.characters.findIndex((c) => c.id === charId);
    if (idx === -1) return;
    const ch = this.characters[idx];
    this.spawnBurstParticles(ch.mainBody.position.x, ch.mainBody.position.y, '#94a3b8', 14);
    if (ch.pinnedConstraint) {
      Composite.remove(this.engine.world, ch.pinnedConstraint);
    }
    // Remove any links attached to its bodies
    const bodySet = new Set(Composite.allBodies(ch.composite));
    this.removeLinksForBodies(bodySet);
    // Remove attached balloon strings
    for (const p of this.props) {
      if (p.attachedToCharId === charId && p.attachedConstraint) {
        Composite.remove(this.engine.world, p.attachedConstraint);
        p.attachedConstraint = undefined;
        p.attachedToCharId = undefined;
      }
    }
    Composite.remove(this.engine.world, ch.composite);
    this.characters.splice(idx, 1);
    sound.playPop(0.7);
    this.pushStats();
  }

  public removeProp(propId: string) {
    const idx = this.props.findIndex((p) => p.id === propId);
    if (idx === -1) return;
    const p = this.props[idx];
    if (p.pinnedConstraint) Composite.remove(this.engine.world, p.pinnedConstraint);
    if (p.attachedConstraint) Composite.remove(this.engine.world, p.attachedConstraint);

    const bodySet = new Set<Matter.Body>([p.body, ...(p.extraBodies ?? [])]);
    this.removeLinksForBodies(bodySet);

    if (p.composite) {
      Composite.remove(this.engine.world, p.composite);
    } else {
      Composite.remove(this.engine.world, p.body);
    }
    this.props.splice(idx, 1);
    this.updateBoomboxAudio();
    this.pushStats();
  }

  private removeLinksForBodies(bodySet: Set<Matter.Body>) {
    this.links = this.links.filter((l) => {
      const hit =
        (l.constraint.bodyA && bodySet.has(l.constraint.bodyA)) ||
        (l.constraint.bodyB && bodySet.has(l.constraint.bodyB));
      if (hit) {
        Composite.remove(this.engine.world, l.constraint);
        return false;
      }
      return true;
    });
  }

  public clearAll(keepCharacters = false) {
    for (const l of this.links) {
      Composite.remove(this.engine.world, l.constraint);
    }
    this.links = [];

    for (const p of [...this.props]) {
      this.removeProp(p.id);
    }
    if (!keepCharacters) {
      for (const c of [...this.characters]) {
        this.removeCharacter(c.id);
      }
    }
    this.particles = [];
    this.onSelectEntity?.(null);
    this.pushStats();
  }

  public partyTime() {
    this.spawnConfettiBurst(this.width * 0.25, this.height * 0.35, 36);
    this.spawnConfettiBurst(this.width * 0.5, this.height * 0.25, 42);
    this.spawnConfettiBurst(this.width * 0.75, this.height * 0.35, 36);
    for (const c of this.characters) {
      c.aiMode = 'dance';
      const hats = HAT_LIST.filter((h) => h.id !== 'none');
      c.hat = hats[Math.floor(Math.random() * hats.length)].id;
      Body.setVelocity(c.mainBody, { x: (Math.random() - 0.5) * 6, y: -9 });
      this.makeCharacterSpeak(c, 'ВЕЧЕРИНКА!! 🎉', 2.8);
    }
  }

  public takeScreenshot(): string {
    return this.canvas.toDataURL('image/png');
  }

  // --- Pointer Input Handlers ---
  private getLocalPoint(clientX: number, clientY: number): Point2D {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  public handlePointerDown(clientX: number, clientY: number, button = 0) {
    this.clearLongPress();
    const pt = this.getLocalPoint(clientX, clientY);
    this.pointer = pt;
    this.pointerStart = { ...pt };
    this.pointerDown = true;

    // Right click -> inspect entity popover!
    if (button === 2) {
      this.selectEntityAt(pt.x, pt.y, clientX, clientY);
      return;
    }

    // Close inspector on normal canvas click
    this.onSelectEntity?.(null);

    const body = this.queryBodyAt(pt.x, pt.y, true);

    // Touch-friendly double-tap & long-press to inspect entities in grab mode
    if (this.tool === 'grab' && body) {
      const now = performance.now();
      const tapDist = Math.hypot(pt.x - this.lastTapPos.x, pt.y - this.lastTapPos.y);
      if (now - this.lastTapTime < 340 && tapDist < 32) {
        this.lastTapTime = 0;
        this.pointerDown = false;
        this.selectEntityAt(pt.x, pt.y, clientX, clientY);
        return;
      }
      this.lastTapTime = now;
      this.lastTapPos = { ...pt };

      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        if (!this.pointerDown) return;
        const moved = Math.hypot(
          this.pointer.x - this.pointerStart.x,
          this.pointer.y - this.pointerStart.y
        );
        if (moved < 14) {
          if (this.grabConstraint) {
            Composite.remove(this.engine.world, this.grabConstraint);
            this.grabConstraint = null;
          }
          this.grabbedBody = null;
          this.pointerDown = false;
          this.selectEntityAt(this.pointer.x, this.pointer.y, clientX, clientY);
        }
      }, 480);
    } else {
      this.lastTapTime = 0;
    }

    switch (this.tool) {
      case 'grab': {
        if (body && !body.isStatic) {
          this.grabbedBody = body;
          const localPt = Vector.rotate(Vector.sub(pt, body.position), -body.angle);
          this.grabConstraint = Constraint.create({
            pointA: { ...pt },
            bodyB: body,
            pointB: localPt,
            stiffness: 0.25,
            damping: 0.12,
            length: 0,
          });
          Composite.add(this.engine.world, this.grabConstraint);
          const ch = this.findCharacterByBody(body);
          if (ch && Math.random() < 0.35) {
            this.makeCharacterSpeak(ch, 'Эй, аккуратнее!', 1.5);
          }
        } else if (body && body.isStatic) {
          // Allow dragging static platforms/ramps directly!
          this.grabbedBody = body;
        }
        break;
      }

      case 'rope':
      case 'spring': {
        this.linkStartWorld = { ...pt };
        if (body && !body.isStatic) {
          this.linkStartBody = body;
          this.linkStartLocal = Vector.rotate(Vector.sub(pt, body.position), -body.angle);
        } else {
          this.linkStartBody = null;
          this.linkStartLocal = null;
        }
        break;
      }

      case 'pin': {
        if (body && !body.isStatic) {
          const ch = this.findCharacterByBody(body);
          const prop = this.findPropByBody(body);
          if (ch) {
            if (ch.pinnedConstraint) {
              Composite.remove(this.engine.world, ch.pinnedConstraint);
              ch.pinnedConstraint = null;
              sound.playPop(0.8);
            } else {
              const localPt = Vector.rotate(Vector.sub(pt, body.position), -body.angle);
              ch.pinnedConstraint = Constraint.create({
                pointA: { ...pt },
                bodyB: body,
                pointB: localPt,
                stiffness: 0.9,
                length: 0,
              });
              Composite.add(this.engine.world, ch.pinnedConstraint);
              sound.playPop(1.4);
            }
          } else if (prop) {
            if (prop.pinnedConstraint) {
              Composite.remove(this.engine.world, prop.pinnedConstraint);
              prop.pinnedConstraint = null;
              sound.playPop(0.8);
            } else {
              const localPt = Vector.rotate(Vector.sub(pt, body.position), -body.angle);
              prop.pinnedConstraint = Constraint.create({
                pointA: { ...pt },
                bodyB: body,
                pointB: localPt,
                stiffness: 0.9,
                length: 0,
              });
              Composite.add(this.engine.world, prop.pinnedConstraint);
              sound.playPop(1.4);
            }
          }
        }
        break;
      }

      case 'bomb': {
        this.spawnProp('bomb', pt.x, pt.y);
        break;
      }

      case 'confetti': {
        this.spawnConfettiBurst(pt.x, pt.y, 40);
        break;
      }

      case 'cannon': {
        const launchPie = Math.random() < 0.45;
        const originX = pt.x < this.width / 2 ? 30 : this.width - 30;
        const originY = this.height - 60;
        const id = this.spawnProp(launchPie ? 'pie' : 'bowling', originX, originY);
        const prop = this.props.find((p) => p.id === id);
        if (prop) {
          const dx = pt.x - originX;
          const dy = pt.y - originY;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const speed = Math.min(34, 16 + dist * 0.025);
          Body.setVelocity(prop.body, {
            x: (dx / dist) * speed,
            y: (dy / dist) * speed - 4,
          });
          sound.playBonk(0.9);
          this.spawnBurstParticles(originX, originY, '#fb923c', 12);
        }
        break;
      }

      case 'speech': {
        const ch = (body && this.findCharacterByBody(body)) || this.findNearestCharacter(pt.x, pt.y, 90);
        if (ch) {
          if (this.onRequestSpeech) {
            this.onRequestSpeech(ch.id, ch.blueprint.name);
          } else {
            const phrase = FUNNY_PHRASES[Math.floor(Math.random() * FUNNY_PHRASES.length)];
            this.makeCharacterSpeak(ch, phrase);
          }
        }
        break;
      }

      case 'hat': {
        const ch = (body && this.findCharacterByBody(body)) || this.findNearestCharacter(pt.x, pt.y, 90);
        if (ch) {
          const idx = HAT_LIST.findIndex((h) => h.id === ch.hat);
          const next = HAT_LIST[(idx + 1) % HAT_LIST.length].id;
          this.setCharacterHat(ch.id, next);
        }
        break;
      }

      case 'clone': {
        const ch = (body && this.findCharacterByBody(body)) || this.findNearestCharacter(pt.x, pt.y, 90);
        if (ch) {
          this.cloneCharacter(ch.id);
        } else if (body) {
          const prop = this.findPropByBody(body);
          if (prop && prop.propType !== 'bomb' && prop.propType !== 'pie') {
            this.spawnProp(prop.propType, prop.body.position.x + 50, prop.body.position.y - 20);
          }
        }
        break;
      }

      case 'delete': {
        if (body) {
          const ch = this.findCharacterByBody(body);
          if (ch) {
            this.removeCharacter(ch.id);
            return;
          }
          const prop = this.findPropByBody(body);
          if (prop) {
            this.removeProp(prop.id);
            return;
          }
        }
        // Also delete nearest rope/spring if clicking near one
        for (let i = this.links.length - 1; i >= 0; i--) {
          const l = this.links[i];
          const a = l.constraint.bodyA
            ? Vector.add(l.constraint.bodyA.position, Vector.rotate(l.constraint.pointA, l.constraint.bodyA.angle))
            : l.constraint.pointA;
          const b = l.constraint.bodyB
            ? Vector.add(l.constraint.bodyB.position, Vector.rotate(l.constraint.pointB, l.constraint.bodyB.angle))
            : l.constraint.pointB;
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;
          if (Math.hypot(pt.x - midX, pt.y - midY) < 35) {
            Composite.remove(this.engine.world, l.constraint);
            this.links.splice(i, 1);
            sound.playPop(0.7);
            break;
          }
        }
        break;
      }
    }
  }

  public handlePointerMove(clientX: number, clientY: number) {
    const pt = this.getLocalPoint(clientX, clientY);
    this.pointer = pt;

    if (
      this.longPressTimer !== null &&
      Math.hypot(pt.x - this.pointerStart.x, pt.y - this.pointerStart.y) > 12
    ) {
      this.clearLongPress();
    }

    if (this.grabConstraint) {
      this.grabConstraint.pointA = { ...pt };
    } else if (this.pointerDown && this.tool === 'grab' && this.grabbedBody?.isStatic) {
      Body.setPosition(this.grabbedBody, pt);
    }
  }

  public handlePointerUp(clientX: number, clientY: number) {
    this.clearLongPress();
    const pt = this.getLocalPoint(clientX, clientY);
    this.pointer = pt;

    if (this.grabConstraint) {
      Composite.remove(this.engine.world, this.grabConstraint);
      this.grabConstraint = null;
    }

    if ((this.tool === 'rope' || this.tool === 'spring') && this.linkStartWorld) {
      const endBody = this.queryBodyAt(pt.x, pt.y, false);
      const dist = Math.hypot(pt.x - this.linkStartWorld.x, pt.y - this.linkStartWorld.y);
      if (dist > 15 && (this.linkStartBody || endBody) && this.linkStartBody !== endBody) {
        const isSpring = this.tool === 'spring';
        const c = Constraint.create({
          bodyA: this.linkStartBody ?? undefined,
          pointA: this.linkStartBody ? this.linkStartLocal! : { ...this.linkStartWorld },
          bodyB: endBody ?? undefined,
          pointB: endBody
            ? Vector.rotate(Vector.sub(pt, endBody.position), -endBody.angle)
            : { ...pt },
          length: isSpring ? dist * 0.72 : dist,
          stiffness: isSpring ? 0.045 : 0.45,
          damping: isSpring ? 0.05 : 0.1,
        });
        Composite.add(this.engine.world, c);
        this.links.push({
          id: `link_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          kind: isSpring ? 'spring' : 'rope',
          constraint: c,
        });
        sound.playPop(isSpring ? 1.3 : 1.0);
      }
      this.linkStartBody = null;
      this.linkStartLocal = null;
      this.linkStartWorld = null;
    }

    this.grabbedBody = null;
    this.pointerDown = false;
  }

  public handleDoubleClick(clientX: number, clientY: number) {
    const pt = this.getLocalPoint(clientX, clientY);
    this.selectEntityAt(pt.x, pt.y, clientX, clientY);
  }

  private selectEntityAt(x: number, y: number, screenX: number, screenY: number) {
    const body = this.queryBodyAt(x, y, true);
    if (!body) {
      this.onSelectEntity?.(null);
      return;
    }
    const ch = this.findCharacterByBody(body);
    if (ch) {
      this.onSelectEntity?.({
        id: ch.id,
        kind: 'character',
        name: ch.blueprint.name,
        aiMode: ch.aiMode,
        hat: ch.hat,
        scale: ch.scale,
        isFrozen: ch.isFrozen,
        isOnFire: ch.isOnFire,
        hasJetpack: ch.hasJetpack,
        isPinned: !!ch.pinnedConstraint,
        screenX,
        screenY,
      });
      return;
    }
    const prop = this.findPropByBody(body);
    if (prop) {
      this.onSelectEntity?.({
        id: prop.id,
        kind: 'prop',
        name: prop.propType,
        isFrozen: prop.isFrozen,
        isPinned: !!prop.pinnedConstraint,
        screenX,
        screenY,
      });
    }
  }

  // --- Continuous Held-Tool Effects ---
  private updateActiveTool(dt: number) {
    if (!this.pointerDown) return;
    this.toolActionCooldown -= dt;
    const { x, y } = this.pointer;

    if (this.tool === 'blackhole') {
      const radius = 340;
      const bodies = Composite.allBodies(this.engine.world);
      for (const b of bodies) {
        if (b.isStatic) continue;
        const dx = x - b.position.x;
        const dy = y - b.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist < radius && dist > 12) {
          const pull = (1 - dist / radius) * 0.0042 * b.mass;
          // Slight tangential swirl!
          Body.applyForce(b, b.position, {
            x: (dx / dist) * pull - (dy / dist) * pull * 0.35,
            y: (dy / dist) * pull + (dx / dist) * pull * 0.35,
          });
        }
      }
      if (Math.random() < 0.7) {
        const ang = Math.random() * Math.PI * 2;
        const r = 45 + Math.random() * 110;
        this.particles.push({
          x: x + Math.cos(ang) * r,
          y: y + Math.sin(ang) * r,
          vx: -Math.cos(ang) * 4.5 - Math.sin(ang) * 2.5,
          vy: -Math.sin(ang) * 4.5 + Math.cos(ang) * 2.5,
          size: 3 + Math.random() * 3,
          color: Math.random() > 0.5 ? '#c084fc' : '#38bdf8',
          alpha: 0.9,
          life: 0.4,
          maxLife: 0.4,
          gravity: 0,
          kind: 'circle',
        });
      }
    } else if (this.tool === 'fan') {
      let dirX = x - this.pointerStart.x;
      let dirY = y - this.pointerStart.y;
      const len = Math.hypot(dirX, dirY);
      if (len < 12) {
        dirX = 1;
        dirY = -0.25;
      } else {
        dirX /= len;
        dirY /= len;
      }

      const bodies = Composite.allBodies(this.engine.world);
      for (const b of bodies) {
        if (b.isStatic) continue;
        const dx = b.position.x - x;
        const dy = b.position.y - y;
        const proj = dx * dirX + dy * dirY;
        const perp = Math.abs(-dx * dirY + dy * dirX);
        if (proj > -20 && proj < 380 && perp < 130) {
          const strength = (1 - proj / 380) * 0.0045 * b.mass;
          Body.applyForce(b, b.position, { x: dirX * strength, y: dirY * strength });
        }
      }

      for (let i = 0; i < 2; i++) {
        const spread = (Math.random() - 0.5) * 70;
        this.particles.push({
          x: x - dirY * spread,
          y: y + dirX * spread,
          vx: dirX * (13 + Math.random() * 6),
          vy: dirY * (13 + Math.random() * 6),
          size: 3 + Math.random() * 3,
          color: '#e0f2fe',
          alpha: 0.65,
          life: 0.35,
          maxLife: 0.35,
          gravity: 0,
          kind: 'circle',
        });
      }
    } else if (this.tool === 'zap') {
      sound.playZap();
      const target = this.findNearestCharacter(x, y, 220);
      const endPt = target ? target.mainBody.position : { x: x + (Math.random() - 0.5) * 120, y: y + (Math.random() - 0.5) * 120 };
      // Jagged bolt
      const pts: Point2D[] = [{ x, y }];
      const segs = 7;
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        pts.push({
          x: x + (endPt.x - x) * t + (Math.random() - 0.5) * 28,
          y: y + (endPt.y - y) * t + (Math.random() - 0.5) * 28,
        });
      }
      pts.push({ ...endPt });
      this.lightningArcs.push({ points: pts, life: 0.12 });

      if (target) {
        target.electrifiedTimer = 0.6;
        target.stunTimer = Math.max(target.stunTimer, 1.2);
        target.moodEmoji = '⚡';
        target.moodTimer = 1.0;
        const bodies = Composite.allBodies(target.composite);
        for (const b of bodies) {
          Body.setVelocity(b, {
            x: b.velocity.x + (Math.random() - 0.5) * 7,
            y: b.velocity.y + (Math.random() - 0.5) * 7 - 1.2,
          });
        }
        if (Math.random() < 0.08) {
          this.makeCharacterSpeak(target, 'БЗЗЗЗ!! ⚡', 1.4);
        }
      }
    } else if (this.tool === 'fire') {
      for (let i = 0; i < 3; i++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 24,
          y: y + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.5) * 3.5,
          vy: -2 - Math.random() * 4,
          size: 7 + Math.random() * 10,
          color: ['#fef08a', '#fb923c', '#ef4444'][Math.floor(Math.random() * 3)],
          alpha: 0.9,
          life: 0.4 + Math.random() * 0.25,
          maxLife: 0.65,
          gravity: -0.05,
          kind: 'circle',
        });
      }
      for (const ch of this.characters) {
        if (Math.hypot(ch.mainBody.position.x - x, ch.mainBody.position.y - y) < 80) {
          ch.isFrozen = false;
          if (!ch.isOnFire) {
            this.makeCharacterSpeak(ch, 'ГОРЮ!! 🔥', 2.0);
          }
          ch.isOnFire = true;
          ch.fireTimer = 5.5;
        }
      }
      for (const p of [...this.props]) {
        if (Math.hypot(p.body.position.x - x, p.body.position.y - y) < 75) {
          p.isFrozen = false;
          if (p.propType === 'barrel_tnt') {
            const pos = { ...p.body.position };
            this.removeProp(p.id);
            this.explode(pos.x, pos.y, 250, 0.24);
          } else {
            p.isOnFire = true;
            p.fireTimer = 5;
          }
        }
      }
    } else if (this.tool === 'water') {
      for (let i = 0; i < 4; i++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 18,
          y: y + (Math.random() - 0.5) * 18,
          vx: (Math.random() - 0.5) * 5,
          vy: 1 + Math.random() * 4,
          size: 5 + Math.random() * 6,
          color: Math.random() > 0.3 ? '#38bdf8' : '#bae6fd',
          alpha: 0.85,
          life: 0.55,
          maxLife: 0.55,
          gravity: 0.25,
          kind: 'circle',
        });
      }
      for (const ch of this.characters) {
        const d = Math.hypot(ch.mainBody.position.x - x, ch.mainBody.position.y - y);
        if (d < 95) {
          if (ch.isOnFire) {
            ch.isOnFire = false;
            this.makeCharacterSpeak(ch, 'Фух, спасибо! 💧', 1.8);
          }
          Body.applyForce(ch.mainBody, ch.mainBody.position, {
            x: (ch.mainBody.position.x - x) * 0.0005,
            y: 0.003,
          });
        }
      }
      for (const p of this.props) {
        if (Math.hypot(p.body.position.x - x, p.body.position.y - y) < 85) {
          p.isOnFire = false;
        }
      }
    } else if (this.tool === 'freeze') {
      if (Math.random() < 0.7) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 30,
          y: y + (Math.random() - 0.5) * 30,
          vx: (Math.random() - 0.5) * 2.5,
          vy: (Math.random() - 0.5) * 2.5,
          size: 4 + Math.random() * 6,
          color: '#7dd3fc',
          alpha: 0.9,
          life: 0.45,
          maxLife: 0.45,
          gravity: 0.02,
          kind: 'circle',
        });
      }
      for (const ch of this.characters) {
        if (Math.hypot(ch.mainBody.position.x - x, ch.mainBody.position.y - y) < 85) {
          if (!ch.isFrozen) {
            ch.isFrozen = true;
            ch.isOnFire = false;
            sound.playFreeze();
            this.makeCharacterSpeak(ch, 'Брррр! ❄️', 1.8);
          }
        }
      }
      for (const p of this.props) {
        if (Math.hypot(p.body.position.x - x, p.body.position.y - y) < 75 && !p.isFrozen) {
          p.isFrozen = true;
          p.isOnFire = false;
          sound.playFreeze();
        }
      }
    } else if ((this.tool === 'grow' || this.tool === 'shrink') && this.toolActionCooldown <= 0) {
      this.toolActionCooldown = 0.07;
      const factor = this.tool === 'grow' ? 1.07 : 0.93;
      const ch = this.findNearestCharacter(x, y, 100);
      if (ch) {
        this.scaleCharacter(ch.id, factor);
        this.spawnBurstParticles(
          ch.mainBody.position.x,
          ch.mainBody.position.y,
          this.tool === 'grow' ? '#4ade80' : '#f472b6',
          5
        );
      } else {
        const b = this.queryBodyAt(x, y, false);
        const prop = b ? this.findPropByBody(b) : undefined;
        if (prop && !prop.composite) {
          const next = Math.max(0.45, Math.min(2.3, prop.scale * factor));
          const ratio = next / prop.scale;
          Body.scale(prop.body, ratio, ratio);
          prop.width *= ratio;
          prop.height *= ratio;
          prop.scale = next;
          sound.playResize(ratio > 1);
        }
      }
    }
  }

  // --- Character AI & Active Ragdoll Muscle Controller ---
  private updateCharacters(dt: number) {
    const boomboxes = this.props.filter((p) => p.propType === 'boombox');

    for (const ch of this.characters) {
      if (ch.stunTimer > 0) ch.stunTimer = Math.max(0, ch.stunTimer - dt);
      if (ch.electrifiedTimer > 0) ch.electrifiedTimer = Math.max(0, ch.electrifiedTimer - dt);
      if (ch.speechTimer > 0) {
        ch.speechTimer -= dt;
        if (ch.speechTimer <= 0) ch.speechText = null;
      }
      if (ch.moodTimer > 0) {
        ch.moodTimer -= dt;
        if (ch.moodTimer <= 0) ch.moodEmoji = null;
      }

      // Freeze effect: heavy damping & stiff limbs
      if (ch.isFrozen) {
        const bodies = Composite.allBodies(ch.composite);
        for (const b of bodies) {
          Body.setAngularVelocity(b, b.angularVelocity * 0.6);
          Body.setVelocity(b, { x: b.velocity.x * 0.96, y: b.velocity.y * 0.98 });
        }
        continue;
      }

      // Fire effect: flame particles & panic!
      if (ch.isOnFire) {
        ch.fireTimer -= dt;
        if (ch.fireTimer <= 0) {
          ch.isOnFire = false;
        } else if (Math.random() < 0.65) {
          this.particles.push({
            x: ch.mainBody.position.x + (Math.random() - 0.5) * 32 * ch.scale,
            y: ch.mainBody.position.y - 10 * ch.scale,
            vx: (Math.random() - 0.5) * 2,
            vy: -2.2 - Math.random() * 2.5,
            size: 6 + Math.random() * 7,
            color: Math.random() > 0.4 ? '#fb923c' : '#fef08a',
            alpha: 0.9,
            life: 0.35,
            maxLife: 0.35,
            gravity: -0.05,
            kind: 'circle',
          });
        }
      }

      // Jetpack propulsion!
      if (ch.hasJetpack) {
        ch.jetpackTimer -= dt;
        if (ch.jetpackTimer <= 0) {
          ch.hasJetpack = false;
        } else {
          const thrust = 0.0046 * ch.mainBody.mass;
          Body.applyForce(ch.mainBody, ch.mainBody.position, {
            x: Math.sin(this.time * 2.4 + ch.walkPhase) * thrust * 0.45,
            y: -thrust * 1.15,
          });
          this.particles.push({
            x: ch.mainBody.position.x,
            y: ch.mainBody.position.y + 18 * ch.scale,
            vx: (Math.random() - 0.5) * 2.2,
            vy: 4 + Math.random() * 3,
            size: 5 + Math.random() * 6,
            color: Math.random() > 0.35 ? '#38bdf8' : '#fef08a',
            alpha: 0.9,
            life: 0.3,
            maxLife: 0.3,
            gravity: 0.04,
            kind: 'circle',
          });
        }
      }

      // Skip active muscle control if grabbed, stunned, pinned, or pure ragdoll
      const isGrabbed =
        this.grabbedBody && Composite.allBodies(ch.composite).includes(this.grabbedBody);
      if (isGrabbed || ch.stunTimer > 0 || ch.aiMode === 'ragdoll') continue;

      // Determine effective behavior (near boombox -> dance! on fire -> panic!)
      let mode: AiMode = ch.aiMode;
      if (ch.isOnFire) {
        mode = 'flee';
      } else if (
        boomboxes.some(
          (bb) =>
            Math.hypot(
              bb.body.position.x - ch.mainBody.position.x,
              bb.body.position.y - ch.mainBody.position.y
            ) < 280
        )
      ) {
        mode = 'dance';
      }

      // Keep torso upright smoothly!
      const uprightTorque = -ch.mainBody.angle * 0.14 - ch.mainBody.angularVelocity * 0.22;
      Body.setAngularVelocity(
        ch.mainBody,
        Math.max(-0.25, Math.min(0.25, ch.mainBody.angularVelocity + uprightTorque))
      );

      // Gentle upward lift when feet are near floor to stand tall
      const nearFloor = ch.mainBody.position.y > this.height - 155 * ch.scale;
      if (nearFloor && this.gravityMode !== 'zero' && this.gravityMode !== 'inverted') {
        const desiredH = this.height - 88 * ch.scale;
        const heightErr = ch.mainBody.position.y - desiredH;
        if (heightErr > 0) {
          Body.applyForce(ch.mainBody, ch.mainBody.position, {
            x: 0,
            y: -Math.min(0.012, heightErr * 0.00018) * ch.mainBody.mass,
          });
        }
      }

      // Behavior logic
      ch.aiTimer -= dt;
      let moveDir = 0;
      let wantsJump = false;

      if (mode === 'wander') {
        if (ch.aiTimer <= 0) {
          ch.aiTimer = 1.4 + Math.random() * 2.4;
          const r = Math.random();
          ch.aiDir = r < 0.35 ? -1 : r < 0.7 ? 1 : 0;
          if (Math.random() < 0.22) wantsJump = true;
          if (Math.random() < 0.12 && !ch.speechText) {
            this.makeCharacterSpeak(
              ch,
              FUNNY_PHRASES[Math.floor(Math.random() * FUNNY_PHRASES.length)],
              2.4
            );
          }
        }
        if (ch.mainBody.position.x < 90) ch.aiDir = 1;
        if (ch.mainBody.position.x > this.width - 90) ch.aiDir = -1;
        moveDir = ch.aiDir;
      } else if (mode === 'follow') {
        const dx = this.pointer.x - ch.mainBody.position.x;
        if (Math.abs(dx) > 45) moveDir = Math.sign(dx);
        if (this.pointer.y < ch.mainBody.position.y - 110 && Math.random() < 0.025) wantsJump = true;
      } else if (mode === 'flee') {
        const dx = ch.mainBody.position.x - this.pointer.x;
        moveDir = ch.isOnFire
          ? ch.aiDir || 1
          : Math.abs(dx) < 340
            ? Math.sign(dx || 1)
            : 0;
        if (ch.mainBody.position.x < 70) ch.aiDir = 1;
        if (ch.mainBody.position.x > this.width - 70) ch.aiDir = -1;
        if (Math.random() < 0.04) wantsJump = true;
      } else if (mode === 'fight') {
        // Find nearest other character
        let rival: CharacterEntity | null = null;
        let bestD = Infinity;
        for (const other of this.characters) {
          if (other.id === ch.id) continue;
          const d = Math.hypot(
            other.mainBody.position.x - ch.mainBody.position.x,
            other.mainBody.position.y - ch.mainBody.position.y
          );
          if (d < bestD) {
            bestD = d;
            rival = other;
          }
        }
        if (rival) {
          const dx = rival.mainBody.position.x - ch.mainBody.position.x;
          moveDir = Math.sign(dx);
          if (bestD < 75 * ch.scale && ch.aiTimer <= 0) {
            ch.aiTimer = 0.9;
            // Playful bonk!
            Body.setVelocity(rival.mainBody, {
              x: Math.sign(dx) * 9.5,
              y: -5.5,
            });
            rival.stunTimer = 0.65;
            this.spawnBurstParticles(
              (ch.mainBody.position.x + rival.mainBody.position.x) / 2,
              ch.mainBody.position.y - 10,
              '#fbbf24',
              8
            );
            sound.playBonk(0.6);
            if (Math.random() < 0.4) {
              this.makeCharacterSpeak(ch, 'Получай! 💥', 1.4);
            }
          }
        }
      } else if (mode === 'chat') {
        let friend: CharacterEntity | null = null;
        let bestD = Infinity;
        for (const other of this.characters) {
          if (other.id === ch.id) continue;
          const d = Math.hypot(
            other.mainBody.position.x - ch.mainBody.position.x,
            other.mainBody.position.y - ch.mainBody.position.y
          );
          if (d < bestD) {
            bestD = d;
            friend = other;
          }
        }
        if (friend) {
          const dx = friend.mainBody.position.x - ch.mainBody.position.x;
          if (bestD > 110) {
            moveDir = Math.sign(dx) * 0.7;
          } else if (ch.aiTimer <= 0) {
            ch.aiTimer = 3.2 + Math.random() * 2.5;
            const phrase = FUNNY_PHRASES[Math.floor(Math.random() * FUNNY_PHRASES.length)];
            this.makeCharacterSpeak(ch, phrase, 2.8);
          }
        }
      } else if (mode === 'dance') {
        ch.walkPhase += dt * 11;
        if (Math.sin(ch.walkPhase) > 0.92 && nearFloor) {
          Body.setVelocity(ch.mainBody, {
            x: Math.cos(ch.walkPhase * 0.5) * 3.5,
            y: -5.2,
          });
        }
        if (Math.random() < 0.05) {
          this.particles.push({
            x: ch.headBody.position.x + (Math.random() - 0.5) * 30,
            y: ch.headBody.position.y - 26 * ch.scale,
            vx: (Math.random() - 0.5) * 1.2,
            vy: -1.4 - Math.random() * 0.8,
            size: 16,
            color: ['#f472b6', '#38bdf8', '#facc15', '#a855f7'][Math.floor(Math.random() * 4)],
            alpha: 1,
            life: 1.1,
            maxLife: 1.1,
            gravity: -0.01,
            kind: 'text',
            text: Math.random() > 0.5 ? '♪' : '♫',
          });
        }
      }

      if (moveDir !== 0) {
        ch.facing = moveDir > 0 ? 1 : -1;
        const speedBoost = ch.isOnFire || mode === 'flee' ? 1.65 : mode === 'fight' ? 1.35 : 1;
        const targetVx = moveDir * 3.4 * speedBoost;
        const vxDiff = targetVx - ch.mainBody.velocity.x;
        Body.applyForce(ch.mainBody, ch.mainBody.position, {
          x: vxDiff * 0.00055 * ch.mainBody.mass,
          y: 0,
        });
        ch.walkPhase += dt * 8 * speedBoost;
      }

      if (wantsJump && nearFloor) {
        Body.setVelocity(ch.mainBody, { x: ch.mainBody.velocity.x, y: -9.5 });
      }

      // Animate ragdoll limbs!
      if (ch.parts.leftLeg && ch.parts.rightLeg && ch.parts.leftArm && ch.parts.rightArm) {
        const swing = mode === 'dance' ? Math.sin(ch.walkPhase) * 0.95 : moveDir !== 0 ? Math.sin(ch.walkPhase) * 0.55 : 0;
        const armSwing =
          mode === 'dance'
            ? -2.2 + Math.sin(ch.walkPhase) * 0.75
            : ch.isOnFire
              ? -2.5 + Math.sin(this.time * 18) * 0.5
              : -swing * 0.8;

        const driveAngle = (body: Matter.Body, targetAngle: number, k = 0.09) => {
          const diff = targetAngle - body.angle;
          Body.setAngularVelocity(body, body.angularVelocity * 0.75 + diff * k);
        };

        driveAngle(ch.parts.leftLeg, (ch.initialAngles.leftLeg ?? 0) + swing);
        driveAngle(ch.parts.rightLeg, (ch.initialAngles.rightLeg ?? 0) - swing);
        driveAngle(ch.parts.leftArm, (ch.initialAngles.leftArm ?? 0) + armSwing);
        driveAngle(ch.parts.rightArm, (ch.initialAngles.rightArm ?? 0) - armSwing);
      } else if (moveDir !== 0 && nearFloor && Math.random() < 0.04) {
        // Whole-body character cute hop!
        Body.setVelocity(ch.mainBody, { x: ch.mainBody.velocity.x, y: -5.2 });
      }
    }
  }

  // --- Props Simulation (Balloons, Bombs, Cars, Magnets, Boomboxes) ---
  private updateProps(dt: number) {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      if (p.bounceAnim > 0) p.bounceAnim = Math.max(0, p.bounceAnim - dt * 4);

      if (p.isFrozen) {
        Body.setVelocity(p.body, { x: p.body.velocity.x * 0.92, y: p.body.velocity.y * 0.96 });
        continue;
      }

      // Helium balloon buoyancy!
      if (p.propType === 'balloon') {
        Body.applyForce(p.body, p.body.position, {
          x: Math.sin(this.time * 2 + i) * 0.00004,
          y: -0.0022 * p.body.mass,
        });
      }

      // Ticking bomb fuse
      if (p.propType === 'bomb' && p.fuseTimer !== undefined) {
        p.fuseTimer -= dt;
        if (Math.random() < 0.7) {
          this.particles.push({
            x: p.body.position.x + Math.sin(p.body.angle) * 16,
            y: p.body.position.y - Math.cos(p.body.angle) * 18,
            vx: (Math.random() - 0.5) * 3,
            vy: -2 - Math.random() * 2,
            size: 3 + Math.random() * 3,
            color: Math.random() > 0.4 ? '#fef08a' : '#f97316',
            alpha: 1,
            life: 0.22,
            maxLife: 0.22,
            gravity: 0.08,
            kind: 'circle',
          });
        }
        if (p.fuseTimer <= 0) {
          const pos = { ...p.body.position };
          this.removeProp(p.id);
          this.explode(pos.x, pos.y, 260, 0.25);
          continue;
        }
      }

      // Motorized car wheels
      if (p.propType === 'car' && p.extraBodies) {
        for (const w of p.extraBodies) {
          if (Math.abs(w.angularVelocity) < 0.35) {
            Body.setAngularVelocity(w, w.angularVelocity + 0.025);
          }
        }
        // Bounce car direction softly at edges
        if (p.body.position.x > this.width - 110) {
          for (const w of p.extraBodies) Body.setAngularVelocity(w, -0.32);
        }
      }

      // Magnet pulls nearby dynamic objects
      if (p.propType === 'magnet') {
        const bodies = Composite.allBodies(this.engine.world);
        for (const b of bodies) {
          if (b.isStatic || b === p.body) continue;
          const dx = p.body.position.x - b.position.x;
          const dy = p.body.position.y - b.position.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 32 && dist < 240) {
            const f = (1 - dist / 240) * 0.0014 * b.mass;
            Body.applyForce(b, b.position, { x: (dx / dist) * f, y: (dy / dist) * f });
          }
        }
      }

      // Boombox music note particles
      if (p.propType === 'boombox' && Math.random() < 0.08) {
        this.particles.push({
          x: p.body.position.x + (Math.random() - 0.5) * 60,
          y: p.body.position.y - 26,
          vx: (Math.random() - 0.5) * 1.4,
          vy: -1.6,
          size: 16,
          color: ['#c084fc', '#38bdf8', '#f472b6'][Math.floor(Math.random() * 3)],
          alpha: 1,
          life: 1.0,
          maxLife: 1.0,
          gravity: -0.01,
          kind: 'text',
          text: Math.random() > 0.5 ? '♪' : '♫',
        });
      }

      // Burning prop
      if (p.isOnFire) {
        p.fireTimer -= dt;
        if (p.fireTimer <= 0) {
          p.isOnFire = false;
        } else if (Math.random() < 0.5) {
          this.particles.push({
            x: p.body.position.x + (Math.random() - 0.5) * p.width * 0.6,
            y: p.body.position.y - p.height * 0.3,
            vx: (Math.random() - 0.5) * 1.6,
            vy: -2.2 - Math.random() * 2,
            size: 6 + Math.random() * 7,
            color: Math.random() > 0.4 ? '#fb923c' : '#fef08a',
            alpha: 0.9,
            life: 0.35,
            maxLife: 0.35,
            gravity: -0.05,
            kind: 'circle',
          });
        }
      }
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.kind === 'ring') {
        pt.size += dt * 620;
        pt.alpha = pt.life / pt.maxLife;
      } else {
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += pt.gravity;
        if (pt.kind === 'confetti') {
          pt.vx *= 0.985;
          pt.rotation = (pt.rotation ?? 0) + (pt.vRot ?? 0.1);
        }
        pt.alpha = Math.min(1, (pt.life / pt.maxLife) * 1.3);
      }
    }

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) {
        this.lightningArcs.splice(i, 1);
      }
    }

    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 36);
    }
  }

  // --- Main Loop ---
  private start() {
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      if (!this.paused) {
        const dt = this.slowMo ? rawDt * 0.28 : rawDt;
        this.time += dt;
        this.updateActiveTool(dt);
        this.updateCharacters(dt);
        this.updateProps(dt);
        const fixedStepMs = 1000 / 60;
        this.engine.timing.timeScale = this.slowMo ? 0.28 : 1;
        this.physicsAccumMs = Math.min(50, this.physicsAccumMs + rawDt * 1000);
        while (this.physicsAccumMs >= fixedStepMs) {
          Engine.update(this.engine, fixedStepMs);
          this.physicsAccumMs -= fixedStepMs;
        }
        this.updateParticles(dt);
      }

      this.render();

      if (now - this.lastStatsPush > 450) {
        this.lastStatsPush = now;
        this.pushStats();
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private pushStats() {
    this.onStats?.({
      characterCount: this.characters.length,
      propCount: this.props.length,
      fps: this.currentFps,
    });
  }

  // --- Rendering ---
  private render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Screen shake
    if (this.shakeIntensity > 0.2) {
      ctx.translate(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity
      );
    }

    this.renderBackground(ctx);
    this.renderLinks(ctx);
    this.renderProps(ctx);
    this.renderCharacters(ctx);
    this.renderToolOverlay(ctx);
    this.renderParticles(ctx);

    ctx.restore();
  }

  private renderBackground(ctx: CanvasRenderingContext2D) {
    const w = this.width;
    const h = this.height;

    if (this.theme === 'custom_photo' && this.customBgImg) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      const img = this.customBgImg;
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      // Slight vignette so cutout characters pop clearly
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.fillRect(0, 0, w, h);
      return;
    }

    if (this.theme === 'lab') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0b1120');
      grad.addColorStop(1, '#111827');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Blueprint grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.065)';
      ctx.lineWidth = 1;
      const step = 44;
      ctx.beginPath();
      for (let x = 0; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Floor strip
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, h - 10, w, 10);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.fillRect(0, h - 10, w, 2);
    } else if (this.theme === 'park') {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0ea5e9');
      sky.addColorStop(0.65, '#bae6fd');
      sky.addColorStop(1, '#dcfce7');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sun
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(w - 120, 95, 48, 0, Math.PI * 2);
      ctx.fill();

      // Soft clouds
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 320 + this.time * 12) % (w + 200)) - 100;
        const cy = 80 + (i % 2) * 55;
        ctx.beginPath();
        ctx.arc(cx, cy, 28, 0, Math.PI * 2);
        ctx.arc(cx + 25, cy - 10, 32, 0, Math.PI * 2);
        ctx.arc(cx + 52, cy, 25, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rolling hills & grass floor
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(w * 0.25, h + 40, w * 0.45, 160, 0, 0, Math.PI * 2);
      ctx.ellipse(w * 0.78, h + 50, w * 0.45, 180, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(0, h - 18, w, 18);
    } else if (this.theme === 'space' || this.theme === 'moon') {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#020617');
      bg.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Stars
      for (let i = 0; i < 95; i++) {
        const sx = (i * 211) % w;
        const sy = (i * 127) % h;
        const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(this.time * 1.5 + i));
        ctx.fillStyle = `rgba(255,255,255,${twinkle.toFixed(2)})`;
        ctx.fillRect(sx, sy, (i % 3) + 1, (i % 3) + 1);
      }

      // Planet
      ctx.fillStyle = this.theme === 'moon' ? '#38bdf8' : '#a855f7';
      ctx.beginPath();
      ctx.arc(w * 0.8, 120, 54, 0, Math.PI * 2);
      ctx.fill();

      if (this.theme === 'moon') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(0, h - 22, w, 22);
        ctx.fillStyle = '#334155';
        for (let i = 0; i < 8; i++) {
          ctx.beginPath();
          ctx.ellipse(80 + i * 160, h - 10, 26, 6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (this.theme === 'disco') {
      ctx.fillStyle = '#090418';
      ctx.fillRect(0, 0, w, h);

      // Moving neon spotlights
      const colors = ['rgba(236,72,153,0.16)', 'rgba(56,189,248,0.16)', 'rgba(168,85,247,0.16)'];
      for (let i = 0; i < 3; i++) {
        const bx = w * (0.2 + i * 0.3);
        const swing = Math.sin(this.time * (1.8 + i * 0.4) + i) * 240;
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + swing - 110, h);
        ctx.lineTo(bx + swing + 110, h);
        ctx.closePath();
        ctx.fill();
      }

      // Glowing disco tiles on floor
      const tileW = 64;
      for (let x = 0; x < w; x += tileW) {
        const hue = ((x * 0.5 + this.time * 120) % 360 + 360) % 360;
        ctx.fillStyle = `hsla(${hue}, 85%, 55%, 0.65)`;
        ctx.fillRect(x + 2, h - 16, tileW - 4, 14);
      }
    }
  }

  private renderLinks(ctx: CanvasRenderingContext2D) {
    // Draw user ropes & springs
    for (const l of this.links) {
      const a = l.constraint.bodyA
        ? Vector.add(l.constraint.bodyA.position, Vector.rotate(l.constraint.pointA, l.constraint.bodyA.angle))
        : l.constraint.pointA;
      const b = l.constraint.bodyB
        ? Vector.add(l.constraint.bodyB.position, Vector.rotate(l.constraint.pointB, l.constraint.bodyB.angle))
        : l.constraint.pointB;

      ctx.save();
      if (l.kind === 'rope') {
        ctx.strokeStyle = '#fcd34d';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      } else {
        // Zig-zag coil spring
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / dist;
        const ny = dx / dist;
        const coils = 10;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        for (let i = 1; i < coils; i++) {
          const t = i / coils;
          const side = i % 2 === 0 ? 9 : -9;
          ctx.lineTo(a.x + dx * t + nx * side, a.y + dy * t + ny * side);
        }
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw balloon strings
    for (const p of this.props) {
      if (p.propType === 'balloon' && p.attachedConstraint && p.attachedConstraint.bodyA) {
        const a = Vector.add(
          p.attachedConstraint.bodyA.position,
          Vector.rotate(p.attachedConstraint.pointA, p.attachedConstraint.bodyA.angle)
        );
        const b = p.body.position;
        ctx.strokeStyle = 'rgba(226,232,240,0.75)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y + 20);
        ctx.stroke();
      }
    }
  }

  private renderProps(ctx: CanvasRenderingContext2D) {
    for (const p of this.props) {
      ctx.save();
      const { x, y } = p.body.position;

      if (p.propType === 'car' && p.extraBodies) {
        // Chassis
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.body.angle);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.roundRect(-p.width / 2, -16, p.width, 30, 10);
        ctx.fill();
        // Windshield cabin
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.roundRect(-24, -36, 52, 22, 8);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Headlight
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(p.width / 2 - 4, -4, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Wheels
        for (const w of p.extraBodies) {
          ctx.save();
          ctx.translate(w.position.x, w.position.y);
          ctx.rotate(w.angle);
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(0, 0, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-10, 0);
          ctx.lineTo(10, 0);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
        continue;
      }

      ctx.translate(x, y);
      ctx.rotate(p.body.angle);

      switch (p.propType) {
        case 'trampoline': {
          const squish = p.bounceAnim * 6;
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-p.width / 2 + 8, 2, 10, 14);
          ctx.fillRect(p.width / 2 - 18, 2, 10, 14);
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.roundRect(-p.width / 2, -p.height / 2 + squish, p.width, p.height - 6, 8);
          ctx.fill();
          ctx.fillStyle = '#86efac';
          ctx.fillRect(-p.width / 2 + 12, -p.height / 2 + 3 + squish, p.width - 24, 5);
          break;
        }
        case 'crate': {
          ctx.fillStyle = '#b45309';
          ctx.beginPath();
          ctx.roundRect(-p.width / 2, -p.height / 2, p.width, p.height, 4);
          ctx.fill();
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-p.width / 2 + 4, -p.height / 2 + 4);
          ctx.lineTo(p.width / 2 - 4, p.height / 2 - 4);
          ctx.moveTo(p.width / 2 - 4, -p.height / 2 + 4);
          ctx.lineTo(-p.width / 2 + 4, p.height / 2 - 4);
          ctx.stroke();
          break;
        }
        case 'barrel_tnt': {
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.roundRect(-p.width / 2, -p.height / 2, p.width, p.height, 6);
          ctx.fill();
          ctx.fillStyle = '#facc15';
          ctx.fillRect(-p.width / 2, -11, p.width, 22);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 14px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('TNT', 0, 1);
          break;
        }
        case 'bomb': {
          const pulse = p.fuseTimer && p.fuseTimer < 0.8 ? 1 + Math.sin(this.time * 28) * 0.12 : 1;
          ctx.scale(pulse, pulse);
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(0, 0, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = p.fuseTimer && p.fuseTimer < 0.8 ? '#ef4444' : '#475569';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          // Shine
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.beginPath();
          ctx.arc(-6, -6, 4.5, 0, Math.PI * 2);
          ctx.fill();
          // Fuse
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, -18);
          ctx.quadraticCurveTo(8, -26, 12, -22);
          ctx.stroke();
          break;
        }
        case 'pie': {
          ctx.fillStyle = '#d97706';
          ctx.fillRect(-p.width / 2, 0, p.width, 8);
          ctx.fillStyle = '#fef3c7';
          ctx.beginPath();
          ctx.ellipse(0, 0, p.width / 2, 10, 0, Math.PI, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(0, -9, 3.5, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'ball': {
          const r = p.width / 2;
          const slices = ['#f43f5e', '#facc15', '#38bdf8', '#ffffff'];
          for (let s = 0; s < 4; s++) {
            ctx.fillStyle = slices[s];
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, r, (s * Math.PI) / 2, ((s + 1) * Math.PI) / 2);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, 5, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'bowling': {
          const r = p.width / 2;
          ctx.fillStyle = '#1e1b4b';
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#6366f1';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#020617';
          ctx.beginPath();
          ctx.arc(-5, -6, 3, 0, Math.PI * 2);
          ctx.arc(5, -6, 3, 0, Math.PI * 2);
          ctx.arc(0, 2, 3, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'balloon': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, 21, 25, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.32)';
          ctx.beginPath();
          ctx.ellipse(-7, -8, 5, 9, -0.4, 0, Math.PI * 2);
          ctx.fill();
          // Knot
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(-4, 24);
          ctx.lineTo(4, 24);
          ctx.lineTo(0, 29);
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'jetpack': {
          ctx.fillStyle = '#0284c7';
          ctx.beginPath();
          ctx.roundRect(-16, -22, 14, 42, 6);
          ctx.roundRect(2, -22, 14, 42, 6);
          ctx.fill();
          ctx.fillStyle = '#facc15';
          ctx.fillRect(-14, -6, 28, 10);
          break;
        }
        case 'boombox': {
          const beat = 1 + Math.sin(this.time * 14) * 0.06;
          ctx.scale(beat, beat);
          ctx.fillStyle = '#1e1b4b';
          ctx.beginPath();
          ctx.roundRect(-p.width / 2, -p.height / 2, p.width, p.height, 8);
          ctx.fill();
          ctx.strokeStyle = '#c084fc';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          // Speakers
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(-22, 4, 15, 0, Math.PI * 2);
          ctx.arc(22, 4, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(-22, 4, 8 + Math.sin(this.time * 16) * 2, 0, Math.PI * 2);
          ctx.arc(22, 4, 8 + Math.sin(this.time * 16) * 2, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'platform':
        case 'ramp': {
          ctx.fillStyle = p.propType === 'ramp' ? '#0284c7' : '#475569';
          ctx.beginPath();
          ctx.roundRect(-p.width / 2, -p.height / 2, p.width, p.height, 6);
          ctx.fill();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 2;
          ctx.stroke();
          break;
        }
        case 'magnet': {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.arc(0, -4, 18, Math.PI, 0);
          ctx.lineTo(18, 16);
          ctx.moveTo(-18, -4);
          ctx.lineTo(-18, 16);
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(-24, 12, 12, 10);
          ctx.fillRect(12, 12, 12, 10);
          break;
        }
      }

      // Ice overlay if frozen
      if (p.isFrozen) {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-p.width / 2 - 4, -p.height / 2 - 4, p.width + 8, p.height + 8, 8);
        ctx.fill();
        ctx.stroke();
      }

      // Pin marker
      if (p.pinnedConstraint) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderCharacters(ctx: CanvasRenderingContext2D) {
    const drawOrder: PartKey[] = ['leftLeg', 'rightLeg', 'leftArm', 'torso', 'rightArm', 'head'];

    for (const ch of this.characters) {
      const targetH = ch.baseHeight * ch.scale;

      // Jetpack behind torso
      if (ch.hasJetpack) {
        ctx.save();
        ctx.translate(ch.mainBody.position.x, ch.mainBody.position.y);
        ctx.rotate(ch.mainBody.angle);
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.roundRect(-22 * ch.scale, -18 * ch.scale, 44 * ch.scale, 36 * ch.scale, 8 * ch.scale);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-16 * ch.scale, -6 * ch.scale, 32 * ch.scale, 8 * ch.scale);
        ctx.restore();
      }

      if (ch.blueprint.mode === 'ragdoll' && ch.blueprint.parts && ch.images.parts) {
        for (const key of drawOrder) {
          const body = ch.parts[key];
          const partMeta = ch.blueprint.parts[key];
          const img = ch.images.parts[key];
          if (!body || !partMeta || !img || !img.complete) continue;

          ctx.save();
          ctx.translate(body.position.x, body.position.y);
          ctx.rotate(body.angle - (ch.initialAngles[key] ?? 0));

          if (ch.electrifiedTimer > 0) {
            ctx.translate((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
          }

          const drawW = partMeta.width * targetH;
          const drawH = partMeta.height * targetH;
          const ox = -partMeta.pivotX * drawW;
          const oy = -partMeta.pivotY * drawH;

          ctx.drawImage(img, ox, oy, drawW, drawH);

          if (ch.isFrozen) {
            ctx.fillStyle = 'rgba(125, 211, 252, 0.35)';
            ctx.fillRect(ox, oy, drawW, drawH);
          }
          ctx.restore();
        }
      } else {
        // Whole-body character
        const img = ch.images.full;
        if (img.complete) {
          const aspect = ch.blueprint.width / Math.max(1, ch.blueprint.height);
          const drawH = targetH;
          const drawW = targetH * aspect;
          ctx.save();
          ctx.translate(ch.mainBody.position.x, ch.mainBody.position.y);
          ctx.rotate(ch.mainBody.angle);
          if (ch.electrifiedTimer > 0) {
            ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
          }
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
        }
      }

      // Ice block casing around frozen character
      if (ch.isFrozen) {
        ctx.save();
        ctx.translate(ch.mainBody.position.x, ch.mainBody.position.y);
        ctx.rotate(ch.mainBody.angle);
        const bw = 72 * ch.scale;
        const bh = targetH * 0.92;
        ctx.fillStyle = 'rgba(125, 211, 252, 0.32)';
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 12);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Hat / Accessory on head!
      if (ch.hat !== 'none') {
        this.renderHat(ctx, ch);
      }

      // Pin visual
      if (ch.pinnedConstraint) {
        const pt = ch.pinnedConstraint.pointA;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      // Mood emoji or stun stars
      if (ch.moodEmoji) {
        ctx.save();
        ctx.font = `${Math.round(22 * ch.scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(
          ch.moodEmoji,
          ch.headBody.position.x + 22 * ch.scale,
          ch.headBody.position.y - 26 * ch.scale
        );
        ctx.restore();
      }

      // Comic Speech Bubble
      if (ch.speechText) {
        this.renderSpeechBubble(ctx, ch);
      }
    }
  }

  private renderHat(ctx: CanvasRenderingContext2D, ch: CharacterEntity) {
    const s = ch.scale;
    ctx.save();
    ctx.translate(ch.headBody.position.x, ch.headBody.position.y);
    ctx.rotate(ch.headBody.angle);

    const topY = ch.blueprint.mode === 'ragdoll' ? -24 * s : -ch.baseHeight * 0.44 * s;
    const faceY = ch.blueprint.mode === 'ragdoll' ? -2 * s : -ch.baseHeight * 0.2 * s;

    if (ch.hat === 'crown') {
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18 * s, topY + 6 * s);
      ctx.lineTo(-20 * s, topY - 12 * s);
      ctx.lineTo(-8 * s, topY - 3 * s);
      ctx.lineTo(0, topY - 16 * s);
      ctx.lineTo(8 * s, topY - 3 * s);
      ctx.lineTo(20 * s, topY - 12 * s);
      ctx.lineTo(18 * s, topY + 6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (ch.hat === 'sunglasses') {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.roundRect(-20 * s, faceY - 5 * s, 17 * s, 11 * s, 3 * s);
      ctx.roundRect(3 * s, faceY - 5 * s, 17 * s, 11 * s, 3 * s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3 * s, faceY);
      ctx.lineTo(3 * s, faceY);
      ctx.stroke();
    } else if (ch.hat === 'party') {
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.moveTo(-15 * s, topY + 6 * s);
      ctx.lineTo(0, topY - 26 * s);
      ctx.lineTo(15 * s, topY + 6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, topY - 27 * s, 5 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (ch.hat === 'halo') {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4 * s;
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(0, topY - 10 * s, 20 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else if (ch.hat === 'horns') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(-14 * s, topY + 4 * s);
      ctx.quadraticCurveTo(-24 * s, topY - 12 * s, -10 * s, topY - 18 * s);
      ctx.lineTo(-4 * s, topY + 2 * s);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(14 * s, topY + 4 * s);
      ctx.quadraticCurveTo(24 * s, topY - 12 * s, 10 * s, topY - 18 * s);
      ctx.lineTo(4 * s, topY + 2 * s);
      ctx.fill();
    } else if (ch.hat === 'cowboy') {
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.ellipse(0, topY + 4 * s, 30 * s, 7 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-15 * s, topY - 16 * s, 30 * s, 20 * s, 6 * s);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-15 * s, topY - 2 * s, 30 * s, 4 * s);
    } else if (ch.hat === 'astronaut') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4 * s;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.beginPath();
      ctx.arc(0, faceY + 2 * s, 28 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderSpeechBubble(ctx: CanvasRenderingContext2D, ch: CharacterEntity) {
    const text = ch.speechText!;
    ctx.save();
    ctx.font = '600 13px Inter, sans-serif';
    const metrics = ctx.measureText(text);
    const padX = 11;
    const boxW = metrics.width + padX * 2;
    const boxH = 28;
    const bx = Math.max(
      10,
      Math.min(this.width - boxW - 10, ch.headBody.position.x - boxW / 2)
    );
    const by = Math.max(12, ch.headBody.position.y - 54 * ch.scale - boxH);

    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 12);
    ctx.fill();

    // Pointer triangle
    ctx.shadowBlur = 0;
    const tipX = Math.max(bx + 12, Math.min(bx + boxW - 12, ch.headBody.position.x));
    ctx.beginPath();
    ctx.moveTo(tipX - 6, by + boxH - 1);
    ctx.lineTo(tipX + 6, by + boxH - 1);
    ctx.lineTo(tipX, by + boxH + 7);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + boxW / 2, by + boxH / 2 + 0.5);
    ctx.restore();
  }

  private renderToolOverlay(ctx: CanvasRenderingContext2D) {
    // Active drag rope/spring preview
    if (this.pointerDown && (this.tool === 'rope' || this.tool === 'spring') && this.linkStartWorld) {
      ctx.save();
      ctx.strokeStyle = this.tool === 'spring' ? '#38bdf8' : '#fcd34d';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(this.linkStartWorld.x, this.linkStartWorld.y);
      ctx.lineTo(this.pointer.x, this.pointer.y);
      ctx.stroke();
      ctx.restore();
    }

    // Active Black Hole visual
    if (this.pointerDown && this.tool === 'blackhole') {
      ctx.save();
      const { x, y } = this.pointer;
      const g = ctx.createRadialGradient(x, y, 6, x, y, 80);
      g.addColorStop(0, '#020617');
      g.addColorStop(0.35, 'rgba(139, 92, 246, 0.85)');
      g.addColorStop(0.7, 'rgba(56, 189, 248, 0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 80, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Lightning bolts
    for (const arc of this.lightningArcs) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      arc.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D) {
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.alpha));
      if (pt.kind === 'ring') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 6 * pt.alpha;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'confetti') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rotation ?? 0);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size * 0.55);
      } else if (pt.kind === 'text' && pt.text) {
        ctx.font = `bold ${pt.size}px sans-serif`;
        ctx.fillStyle = pt.color;
        ctx.textAlign = 'center';
        ctx.fillText(pt.text, pt.x, pt.y);
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
