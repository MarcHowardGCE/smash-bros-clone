import { MoveId } from '@smash/shared';
import { describe, it, expect, vi } from 'vitest';
import { Container, Graphics, ImageSource, Rectangle, Texture } from 'pixi.js';
import { FighterRenderer } from '../FighterRenderer';
import type { FighterPart, IPartRenderer } from '../parts/IPartRenderer';
import type { TextureProvider } from '../parts/SpritePartRenderer';
import * as partsFactory from '../parts/index';

type RenderableState = {
  x: number;
  y: number;
  facing: 1 | -1;
  isInvincible: boolean;
  isKnockedOut: boolean;
  isShielding: boolean;
  shieldHealth: number;
  state: string;
  stateFrame: number;
  slotIndex: number;
  currentMoveId: null;
};

function makePlayerState(overrides: Partial<RenderableState> = {}): RenderableState {
  return {
    x: 100,
    y: 200,
    facing: 1,
    isInvincible: false,
    isKnockedOut: false,
    isShielding: false,
    shieldHealth: 100,
    state: 'IDLE',
    stateFrame: 0,
    slotIndex: 0,
    currentMoveId: null,
    ...overrides,
  };
}

function getPartRenderer(renderer: FighterRenderer): IPartRenderer {
  return (renderer as unknown as { partRenderer: IPartRenderer }).partRenderer;
}

const PART_DRAW_ORDER: readonly FighterPart[] = ['LEG_L', 'LEG_R', 'BODY', 'ARM_L', 'ARM_R', 'HEAD'] as const;

function buildTexture(origWidth: number, origHeight: number): Texture {
  return new Texture({
    source: Texture.WHITE.source,
    frame: new Rectangle(0, 0, origWidth, origHeight),
    orig: new Rectangle(0, 0, origWidth, origHeight),
  });
}

function createSpriteFixture(): {
  readonly options: { readonly mode: 'sprite'; readonly textureProvider: TextureProvider };
  readonly textures: Record<FighterPart, Texture>;
} {
  const textures: Record<FighterPart, Texture> = {
    HEAD: buildTexture(160, 160),
    BODY: buildTexture(160, 160),
    ARM_L: buildTexture(64, 128),
    ARM_R: buildTexture(64, 128),
    LEG_L: buildTexture(64, 128),
    LEG_R: buildTexture(64, 128),
  };

  const textureProvider: TextureProvider = {
    getTexture(_characterId, part) {
      return textures[part];
    },
  };

  return {
    options: {
      mode: 'sprite',
      textureProvider,
    },
    textures,
  };
}

type RendererCase = {
  readonly name: 'polygon' | 'sprite';
  readonly createOptions: () => {
    readonly options?: { readonly mode: 'sprite'; readonly textureProvider: TextureProvider };
    readonly textures?: Record<FighterPart, Texture>;
  };
};

const RENDERER_CASES: readonly RendererCase[] = [
  {
    name: 'polygon',
    createOptions: () => ({}),
  },
  {
    name: 'sprite',
    createOptions: () => {
      const fixture = createSpriteFixture();
      return {
        options: fixture.options,
        textures: fixture.textures,
      };
    },
  },
] as const;

const SPRITE_RENDERER_CASE = RENDERER_CASES.find(
  (caseDef) => caseDef.name === 'sprite',
);

function createRendererForCase(caseDef: RendererCase): {
  readonly parent: Container;
  readonly renderer: FighterRenderer;
  readonly textures?: Record<FighterPart, Texture>;
} {
  const parent = new Container();
  const { options, textures } = caseDef.createOptions();
  const renderer = new FighterRenderer(parent, 0, 'all-rounder', options);

  return { parent, renderer, textures };
}

function getShieldBubble(renderer: FighterRenderer): Graphics {
  const shieldBubble = renderer.container.children.find((child) => child instanceof Graphics);
  if (!(shieldBubble instanceof Graphics)) {
    throw new Error('Shield bubble Graphics child not found.');
  }
  return shieldBubble;
}

describe('FighterRenderer', () => {
  it('never exposes polygon parts behind a missing full-body drawing or a KO', () => {
    const renderer = new FighterRenderer(new Container(), 0, 'all-rounder', {
      mode: 'polygon', fullBodyPilot: { characters: {} },
    });
    const parts = getPartRenderer(renderer).container;
    expect(parts.visible).toBe(false);
    renderer.update(makePlayerState());
    expect(parts.visible).toBe(false);
    renderer.update(makePlayerState({ isKnockedOut: true }));
    expect(parts.visible).toBe(false);
    renderer.destroy();
  });

  for (const rendererCase of RENDERER_CASES) {
    it('hides the eliminated body until results in '+rendererCase.name+' mode', () => {
      const { renderer } = createRendererForCase(rendererCase);
      const player = makePlayerState({ isKnockedOut: true, y: 850 });
      renderer.update({ ...player, stocks: 1 });
      expect(renderer.container.visible).toBe(true);
      renderer.update({ ...player, stocks: 0 });
      expect(renderer.container.visible).toBe(false);
      renderer.update({ ...player, stocks: 0, result: 'lose' });
      expect(renderer.container.visible).toBe(true);
    });
  }
  describe('constructor wiring', () => {
    it('threads mode and provider into createPartRenderer', () => {
      const parent = new Container();
      const provider = {
        getTexture: () => Texture.EMPTY,
      };
      const createPartRendererSpy = vi.spyOn(partsFactory, 'createPartRenderer');

      new FighterRenderer(parent, 2, 'abe-lincoln', {
        mode: 'sprite',
        textureProvider: provider,
      });

      expect(createPartRendererSpy).toHaveBeenCalledWith('sprite', 2, 'abe-lincoln', provider);
    });

    it('throws a clear error when sprite mode is provided without a texture provider', () => {
      const parent = new Container();

      expect(() => {
        new FighterRenderer(parent, 0, undefined, { mode: 'sprite' });
      }).toThrowError('Sprite renderer mode requires a TextureProvider.');
    });
  });

  describe('destroy()', () => {
    for (const caseDef of RENDERER_CASES) {
      it(`calls container.destroy({ children: true }) in ${caseDef.name} mode`, () => {
        const { renderer } = createRendererForCase(caseDef);
        const destroySpy = vi.spyOn(renderer.container, 'destroy');

        renderer.destroy();

        expect(destroySpy).toHaveBeenCalledWith({ children: true });
      });

      it(`removes renderer container from parent in ${caseDef.name} mode`, () => {
        const { parent, renderer } = createRendererForCase(caseDef);

        expect(parent.children).toContain(renderer.container);

        renderer.destroy();

        expect(parent.children).not.toContain(renderer.container);
      });
    }

    it('keeps shared sprite textures alive after destroy() in sprite mode', () => {
      if (!SPRITE_RENDERER_CASE) {
        throw new Error('Sprite renderer case not found.');
      }

      const { renderer, textures } = createRendererForCase(SPRITE_RENDERER_CASE);
      if (!textures) {
        throw new Error('Sprite textures fixture missing.');
      }

      renderer.destroy();

      for (const part of PART_DRAW_ORDER) {
        expect(textures[part].destroyed).toBe(false);
      }
    });
  });

  describe('update()', () => {
    it('should set container position, facing, and alpha from player state', () => {
      const parent = new Container();
      const renderer = new FighterRenderer(parent, 0);

      renderer.update({
        x: 100,
        y: 200,
        facing: -1,
        isInvincible: false,
        isKnockedOut: false,
        isShielding: false,
        shieldHealth: 100,
        state: 'IDLE',
        stateFrame: 0,
        slotIndex: 0,
        currentMoveId: null,
      });

      expect(renderer.container.x).toBe(100);
      expect(renderer.container.y).toBe(200);
      expect(renderer.container.scale.x).toBe(-1);
      expect(renderer.container.alpha).toBe(1.0);
    });

    for (const caseDef of RENDERER_CASES) {
      it(`dirty-check keeps draw call count flat when state/stateFrame unchanged in ${caseDef.name} mode`, () => {
        const { renderer } = createRendererForCase(caseDef);
        const partRenderer = getPartRenderer(renderer);
        const drawSpy = vi.spyOn(partRenderer, 'draw');

        const player = makePlayerState({
          x: 50,
          y: 50,
          state: 'IDLE',
          stateFrame: 5,
        });

        renderer.update(player);
        expect(drawSpy).toHaveBeenCalledTimes(6);

        renderer.update({ ...player, x: 60 });
        renderer.update({ ...player, x: 70 });

        expect(drawSpy).toHaveBeenCalledTimes(6);
      });
    }

    for (const caseDef of RENDERER_CASES) {
      it(`applies invincibility alpha 0.4 in ${caseDef.name} mode`, () => {
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(200);
        try {
          const { renderer } = createRendererForCase(caseDef);

          renderer.update(makePlayerState({ isInvincible: true }));

          expect(renderer.container.alpha).toBe(0.4);
        } finally {
          nowSpy.mockRestore();
        }
      });
    }

    for (const caseDef of RENDERER_CASES) {
      it(`drives KO effect rotation and reset identically in ${caseDef.name} mode`, () => {
        const { renderer } = createRendererForCase(caseDef);
        const partRenderer = getPartRenderer(renderer);

        renderer.update(makePlayerState({ isKnockedOut: true, stateFrame: 1 }));

        expect(partRenderer.container.rotation).toBeGreaterThan(0);

        renderer.update(makePlayerState({ isKnockedOut: false, stateFrame: 2 }));

        expect(partRenderer.container.rotation).toBe(0);
      });
    }
  });

  describe('getPart()', () => {
    it('should return the display object for a given FighterPart', () => {
      const parent = new Container();
      const renderer = new FighterRenderer(parent, 0);

      const head = renderer.getPart('HEAD');
      expect(head).toBeDefined();
      expect(head).toBeInstanceOf(Container);
    });
  });

  describe('shield bubble', () => {
    for (const caseDef of RENDERER_CASES) {
      it(`shows shield bubble when shielding in ${caseDef.name} mode`, () => {
        const { renderer } = createRendererForCase(caseDef);

        renderer.update(makePlayerState({ isShielding: true, shieldHealth: 100, state: 'SHIELD' }));

        expect(getShieldBubble(renderer).visible).toBe(true);
      });

      it(`hides shield bubble when shielding stops in ${caseDef.name} mode`, () => {
        const { renderer } = createRendererForCase(caseDef);
        renderer.update(makePlayerState({ isShielding: true, shieldHealth: 100, state: 'SHIELD' }));

        const shieldBubble = getShieldBubble(renderer);
        expect(shieldBubble.visible).toBe(true);

        renderer.update(makePlayerState({ isShielding: false, shieldHealth: 100, state: 'SHIELD', stateFrame: 1 }));

        expect(shieldBubble.visible).toBe(false);
      });

      it(`hides shield bubble immediately on shield break in ${caseDef.name} mode`, () => {
        const { renderer } = createRendererForCase(caseDef);

        renderer.update(makePlayerState({ isShielding: true, shieldHealth: 5, state: 'SHIELD' }));

        const shieldBubble = getShieldBubble(renderer);
        expect(shieldBubble.visible).toBe(true);

        renderer.update(makePlayerState({ isShielding: false, shieldHealth: 0, state: 'IDLE', stateFrame: 1 }));

        expect(shieldBubble.visible).toBe(false);
      });

      it(`starts with shield bubble hidden in ${caseDef.name} mode`, () => {
        const { renderer } = createRendererForCase(caseDef);

        renderer.update(makePlayerState());

        expect(getShieldBubble(renderer).visible).toBe(false);
      });
    }
  });

  describe('hit flash', () => {
    it('applies tint fallback when part renderer does not implement setHitFlash', () => {
      const parent = new Container();
      const renderer = new FighterRenderer(parent, 0);
      const partRenderer = getPartRenderer(renderer);

      renderer.startHitFlash();

      expect(partRenderer.container.tint).toBe(0xffdd44);

      for (let frame = 1; frame <= 4; frame++) {
        renderer.update(makePlayerState({ stateFrame: frame }));
      }

      expect(partRenderer.container.tint).toBe(0xffffff);
    });

    it('uses setHitFlash when available and keeps container tint at default', () => {
      const parent = new Container();
      const renderer = new FighterRenderer(parent, 0);
      const partRenderer = getPartRenderer(renderer);
      const calls: boolean[] = [];

      partRenderer.setHitFlash = (active: boolean) => {
        calls.push(active);
      };

      renderer.startHitFlash();

      for (let frame = 1; frame <= 4; frame++) {
        renderer.update(makePlayerState({ stateFrame: frame }));
      }

      expect(calls).toEqual([true, false]);
      expect(partRenderer.container.tint).toBe(0xffffff);
    });
  });
});

describe('opt-in atlas residency',()=>{
 it('preserves legacy GC and releases shared active pages on renderer cleanup',()=>{
  const source=new ImageSource({resource:{width:32,height:32} as any}),texture=new Texture({source}),assets={characters:{'all-rounder':{idle:{scale:1,frames:[{texture,root:[0,0],offsetY:28}]}}}} as any,parent=new Container();
  const legacy=new FighterRenderer(parent,0,'all-rounder',{fullBodyPilot:assets});expect(source.autoGarbageCollect).toBe(true);legacy.destroy();
  const one=new FighterRenderer(parent,0,'all-rounder',{fullBodyPilot:assets,keepAtlasResident:true}),two=new FighterRenderer(parent,1,'all-rounder',{fullBodyPilot:assets,keepAtlasResident:true});
  try{expect(source.autoGarbageCollect).toBe(false);one.destroy();expect(source.autoGarbageCollect).toBe(false);two.destroy();expect(source.autoGarbageCollect).toBe(true);}finally{if(!one.container.destroyed)one.destroy();if(!two.container.destroyed)two.destroy();texture.destroy();source.destroy();parent.destroy();}
 });
});

describe('paired drawing boundaries', () => {
 it.each([1,-1] as const)('plants the original roster sole before separating facing %s', facing => {
  const frame = {texture:Texture.EMPTY,root:[0,0],offsetY:0};
  const sole = {...frame,sockets:{footstoolSole:[6,30]}};
  const head = {...frame,sockets:{footstoolHead:[2,-28]}};
  const renderer = new FighterRenderer(new Container(),0,'all-rounder',{fullBodyPilot:{characters:{
   'all-rounder':{
    footstool_attacker:{scale:1,frames:Array(6).fill(sole)},
    footstool_ground_victim:{scale:1,frames:Array(6).fill(head)},
   },
  }}});
  for(const age of [1,2,3]){
   const y=400-12*age;
   renderer.update({...makePlayerState({x:100,y,state:'AIRBORNE',stateFrame:age,facing}),
    footstoolRole:'attacker',footstoolFrame:age,footstoolPartnerId:'b',
    footstoolContact:{characterId:'all-rounder',role:'ground',frame:age,dx:6*facing,dy:472-y,facing}});
   const d=renderer.getArtDiagnostics();
   expect(d.clip).toBe('footstool_attacker');
   if(age<3){
    expect(d.bodyX+6*facing).toBeCloseTo(100+8*facing);
    expect(d.bodyY+30).toBeCloseTo(444);
   }else expect(d.bodyY+30).toBeLessThan(444);
  }
  renderer.destroy();
 });
 it.each([[640,472,500],[150,472,512],[640,540,580]])('bounds a release at (%s,%s) only over the deck', (x,y,bottom) => {
  const texture=new Texture({source:new ImageSource({resource:{width:20,height:80} as HTMLImageElement})});
  const frame={texture,root:[10,40],offsetY:0};
  const renderer=new FighterRenderer(new Container(),1,'all-rounder',{fullBodyPilot:{characters:{
   'all-rounder':{throw_victim:{scale:1,frames:Array(6).fill(frame)}},
  }}});
  renderer.startGrabReaction(MoveId.DOWN_THROW,1,'a');
  renderer.update({...makePlayerState({x,y,state:'HITSTUN'}),mainPlatform:{x:190,width:900,y:500}});
  const d=renderer.getArtDiagnostics();
  expect(d.clip).toBe('throw_victim');
  expect(d.bodyY+40).toBeCloseTo(bottom);
  renderer.destroy();
 });
});
