import { DEFAULT_RIG, type CharacterBlueprint } from '../types';
import { buildBlueprintFromCropped } from './cutout';

export interface SamplePhoto {
  id: string;
  title: string;
  subtitle: string;
  dataUrl: string;
}

function drawStylizedCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  h: number,
  style: {
    skin: string;
    hair: string;
    shirt: string;
    pants: string;
    shoes: string;
    accent?: string;
    accessory?: 'glasses' | 'hat' | 'helmet' | 'cape' | 'ears' | 'antenna';
    smile?: 'big' | 'cool' | 'surprised';
  }
) {
  const s = h / 240;
  ctx.save();
  ctx.translate(cx, topY);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Optional cape behind
  if (style.accessory === 'cape') {
    ctx.fillStyle = style.accent || '#ef4444';
    ctx.beginPath();
    ctx.moveTo(-26, 72);
    ctx.lineTo(26, 72);
    ctx.lineTo(48, 178);
    ctx.lineTo(-48, 178);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Legs
  ctx.lineWidth = 20;
  ctx.strokeStyle = style.pants;
  ctx.beginPath();
  ctx.moveTo(-15, 138);
  ctx.lineTo(-22, 212);
  ctx.moveTo(15, 138);
  ctx.lineTo(22, 212);
  ctx.stroke();

  // Shoes
  ctx.fillStyle = style.shoes;
  ctx.beginPath();
  ctx.ellipse(-26, 222, 16, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(26, 222, 16, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Arms
  ctx.lineWidth = 17;
  ctx.strokeStyle = style.shirt;
  ctx.beginPath();
  ctx.moveTo(-26, 82);
  ctx.lineTo(-56, 128);
  ctx.moveTo(26, 82);
  ctx.lineTo(56, 128);
  ctx.stroke();

  // Hands
  ctx.fillStyle = style.skin;
  ctx.beginPath();
  ctx.arc(-58, 132, 10, 0, Math.PI * 2);
  ctx.arc(58, 132, 10, 0, Math.PI * 2);
  ctx.fill();

  // Torso
  ctx.fillStyle = style.shirt;
  ctx.beginPath();
  ctx.roundRect(-28, 70, 56, 76, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Emblem on shirt
  if (style.accent) {
    ctx.fillStyle = style.accent;
    ctx.beginPath();
    ctx.arc(0, 102, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Neck
  ctx.fillStyle = style.skin;
  ctx.fillRect(-8, 56, 16, 18);

  // Cat/Fox ears behind head
  if (style.accessory === 'ears') {
    ctx.fillStyle = style.hair;
    ctx.beginPath();
    ctx.moveTo(-24, 24);
    ctx.lineTo(-34, -6);
    ctx.lineTo(-6, 12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(24, 24);
    ctx.lineTo(34, -6);
    ctx.lineTo(6, 12);
    ctx.closePath();
    ctx.fill();
  }

  // Alien/Robot antenna
  if (style.accessory === 'antenna') {
    ctx.strokeStyle = style.accent || '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, -14);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, -17, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head
  ctx.fillStyle = style.skin;
  ctx.beginPath();
  ctx.arc(0, 34, 29, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.25)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Hair
  if (style.accessory !== 'helmet') {
    ctx.fillStyle = style.hair;
    ctx.beginPath();
    ctx.arc(0, 26, 30, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-16, 16, 12, 0, Math.PI * 2);
    ctx.arc(12, 14, 13, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-10, 33, 4.2, 0, Math.PI * 2);
  ctx.arc(10, 33, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-8.5, 31.5, 1.5, 0, Math.PI * 2);
  ctx.arc(11.5, 31.5, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Cheeks
  ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-18, 41, 5, 3, 0, 0, Math.PI * 2);
  ctx.ellipse(18, 41, 5, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Smile
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (style.smile === 'surprised') {
    ctx.arc(0, 46, 5, 0, Math.PI * 2);
  } else if (style.smile === 'cool') {
    ctx.moveTo(-9, 45);
    ctx.quadraticCurveTo(2, 50, 11, 43);
  } else {
    ctx.arc(0, 42, 9, 0.15 * Math.PI, 0.85 * Math.PI);
  }
  ctx.stroke();

  // Sunglasses
  if (style.accessory === 'glasses') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-24, 25, 20, 13, 4);
    ctx.roundRect(4, 25, 20, 13, 4);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, 30);
    ctx.lineTo(4, 30);
    ctx.stroke();
  }

  // Astronaut visor helmet
  if (style.accessory === 'helmet') {
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 33, 35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.fill();
  }

  // Hat
  if (style.accessory === 'hat') {
    ctx.fillStyle = style.accent || '#f59e0b';
    ctx.beginPath();
    ctx.ellipse(0, 10, 34, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-18, -14, 36, 24, 8);
    ctx.fill();
  }

  ctx.restore();
}

let cachedBuiltIns: CharacterBlueprint[] | null = null;

export function getBuiltInCharacters(): CharacterBlueprint[] {
  if (cachedBuiltIns) return cachedBuiltIns;

  const defs = [
    {
      name: 'Макс',
      style: {
        skin: '#fed7aa',
        hair: '#451a03',
        shirt: '#3b82f6',
        pants: '#1e293b',
        shoes: '#ef4444',
        accent: '#facc15',
        accessory: 'glasses' as const,
        smile: 'cool' as const,
      },
    },
    {
      name: 'Алиса',
      style: {
        skin: '#ffedd5',
        hair: '#ec4899',
        shirt: '#a855f7',
        pants: '#312e81',
        shoes: '#f472b6',
        accent: '#fde047',
        accessory: 'ears' as const,
        smile: 'big' as const,
      },
    },
    {
      name: 'Супер-Бро',
      style: {
        skin: '#fdba74',
        hair: '#1e293b',
        shirt: '#0ea5e9',
        pants: '#1d4ed8',
        shoes: '#dc2626',
        accent: '#ef4444',
        accessory: 'cape' as const,
        smile: 'big' as const,
      },
    },
    {
      name: 'Космо-Бот',
      style: {
        skin: '#cbd5e1',
        hair: '#64748b',
        shirt: '#f8fafc',
        pants: '#475569',
        shoes: '#f97316',
        accent: '#22d3ee',
        accessory: 'antenna' as const,
        smile: 'surprised' as const,
      },
    },
  ];

  cachedBuiltIns = defs.map((d) => {
    const c = document.createElement('canvas');
    c.width = 180;
    c.height = 250;
    const ctx = c.getContext('2d')!;
    drawStylizedCharacter(ctx, 90, 14, 226, d.style);
    return buildBlueprintFromCropped(c, {
      name: d.name,
      mode: 'ragdoll',
      joints: DEFAULT_RIG,
      isBuiltIn: true,
    });
  });

  return cachedBuiltIns;
}

let cachedSamples: SamplePhoto[] | null = null;

export function getSamplePhotos(): SamplePhoto[] {
  if (cachedSamples) return cachedSamples;

  const makeBeachPhoto = (): string => {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 600;
    const ctx = c.getContext('2d')!;
    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, 360);
    sky.addColorStop(0, '#38bdf8');
    sky.addColorStop(1, '#bae6fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 960, 360);
    // Sun
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(820, 95, 52, 0, Math.PI * 2);
    ctx.fill();
    // Ocean
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 330, 960, 100);
    // Sand
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(0, 415, 960, 185);
    // Palm trunk
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(90, 560);
    ctx.quadraticCurveTo(60, 320, 140, 170);
    ctx.stroke();
    ctx.fillStyle = '#16a34a';
    for (let a = 0; a < 5; a++) {
      ctx.beginPath();
      ctx.ellipse(
        140 + Math.cos(a * 1.2) * 55,
        170 + Math.sin(a * 1.2) * 28,
        55,
        18,
        a * 0.8,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    // 3 friends standing on the beach!
    drawStylizedCharacter(ctx, 290, 260, 260, {
      skin: '#fed7aa',
      hair: '#78350f',
      shirt: '#f97316',
      pants: '#0ea5e9',
      shoes: '#f43f5e',
      accent: '#fde047',
      accessory: 'glasses',
      smile: 'big',
    });
    drawStylizedCharacter(ctx, 510, 245, 275, {
      skin: '#fde68a',
      hair: '#ec4899',
      shirt: '#14b8a6',
      pants: '#f59e0b',
      shoes: '#ffffff',
      accent: '#f43f5e',
      accessory: 'hat',
      smile: 'big',
    });
    drawStylizedCharacter(ctx, 730, 270, 250, {
      skin: '#d6a47c',
      hair: '#0f172a',
      shirt: '#6366f1',
      pants: '#334155',
      shoes: '#22c55e',
      accent: '#38bdf8',
      smile: 'cool',
    });
    return c.toDataURL('image/png');
  };

  const makeSpacePhoto = (): string => {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 600;
    const ctx = c.getContext('2d')!;
    const bg = ctx.createLinearGradient(0, 0, 0, 600);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 960, 600);
    // Stars
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 90; i++) {
      const x = (i * 197) % 960;
      const y = (i * 113) % 440;
      ctx.fillRect(x, y, (i % 3) + 1, (i % 3) + 1);
    }
    // Planet
    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.arc(200, 140, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(200, 140, 110, 22, -0.25, 0, Math.PI * 2);
    ctx.stroke();
    // Moon ground
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(480, 620, 600, 200, 0, 0, Math.PI * 2);
    ctx.fill();

    drawStylizedCharacter(ctx, 320, 240, 265, {
      skin: '#fed7aa',
      hair: '#1e293b',
      shirt: '#f8fafc',
      pants: '#e2e8f0',
      shoes: '#ef4444',
      accent: '#3b82f6',
      accessory: 'helmet',
      smile: 'big',
    });
    drawStylizedCharacter(ctx, 640, 255, 250, {
      skin: '#4ade80',
      hair: '#22c55e',
      shirt: '#7c3aed',
      pants: '#4c1d95',
      shoes: '#facc15',
      accent: '#22d3ee',
      accessory: 'antenna',
      smile: 'surprised',
    });
    return c.toDataURL('image/png');
  };

  const makeStudioPhoto = (): string => {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 600;
    const ctx = c.getContext('2d')!;
    // Solid bright green/teal backdrop (great for testing 1-click Magic Wand!)
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, 0, 960, 600);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(0, 470, 960, 130);

    drawStylizedCharacter(ctx, 250, 210, 280, {
      skin: '#ffedd5',
      hair: '#dc2626',
      shirt: '#16a34a',
      pants: '#1e293b',
      shoes: '#f59e0b',
      accent: '#facc15',
      accessory: 'cape',
      smile: 'cool',
    });
    drawStylizedCharacter(ctx, 500, 215, 275, {
      skin: '#fed7aa',
      hair: '#f59e0b',
      shirt: '#ec4899',
      pants: '#4338ca',
      shoes: '#06b6d4',
      accent: '#fde047',
      accessory: 'ears',
      smile: 'big',
    });
    drawStylizedCharacter(ctx, 740, 230, 260, {
      skin: '#cbd5e1',
      hair: '#334155',
      shirt: '#0f172a',
      pants: '#334155',
      shoes: '#ef4444',
      accent: '#38bdf8',
      accessory: 'glasses',
      smile: 'cool',
    });
    return c.toDataURL('image/png');
  };

  cachedSamples = [
    {
      id: 'beach',
      title: 'Пляжная компания',
      subtitle: '3 друга на пляже — вырежи любого!',
      dataUrl: makeBeachPhoto(),
    },
    {
      id: 'space',
      title: 'Космический экипаж',
      subtitle: 'Астронавт и пришелец на Луне',
      dataUrl: makeSpacePhoto(),
    },
    {
      id: 'studio',
      title: 'Студийное фото',
      subtitle: 'Чистый фон — идеально для палочки и ИИ',
      dataUrl: makeStudioPhoto(),
    },
  ];
  return cachedSamples;
}
