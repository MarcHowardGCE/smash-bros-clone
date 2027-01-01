import { seatEmblem, markerHeight } from '../SeatIdentity';
import {retainFighterTextures} from './fullbody/retainFighterTextures.js';
/**
 * @fileoverview Part-based fighter renderer.
 *
 * Composes the six fighter body parts (head, torso, 4 limbs) into a single
 * PixiJS Container. Each frame, {@link FighterRenderer.update} drives position,
 * direction, invincibility flicker, hit-flash tint, shield bubble, and the
 * KO tumble + star-burst effect. Geometry is delegated to an {@link IPartRenderer}
 * implementation ({@link SpritePartRenderer} with {@link PolygonPartRenderer} fallback).
 */
import { Container, Graphics, Point } from 'pixi.js';
import { FullBodyPilot, type FullBodyPilotAssets, type DojoArtId } from './fullbody/FullBodyPilot.js';
import { getCharacterStats, type PlayerState, type CharacterId } from '@smash/shared';
import { PHYSICS, lerp } from '@smash/shared';
import { getAnimationPose } from './animations.js';
import { KOEffect } from './KOEffect.js';
import { createPartRenderer, slotToPattern } from './parts/index.js';
import { getPartTransforms } from './parts/poseAdapter.js';
import type { FighterPart, IPartRenderer, PatternDescriptor } from './parts/IPartRenderer.js';
import type { TextureProvider } from './parts/SpritePartRenderer.js';

type RenderableFighterState = import('../network/PairedPoseTimeline.js').PairedPoseFields & Pick<
  PlayerState,
  'x' | 'y' | 'facing' | 'isInvincible' | 'isKnockedOut' | 'isShielding' | 'shieldHealth' | 'state' | 'stateFrame' | 'slotIndex' | 'currentMoveId'
> & Partial<Pick<PlayerState, 'isGrounded' | 'stocks' | 'dodgeLevel' | 'dodgeKind' | 'tauntKind' | 'hitReaction' | 'artCue' | 'artCueFrame' | 'respawnTimer' | 'footstoolRole' | 'footstoolPartnerId' | 'footstoolFrame' | 'shieldReaction' | 'shieldReactionFrame' | 'hitstunFramesRemaining' | 'floorOrientation' | 'floorRollDirection' | 'isFastFalling' | 'airDodgeDirection' | 'vy' | 'hasDoubleJump' | 'isTumbling' | 'vx' | 'chargeFrames' | 'isGrabbing' | 'grabbedPlayerId'>> & {markerOffset?:number;recovery?:-1|0|1;wallTechSide?:'left'|'right';impactVx?:number;result?:'win'|'lose';presentationVariant?:number;footstoolContact?:import('./fullbody/preparedHooks.js').PreparedContext['footstoolContact'];grabFacing?:1|-1;grabOwner?:import("./fullbody/FullBodyPilot.js").GrabContactContext;ledgeId?:string|null;ledgeContact?:{dx:number;dy:number};mainPlatform?:{x:number;y:number;width:number}};

/** Hit flash: golden-yellow tint on white parts for 4 frames (67ms at 60fps). */
const HIT_FLASH_FRAMES = 4;
const HIT_FLASH_TINT = 0xffdd44;
const DEFAULT_TINT = 0xffffff;

/** Shield bubble visual constants. */
const SHIELD_BUBBLE_RADIUS = 36;
const SHIELD_BUBBLE_OFFSET_Y = -8;
const SHIELD_BUBBLE_ALPHA = 0.4;
const SHIELD_COLOR_HEALTHY = 0x4488ff;
const SHIELD_COLOR_CRITICAL = 0xff2222;

/** Draw order for iterating parts (back-to-front). */
const PART_DRAW_ORDER: readonly FighterPart[] = [
  'LEG_L', 'LEG_R', 'BODY', 'ARM_L', 'ARM_R', 'HEAD',
] as const;

type FighterRendererMode = 'polygon' | 'sprite';

interface FighterRendererOptions {
  readonly keepAtlasResident?: boolean;
  readonly mode?: FighterRendererMode;
  readonly textureProvider?: TextureProvider;
  readonly fullBodyPilot?: FullBodyPilotAssets;
  readonly dojoArtId?: DojoArtId;
}

/** Linearly interpolate between two RGB hex colors. */
function lerpColor(a: number, b: number, t: number): number {
  const rA = (a >> 16) & 0xff;
  const gA = (a >> 8) & 0xff;
  const bA = a & 0xff;
  const rB = (b >> 16) & 0xff;
  const gB = (b >> 8) & 0xff;
  const bB = b & 0xff;
  const r = Math.round(lerp(rA, rB, t));
  const g = Math.round(lerp(gA, gB, t));
  const blue = Math.round(lerp(bA, bB, t));
  return (r << 16) | (g << 8) | blue;
}

/**
 * Renders a single fighter as a part-based polygon figure.
 *
 * Owns the fighter's PixiJS Container hierarchy: part geometry, shield bubble,
 * and KO effect. Call {@link update} once per render frame with the latest
 * {@link PlayerState} slice to keep visuals in sync.
 */
export class FighterRenderer {
  readonly container: Container;
  private readonly partRenderer: IPartRenderer;
  private fullBodyPilot?: FullBodyPilot;
  private releaseAtlasResidency?:()=>void;
  private readonly dojoArtId?: FighterRendererOptions['dojoArtId'];
  private readonly pattern: PatternDescriptor;
  private readonly shieldBubble: Graphics;
  private readonly playerMarker = new Graphics();
  private readonly returnArrow = new Graphics();
  private readonly spareJump = new Graphics();
  private readonly koEffect: KOEffect;
  private slotIndex: number;
  private characterId?: CharacterId;
  private pairedTimeline=false;
  private lastState: string = '';
  private lastFrame: number = -1;
  private wasKnockedOut = false;
  private hitFlashFrames = 0;

  /**
   * Create a fighter renderer and attach it to the parent container.
   *
   * @param parentContainer - PixiJS Container to add this fighter's root to
   * @param slotIndex - Player slot (0-3), determines fill pattern
   * @param characterId - Optional character override for custom geometry/animations
   * @param options - Optional renderer mode + texture provider for sprite mode
   */
  constructor(
    parentContainer: Container,
    slotIndex: number,
    characterId?: CharacterId,
    options: FighterRendererOptions = {},
  ) {
    this.slotIndex = slotIndex;
    this.characterId = characterId;
    this.dojoArtId = options.dojoArtId;
    this.container = new Container();
    this.partRenderer = createPartRenderer(
      options.mode,
      slotIndex,
      characterId,
      options.textureProvider,
    );
    this.pattern = slotToPattern(slotIndex);
    this.container.addChild(this.partRenderer.container);
    if (options.fullBodyPilot) {
      this.partRenderer.container.visible = false;
      this.fullBodyPilot = new FullBodyPilot(options.fullBodyPilot, characterId, options.dojoArtId);
      if(options.keepAtlasResident)this.releaseAtlasResidency=retainFighterTextures(options.fullBodyPilot,[options.dojoArtId??characterId??'all-rounder']);
      this.container.addChild(this.fullBodyPilot.sprite);
      this.container.addChild(this.fullBodyPilot.effectSprite);
    }

    // Shield bubble overlay — rendered on top of fighter parts
    this.shieldBubble = new Graphics();
    this.shieldBubble.visible = false;
    this.container.addChild(this.shieldBubble);

    // KO tumble + star burst effect
    this.koEffect = new KOEffect(this.container);

    this.playerMarker.label='player-marker';
    const {color, outline, digit} = seatEmblem(slotIndex);
    this.playerMarker.poly(outline).stroke({color:0xfff0cc, width:5, join:'round'});
    this.playerMarker.poly(outline).fill(color).stroke({color:0x1a1221, width:2.5, join:'round'});
    this.playerMarker.poly(digit, false).stroke({color:0x1a1221, width:2.5, cap:'round', join:'round'});
    this.playerMarker.position.set(0, -markerHeight(characterId));
    this.container.addChild(this.playerMarker);
    // These are siblings so the arrow can face the deck independently of the fighter.
    for (const arrow of [this.returnArrow, this.spareJump]) {
      arrow.poly([-6,-6, 0,-6, 6,0, 0,6, -6,6, -1,0])
        .fill(arrow === this.returnArrow ? 0xfff0cc : color)
        .stroke({color:0x1a1221, width:2, join:'round'});
      arrow.y = this.playerMarker.y - 22;
      arrow.visible = false;
      this.container.addChild(arrow);
    }
    parentContainer.addChild(this.container);
  }

  /**
   * Sync all visuals to the latest player state.
   * Call once per render frame.
   *
   * @param player - Minimal player state slice needed for rendering
   */
  update(player: RenderableFighterState): void {
    if(player.poseTimelineTick!==undefined){this.fullBodyPilot?.setPairedTimeline(player.state,player.stateFrame,player.pairedPose,player.pairedRelease);this.pairedTimeline=true;}
    else if(this.pairedTimeline){this.fullBodyPilot?.clearPairedTimeline();this.pairedTimeline=false;}
    this.container.visible = player.stocks !== 0 || Boolean(player.result);
    if (!this.container.visible) {
      this.playerMarker.visible = false;
      this.returnArrow.visible = this.spareJump.visible = false;
      return;
    }
    this.container.x = player.result?([370,910,230,1050][player.slotIndex]??640):player.x;
    // Results share one floor. The simulation origin is a fighter-specific radius above it.
    this.container.y = player.result ? 500 - getCharacterStats(this.characterId).hurtboxRadius : player.y;
    this.playerMarker.scale.x=player.facing;
    this.playerMarker.x=(player.markerOffset ?? 0)*player.facing;
    this.playerMarker.visible=Boolean(this.fullBodyPilot)&&(Boolean(player.result)||!player.isKnockedOut);
    const direction = player.recovery ?? 0;
    this.returnArrow.visible = this.playerMarker.visible && !player.result && direction !== 0;
    this.spareJump.visible = this.returnArrow.visible && player.hasDoubleJump === true;
    if (this.returnArrow.visible) {
      const facing = direction * player.facing;
      this.returnArrow.scale.x = this.spareJump.scale.x = facing;
      this.returnArrow.x = this.playerMarker.x + (this.spareJump.visible ? 5 * facing : 0);
      this.spareJump.x = this.playerMarker.x - 5 * facing;
    }
    this.container.scale.x = player.facing; // flip for direction

    // Invincibility flicker
    this.container.alpha = (!player.result && player.isInvincible && Math.floor(Date.now() / 100) % 2 === 0) ? 0.4 : 1.0;

    // KO tumble/star effect
    this.updateKOEffect(player.result?{...player,isKnockedOut:false}:player);

    // Hit flash tint (must tick every frame, independent of state change)
    this.updateHitFlash();

    // Shield bubble: show/hide immediately based on isShielding
    this.updateShieldBubble(player.result?{...player,isShielding:false}:player);

    // Pilot selection must also react to move changes and KO/shield transitions.
    this.fullBodyPilot?.update(player.state, player.stateFrame, player.currentMoveId, !player.isKnockedOut, player.vy, player.hasDoubleJump, player.isTumbling, player.state==='ROLL'?(player.floorRollDirection??player.facing)*player.facing as 1|-1:(player.vx ?? 0) * player.facing < 0 ? -1 : 1, player.chargeFrames ?? 0, player.isGrabbing===true&&!player.grabbedPlayerId, (player.grabFacing??player.facing)*player.facing, player.facing,player.grabOwner,player.ledgeId,{isGrounded:player.isGrounded,dodgeLevel:player.dodgeLevel,dodgeKind:player.dodgeKind,isTumbling:player.isTumbling,result:player.result,presentationVariant:player.presentationVariant,footstoolContact:player.footstoolContact,ledgeContact:player.ledgeContact,tauntKind:player.tauntKind,hitReaction:player.hitReaction,impactVx:player.impactVx,wallTechSide:player.wallTechSide,artCue:player.artCue,artCueFrame:player.artCueFrame,respawnTimer:player.respawnTimer,footstoolRole:player.footstoolRole,footstoolPartnerId:player.footstoolPartnerId,footstoolFrame:player.footstoolFrame,shieldReaction:player.shieldReaction,shieldReactionFrame:player.shieldReactionFrame,hitstunFramesRemaining:player.hitstunFramesRemaining,floorOrientation:player.floorOrientation,floorRollDirection:player.floorRollDirection,isFastFalling:player.isFastFalling,airDodgeDirection:player.airDodgeDirection});
    // Hitlag can freeze an airborne launch drawing at the previous grounded
    // position. Keep its bottom on the solid deck until the launch clears it.
    const body = this.fullBodyPilot?.sprite;
    const deck = player.mainPlatform;
    // Throw drawings can extend below the held root, especially on a down
    // throw. Constrain the visible crop only while the body is above the deck.
    if (deck && body?.visible &&
        (body.label === 'hit_launch' || body.label === 'throw_victim' || body.label === 'grab_release') &&
        player.x >= deck.x && player.x <= deck.x + deck.width &&
        player.y + getCharacterStats(this.characterId).hurtboxRadius <= deck.y + 1) {
      const bottom = player.y + body.y + (body.texture.frame.height - body.pivot.y) * body.scale.y;
      if (bottom > deck.y) body.y -= bottom - deck.y;
    }
    // A hidden KO sprite or an unresolved pose must never reveal the legacy body underneath.
    this.partRenderer.container.visible = !this.fullBodyPilot;
    if (this.fullBodyPilot) this.fullBodyPilot.sprite.tint = this.hitFlashFrames > 0 ? HIT_FLASH_TINT : DEFAULT_TINT;

    // Only redraw if state or frame changed
    if (player.state === this.lastState && player.stateFrame === this.lastFrame) return;
    this.lastState = player.state;
    this.lastFrame = player.stateFrame;

    this.redraw(player);
  }

  /** Get the display object for a specific part (for Wave 3 flash effects). */
  getPart(part: FighterPart): Container {
    return this.partRenderer.getDisplayObject(part);
  }

  /**
   * Start the hit flash effect. Tints the fighter golden-yellow for HIT_FLASH_FRAMES.
   * Rapid successive hits restart the timer (no stacking).
   */
  /** Attach completed sprite artwork without replacing the live fighter renderer. */
  setFullBodyAssets(assets: FullBodyPilotAssets): void {
    if (this.fullBodyPilot) {
      this.fullBodyPilot.setAssets(assets);
    } else if (assets.characters[this.dojoArtId ?? this.characterId ?? 'all-rounder']?.idle) {
      this.fullBodyPilot = new FullBodyPilot(assets, this.characterId, this.dojoArtId);
      this.partRenderer.container.visible = false;
      const index = this.container.getChildIndex(this.partRenderer.container) + 1;
      this.container.addChildAt(this.fullBodyPilot.sprite, index);
      this.container.addChildAt(this.fullBodyPilot.effectSprite, index + 1);
    }
  }

  getThrowImpactPosition(world: Container): { x: number; y: number } | undefined {
    const sprite = this.fullBodyPilot?.sprite;
    if (!sprite?.visible) return undefined;
    const bounds = sprite.getLocalBounds();
    return world.toLocal(new Point(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2), sprite);
  }

  get throwOwnerId(): import('@smash/shared').PlayerId | undefined {
    return this.fullBodyPilot?.throwOwnerId;
  }

  startGrabReaction(move: import('@smash/shared').MoveId, facing: 1 | -1, ownerId?: import('@smash/shared').PlayerId): void {
    this.fullBodyPilot?.startGrabReaction(move, facing, ownerId);
  }
  startThrowRelease(move: import('@smash/shared').MoveId): void {
    this.fullBodyPilot?.startThrowRelease(move);
  }
  startCounterReaction(frame?: number):void{this.fullBodyPilot?.startCounterReaction(frame);}

  startHitFlash(): void {
    this.hitFlashFrames = HIT_FLASH_FRAMES;
    if (this.fullBodyPilot) this.fullBodyPilot.sprite.tint = HIT_FLASH_TINT;
    if (this.partRenderer.setHitFlash) {
      this.partRenderer.setHitFlash(true);
      return;
    }
    this.partRenderer.container.tint = HIT_FLASH_TINT;
  }

  /** Tick the hit flash countdown. Resets tint when timer expires. */
  private updateHitFlash(): void {
    if (this.hitFlashFrames <= 0) return;
    this.hitFlashFrames--;
    if (this.hitFlashFrames === 0) {
      if (this.partRenderer.setHitFlash) {
        this.partRenderer.setHitFlash(false);
        return;
      }
      this.partRenderer.container.tint = DEFAULT_TINT;
    }
  }

  private updateKOEffect(player: RenderableFighterState): void {
    if (player.isKnockedOut && !this.wasKnockedOut) {
      // Rising edge: KO just happened — start the effect
      this.koEffect.start();
    } else if (!player.isKnockedOut && this.wasKnockedOut) {
      // Falling edge: respawned — stop effect and reset rotation
      this.koEffect.stop();
      this.partRenderer.container.rotation = 0;
    }
    this.wasKnockedOut = player.isKnockedOut;

    // Tick the effect each frame while active
    if (this.koEffect.active) {
      const rotation = this.koEffect.tick();
      this.partRenderer.container.rotation = rotation;
    }
  }

  private updateShieldBubble(player: RenderableFighterState): void {
    if (!player.isShielding) {
      this.shieldBubble.visible = false;
      return;
    }

    // Interpolate color: healthy (blue) → critical (red) as health drops
    const t = 1 - player.shieldHealth / PHYSICS.SHIELD_MAX_HEALTH;
    const color = lerpColor(SHIELD_COLOR_HEALTHY, SHIELD_COLOR_CRITICAL, t);

    this.shieldBubble.clear();
    this.shieldBubble.circle(0, SHIELD_BUBBLE_OFFSET_Y, SHIELD_BUBBLE_RADIUS);
    this.shieldBubble.fill({ color, alpha: SHIELD_BUBBLE_ALPHA });
    this.shieldBubble.visible = true;
  }

  private redraw(player: RenderableFighterState): void {
    const pose = getAnimationPose(player.state, player.stateFrame, player.currentMoveId, this.characterId);
    const transforms = getPartTransforms(pose, this.slotIndex);

    for (const part of PART_DRAW_ORDER) {
      this.partRenderer.draw(part, transforms[part], this.pattern);
    }
  }

  getOutgoingTumble() {
    const sprite = this.fullBodyPilot?.sprite;
    return sprite?.visible && sprite.label === 'tumble' ? sprite : undefined;
  }

  getArtDiagnostics():{recovery:number;spareJump:boolean;slot:number;character:string|undefined;clip:string;frameRect:string;bodyVisible:boolean;markerX:number;markerY:number;markerVisible:boolean;markerFacing:number;bodyFacing:number;bodyX:number;bodyY:number}{return {recovery:this.returnArrow.visible?this.returnArrow.scale.x*this.container.scale.x:0,spareJump:this.spareJump.visible,bodyX:this.container.x+(this.fullBodyPilot?.sprite.x??0)*this.container.scale.x,bodyY:this.container.y+(this.fullBodyPilot?.sprite.y??0),slot:this.slotIndex,character:this.fullBodyPilot?.artId??this.characterId,clip:this.fullBodyPilot?.sprite.label??'',frameRect:this.fullBodyPilot?[this.fullBodyPilot.sprite.texture.frame.x,this.fullBodyPilot.sprite.texture.frame.y,this.fullBodyPilot.sprite.texture.frame.width,this.fullBodyPilot.sprite.texture.frame.height].join(','):'',bodyVisible:this.fullBodyPilot?.sprite.visible??false,markerX:this.container.x+this.playerMarker.x*this.container.scale.x,markerY:this.container.y+this.playerMarker.y,markerVisible:this.playerMarker.visible,bodyFacing:Math.sign((this.fullBodyPilot?.sprite.scale.x ?? 0)*this.container.scale.x),markerFacing:this.playerMarker.scale.x*this.container.scale.x};}
  /** Release PixiJS resources. Call when the fighter leaves the scene. */
  destroy(): void {
    this.releaseAtlasResidency?.();this.releaseAtlasResidency=undefined;
    this.container.destroy({ children: true });
  }
}


