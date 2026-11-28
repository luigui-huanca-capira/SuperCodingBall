/*
 * Software Name : SuperCodingBall
 * Version: 1.0.0
 * SPDX-FileCopyrightText: Copyright (c) 2021 Orange
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * This software is distributed under the BSD 3-Clause "New" or "Revised" License,
 * the text of which is available at https://spdx.org/licenses/BSD-3-Clause.html
 * or see the "LICENSE.txt" file for more details.
 */

import {AfterViewInit, Component, EventEmitter, Input, isDevMode, OnDestroy, OnInit, Output, TemplateRef, ViewChild} from '@angular/core';
import {Player, PlayerState} from '../../models/player';
import {Ball} from '../../models/ball';
import {Sprite, SpriteCoord} from '../../models/sprite';
import {CodeService} from '../../services/code.service';
import {ActivatedRoute, Router} from '@angular/router';
import {NgbModal} from '@ng-bootstrap/ng-bootstrap';
import {LocalStorageService} from '../../services/local-storage.service';
import {OnlineService} from '../../services/online.service';
import {GamePoint} from '../online-opponents/online-opponents.component';
import {TranslatePipe} from '@ngx-translate/core';
import {DomSanitizer, SafeResourceUrl} from '@angular/platform-browser';
import {
  DEFAULT_CHARACTER_ID,
  CharacterPosition,
  getCharacterPosition,
  getPlayableCharacter
} from '../../models/playable-character';
import {
  FIELD_THEME_LABELS,
  FieldTheme,
  GAME_SPEED_LABELS,
  GAME_SPEEDS,
  GameSpeed,
  WEATHER_LABELS,
  WeatherMode
} from '../../models/game-settings';


interface FieldDivision {
  start: number;
  end: number;
}

export enum PeriodType {
  BeforeFirstPeriod = 1,
  FirstPeriod,
  HalfTime,
  SecondPeriod,
  Finished
}

export enum DisplayType {
  Standalone,
  NextToCode,
  Hidden
}

const canvasWidth = 456;
const canvasHeight = 554;
const widthMargin = 28;
const heightMargin = 27;
const energyBarWidth = 30;
const energyBarHeight = 5;
const fieldWidth = canvasWidth - 2 * widthMargin;
const fieldHeight = canvasHeight - 2 * heightMargin;
const columnsCount = 5;
const rowsCount = 5;
const columns: FieldDivision[] = [];
const rows: FieldDivision[] = [];
const goalWidth = 114;
const periodDuration = 45;
const ownGoal: SpriteCoord = {x: widthMargin + fieldWidth / 2, y: canvasHeight - heightMargin};
const oppGoal: SpriteCoord = {x: widthMargin + fieldWidth / 2, y: heightMargin};
const goalDetectionMargin = 5;
const opponentsCollisionDist = 40;
const opponentsAvoidDist = opponentsCollisionDist * 1.5;
const teammatesCollisionDist = 20;
const ballCatchingDistance = 20;
const moveThreshold = 15;
const shotVelocityErrorMargin = 10 / 100;
const shotVelocityMax = 22;
const shotAngleErrorMargin = 10; // in degrees
const ballOwnerVelocity = 1.1;
const nonBallOwnerVelocity = 1.35;
const sprintingVelocityFactor = 2.2;
const normalTicksPerSecond = 15;
const slowTicksPerSecond = 8;
const acceleratedTicksPerSecond = 60;
const maxSimulationStepsPerFrame = 6;

@Component({
  selector: 'app-game',
  imports: [TranslatePipe],
  templateUrl: './game.component.html',
  styleUrls: ['./game.component.scss']
})

export class GameComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('kickOffBeforeFirstPeriodContent') private kickOffBeforeFirstPeriodContent: any;
  @ViewChild('kickOffHalfTimeContent') private kickOffHalfTimeContent: any;
  @ViewChild('kickOffGoalContent') private kickOffGoalContent: any;
  @ViewChild('endGameContent') private endGameContent: any;
  @ViewChild('howToContent') private howToContent: any;
  @Input() gameLaunched = true;
  @Output() lastBlockIds = new EventEmitter<string[]>();

  DisplayType = DisplayType;
  readonly PeriodType = PeriodType;
  readonly youtubeAmbienceUrl: SafeResourceUrl;
  youtubeAmbienceActive = false;
  isOnline: boolean;
  opponentId = '';
  ownTeamWillStart = true;
  gameHalted = true;
  gameStopped = false;
  gamePaused = false;
  periodType = PeriodType.BeforeFirstPeriod;
  displayType = DisplayType.Hidden

  get acceleratedGame(): boolean {
    return this.localStorageService.getAcceleratedGameStatus();
  }

  set acceleratedGame(accelerated: boolean) {
    this.localStorageService.setAcceleratedGameStatus(accelerated);
  }

  readonly fieldThemeLabels = FIELD_THEME_LABELS;
  readonly weatherLabels = WEATHER_LABELS;
  readonly gameSpeedLabels = GAME_SPEED_LABELS;
  readonly fieldThemeOptions: readonly FieldTheme[] = ['morning', 'afternoon', 'night'];
  readonly weatherOptions: readonly WeatherMode[] = ['clear', 'rain', 'fog'];
  showEnvironmentOptions = false;
  showWeatherOptions = false;

  get fieldTheme(): FieldTheme {
    return this.localStorageService.getFieldTheme();
  }

  get weatherMode(): WeatherMode {
    return this.localStorageService.getWeatherMode();
  }

  get gameSpeed(): GameSpeed {
    return this.localStorageService.getGameSpeed();
  }

  get fieldAsset(): string {
    return 'assets/football-pitch.png';
  }

  get soundEnabled(): boolean {
    return this.localStorageService.getGameSoundEnabledStatus();
  }

  get targetTicksPerSecond(): number {
    if (this.gameSpeed === 'slow') {
      return slowTicksPerSecond;
    }
    if (this.gameSpeed === 'fast' && (this.periodType === PeriodType.FirstPeriod || this.periodType === PeriodType.SecondPeriod)) {
      return acceleratedTicksPerSecond;
    }
    return normalTicksPerSecond;
  }

  gameClock = 0;
  gameTime = 0;
  gameTimeDisplayed = '00';
  ownScore = 0;
  oppScore = 0;
  goalNoticeVisible = false;
  private field!: HTMLImageElement;
  private fieldContext!: CanvasRenderingContext2D;
  private ownerMark!: HTMLImageElement;
  private scorerMark!: HTMLImageElement;
  private players: Player[] = [];
  private ball = new Ball();
  private enteringCode = '';
  private celebratingCode = '';
  private ownCode = '';
  private oppCode = '';
  private lastLoopTimestamp = 0;
  private tickRemainder = 0;
  private audioContext?: AudioContext;
  private ambientSource?: AudioBufferSourceNode;
  private ambientGain?: GainNode;
  private youtubeVolumeTimer?: number;
  private goalNoticeTimer?: number;
  private drawingStarted = false;

  constructor(
    private codeService: CodeService,
    private onlineService: OnlineService,
    private localStorageService: LocalStorageService,
    private router: Router,
    private route: ActivatedRoute,
    public modalService: NgbModal,
    private sanitizer: DomSanitizer
  ) {
    this.computeGridPositions();
    this.players = this.createPlayers();
    this.isOnline = this.router.url.includes('/online/');
    this.opponentId = this.route.snapshot.paramMap.get('id') ?? '';
    this.youtubeAmbienceUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
      'https://www.youtube.com/embed/O-yqZreHwqc?autoplay=1&loop=1&playlist=O-yqZreHwqc&controls=0&disablekb=1&playsinline=1&enablejsapi=1'
    );
  }

  private createPlayers(): Player[] {
    const classicCustomization = this.localStorageService.hasCharacterCustomization(DEFAULT_CHARACTER_ID)
      ? this.localStorageService.getCharacterCustomization(DEFAULT_CHARACTER_ID)
      : undefined;
    const players = [
      new Player('girl1', true, true, true, classicCustomization),
      new Player('guy1', true, true, false),
      new Player('girl2', true, false, true),
      new Player('guy2', true, false, false),
      new Player('orc', false, true, true),
      new Player('wolf', false, true, false),
      new Player('zombie', false, false, true),
      new Player('lizard', false, false, false)
    ];

    const selectedCharacterId = this.localStorageService.getSelectedCharacterId();
    const selectedPosition = this.localStorageService.getSelectedCharacterPosition();
    for (const position of ['attacker-left', 'attacker-right', 'defender-left', 'defender-right'] as const) {
      const characterId = this.localStorageService.getCharacterAtPosition(position);
      const usesCustomizedClassic = !characterId
        && selectedCharacterId === DEFAULT_CHARACTER_ID
        && selectedPosition === position
        && this.localStorageService.hasCharacterCustomization(DEFAULT_CHARACTER_ID);
      if (!characterId && !usesCustomizedClassic) {
        continue;
      }
      const playerIndex = getCharacterPosition(position).playerIndex;
      const player = players[playerIndex];
      const profileId = characterId ?? DEFAULT_CHARACTER_ID;
      const selectedCharacter = getPlayableCharacter(profileId);
      const customization = this.localStorageService.hasCharacterCustomization(profileId)
        ? this.localStorageService.getCharacterCustomization(profileId)
        : undefined;
      players[playerIndex] = new Player(
        selectedCharacter.spriteAsset,
        player.ownTeam,
        player.isAtkRole,
        player.isRightSide,
        customization
      );
    }
    return players;
  }

  refreshSelectedCharacter(): void {
    const previousPlayers = this.players;
    const refreshedPlayers = this.createPlayers();
    refreshedPlayers.forEach((player, index) => {
      const previousImage = previousPlayers[index]?.image;
      if (player.customization && previousImage?.complete && previousImage.naturalWidth > 0) {
        player.image = previousImage;
      }
    });
    this.players = refreshedPlayers;
    this.positionPlayersAndBallBeforeEntry();
  }

  ngOnInit(): void {
    const gameComponentInsideBlocklyComponent = document.getElementById('gameComponent')!;
    if (!gameComponentInsideBlocklyComponent) {
      this.displayType = DisplayType.Standalone
    } else if (window.getComputedStyle(gameComponentInsideBlocklyComponent).display === 'none') {
      this.displayType = DisplayType.Hidden
    } else {
      this.displayType = DisplayType.NextToCode
    }
  }

  computeGridPositions(): void {
    for (let col = 0; col < columnsCount; col++) {
      columns.push({
        start: widthMargin + fieldWidth * col / columnsCount,
        end: widthMargin + fieldWidth * (col + 1) / columnsCount
      });
    }
    for (let row = 0; row < rowsCount; row++) {
      rows.push({
        start: heightMargin + fieldHeight * row / rowsCount,
        end: heightMargin + fieldHeight * (row + 1) / rowsCount
      });
    }
  }

  // Not in ngOnInit because ViewChild would not be available
  async ngAfterViewInit(): Promise<void> {
    if (this.displayType === DisplayType.Hidden) {
      return;
    }
    // Selecting a level creates this visible game component.
    // Start the ambience softly as soon as the level screen is ready.
    setTimeout(() => this.enableAudio());
    this.oppCode = await this.codeService.loadOppCode(this.isOnline, this.opponentId);
    this.ownerMark = new Image();
    this.ownerMark.src = 'assets/icons/owner-mark.png';
    this.scorerMark = new Image();
    this.scorerMark.src = 'assets/icons/scorer-mark.png';
    this.positionPlayersAndBallBeforeEntry();
    this.fieldContext = (document.getElementById('fieldCanvas') as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D;
    this.field = new Image();
    this.field.onload = async () => {
      if (!this.drawingStarted) {
        this.drawingStarted = true;
        this.enteringCode = await this.codeService.loadOppCode(false, 'entering');
        this.drawingLoop();
      }
    };
    this.field.src = this.fieldAsset;
    if (this.displayType === DisplayType.Standalone) {
      this.loadOwnCode();
    }
  }

  ngOnDestroy(): void {
    this.gameStopped = true;
    this.youtubeAmbienceActive = false;
    this.clearYoutubeVolumeTimer();
    this.clearGoalNoticeTimer();
    this.stopStadiumAmbience();
    void this.audioContext?.close();
    this.modalService.dismissAll();
  }

  public enableAudio(): void {
    if (!this.soundEnabled) {
      return;
    }

    if (navigator.onLine) {
      this.youtubeAmbienceActive = true;
    }

    this.ensureAudioContext();
    if (this.audioContext?.state === 'suspended') {
      void this.audioContext.resume();
    }
    if (!navigator.onLine) {
      this.startStadiumAmbience();
    }
  }

  public toggleSound(): void {
    const enabled = !this.soundEnabled;
    this.localStorageService.setGameSoundEnabledStatus(enabled);
    if (enabled) {
      this.enableAudio();
    } else {
      this.youtubeAmbienceActive = false;
      this.clearYoutubeVolumeTimer();
      this.stopStadiumAmbience();
    }
  }

  public setFieldTheme(theme: FieldTheme): void {
    this.localStorageService.setFieldTheme(theme);
    this.showEnvironmentOptions = false;
  }

  public setWeatherMode(weather: WeatherMode): void {
    this.localStorageService.setWeatherMode(weather);
    this.showWeatherOptions = false;
  }

  public cycleGameSpeed(): void {
    const currentIndex = GAME_SPEEDS.indexOf(this.gameSpeed);
    this.localStorageService.setGameSpeed(GAME_SPEEDS[(currentIndex + 1) % GAME_SPEEDS.length]);
    this.tickRemainder = 0;
  }

  public onYoutubeAmbienceLoaded(event: Event): void {
    const iframe = event.target as HTMLIFrameElement;
    const sendCommand = (func: string, args: number[] = []) => {
      iframe.contentWindow?.postMessage(JSON.stringify({
        event: 'command',
        func,
        args
      }), 'https://www.youtube.com');
    };

    this.clearYoutubeVolumeTimer();
    let volume = 5;
    sendCommand('setVolume', [volume]);
    sendCommand('playVideo');
    this.youtubeVolumeTimer = window.setInterval(() => {
      volume = Math.min(18, volume + 2);
      sendCommand('setVolume', [volume]);
      if (volume === 18) {
        this.clearYoutubeVolumeTimer();
      }
    }, 700);
  }

  private clearYoutubeVolumeTimer(): void {
    if (this.youtubeVolumeTimer !== undefined) {
      window.clearInterval(this.youtubeVolumeTimer);
      this.youtubeVolumeTimer = undefined;
    }
  }

  public loadOwnCode(): void {
    this.ownTeamWillStart = true;
    this.ownCode = this.codeService.loadOwnCode();
    if (isDevMode()) {
      console.log(this.ownCode);
    }
    this.openKickOffPopup();
  }

  openKickOffPopup(): void {
    let content;
    switch (this.periodType) {
      case PeriodType.BeforeFirstPeriod:
        content = this.kickOffBeforeFirstPeriodContent;
        break;
      case PeriodType.HalfTime:
        content = this.kickOffHalfTimeContent;
        break;
      default:
        this.showGoalNotice();
        return;
    }
    let modal = this.modalService.open(content, {size: 'sm'});
    // Keep modal open only for game start on mobile
    if (!(this.periodType == PeriodType.BeforeFirstPeriod && this.displayType === DisplayType.Standalone)) {
      setTimeout(() => modal.close(), 3000);
    }
    modal.result.then(
      () => this.kickOff(),
      () => this.kickOff());
  }

  kickOff(): void {
    this.enableAudio();
    this.positionPlayersAndBallBeforeKickOff();
    this.gameHalted = false;
    if (this.periodType === PeriodType.BeforeFirstPeriod) {
      if (this.isOnline) {
        this.onlineService.setGameResult(this.opponentId, GamePoint.LOST);
      }
      this.periodType = PeriodType.FirstPeriod;
    } else if (this.periodType === PeriodType.HalfTime) {
      this.periodType = PeriodType.SecondPeriod;
    }
    this.players.forEach(it => it.state = PlayerState.Playing);
  }

  positionPlayersAndBallBeforeEntry(): void {
    for (const player of this.players) {
      player.angle = 0;
      player.energy = 100;
      player.coord = {x: 0, y: canvasHeight / 2};
      player.state = PlayerState.Entering;
    }
    this.ball.owner = null;
    this.ball.coord = this.getGridPosition(false, 3, 3);
  }

  positionPlayersAndBallBeforeKickOff(): void {
    for (const player of this.players) {
      player.angle = player.ownTeam ? -Math.PI / 2 : Math.PI / 2;
      player.energy = 100;
      // At kick-off every player must be inside their own half, regardless of
      // where the strategy moved them during the previous play.
      const col = player.isRightSide ? 4 : 2;
      const row = player.isAtkRole ? 4 : 5;
      player.coord = this.getGridPosition(!player.ownTeam, col, row);
      player.state = PlayerState.Waiting;
    }

    const kickOffPlayer = this.getPlayer(
      new Player(null, true, true, true),
      this.ownTeamWillStart,
      true,
      true,
      true,
      {x: 0, y: 0}
    );
    const center = this.getGridPosition(false, 3, 3);
    kickOffPlayer.coord = {...center};
    this.ball.owner = kickOffPlayer;
    this.ball.coord = {...center};
    this.ball.velocity = 0;
  }

  private getCharacterPositionForPlayer(player: Player): CharacterPosition {
    if (player.isAtkRole) {
      return player.isRightSide ? 'attacker-right' : 'attacker-left';
    }
    return player.isRightSide ? 'defender-right' : 'defender-left';
  }

  private drawingLoop(timestamp = performance.now()): void {
    if (this.gameStopped) {
      return;
    }

    if (!this.lastLoopTimestamp) {
      this.lastLoopTimestamp = timestamp;
    }

    const elapsedMilliseconds = Math.min(timestamp - this.lastLoopTimestamp, 250);
    this.lastLoopTimestamp = timestamp;

    if (!this.gamePaused) {
      this.tickRemainder += elapsedMilliseconds;
      const tickDuration = 1000 / this.targetTicksPerSecond;
      let steps = 0;

      while (this.tickRemainder >= tickDuration && steps < maxSimulationStepsPerFrame) {
        this.tickClock();
        this.handleSprites();
        this.tickRemainder -= tickDuration;
        steps++;
      }

      if (steps === maxSimulationStepsPerFrame) {
        this.tickRemainder = 0;
      }
    }

    window.requestAnimationFrame(timeStamp => this.drawingLoop(timeStamp));
  }

  private tickClock(): void {
    this.gameClock++;

    if (!this.gameHalted) {
      this.gameTime = Math.round((this.gameTime + 0.05) * 100) / 100;
      this.gameTimeDisplayed = String(Math.round(this.gameTime)).padStart(2, '0');
      if (this.gameTime === periodDuration) {
        this.periodFinished(true);
      } else if (this.gameTime === 2 * periodDuration) {
        this.periodFinished(false);
      }
    }
  }

  private periodFinished(startSecondPeriod: boolean): void {
    this.gameHalted = true;
    this.ownTeamWillStart = false;
    for (const player of this.players) {
      player.state = PlayerState.Waiting;
    }
    this.ball.velocity = 0;
    this.periodType = startSecondPeriod ? PeriodType.HalfTime : PeriodType.Finished;
    if (startSecondPeriod) {
      this.openKickOffPopup();
    } else {
      if (this.isOnline) {
        const score = this.ownScore > this.oppScore ? GamePoint.WON : (this.ownScore === this.oppScore ? GamePoint.DRAW : GamePoint.LOST);
        // LOST score has already been sent at game launch
        if (score > GamePoint.LOST) {
          this.onlineService.setGameResult(this.opponentId, score);
        }
      } else if (this.ownScore > this.oppScore) {
        this.localStorageService.setOfflineWonStatus(this.opponentId);
      }
      this.modalService.open(this.endGameContent, {size: 'sm', backdrop: 'static', keyboard: false}).result.then(
        (action: 'restart' | 'levels') => action === 'restart' ? this.restartMatch() : this.backToOpponentsList(),
        () => this.backToOpponentsList());
    }
  }

  public stopGame(): void {
    this.clearGoalNoticeTimer();
    this.goalNoticeVisible = false;
    this.ownTeamWillStart = true;
    this.periodType = PeriodType.BeforeFirstPeriod;
    this.gameTime = 0;
    this.gameTimeDisplayed = '00';
    this.oppScore = 0;
    this.ownScore = 0;
    this.positionPlayersAndBallBeforeKickOff();
    this.ball.owner = null;
    this.ball.coord = this.getGridPosition(false, 3, 3);
    this.ball.velocity = 0;
    this.gamePaused = false;
    this.gameHalted = true;
  }

  openRestartConfirmPopup(content: TemplateRef<any>): void {
    if (!this.gameLaunched || this.periodType === PeriodType.Finished) {
      return;
    }

    const wasPaused = this.gamePaused;
    this.gamePaused = true;
    this.modalService.open(content, {backdrop: 'static'}).result.then(
      (restartValidated: boolean) => {
        if (restartValidated) {
          this.restartMatch();
        } else {
          this.gamePaused = wasPaused;
        }
      },
      () => this.gamePaused = wasPaused);
  }

  private restartMatch(): void {
    this.stopGame();
    this.loadOwnCode();
  }

  openExitConfirmPopup(content: TemplateRef<any>): void {
    this.modalService.open(content)
      .result.then((exitValidated: boolean) => {
        if (exitValidated) {
          this.backToCodeEdition();
        }
      }, () => { });
  }

  backToCodeEdition(): void {
    this.stopGame();
    this.router.navigate([`/code/${this.isOnline ? 'online' : 'offline'}/` + this.opponentId]);
  }

  openHowTo(): void {
    const resumeAfterHelp = this.gameLaunched && !this.gamePaused;
    if (this.gameLaunched) {
      this.gamePaused = true;
    }

    this.modalService.open(this.howToContent, {size: 'lg', scrollable: true}).result.then(
      () => {
        if (resumeAfterHelp) {
          this.gamePaused = false;
        }
      },
      () => {
        if (resumeAfterHelp) {
          this.gamePaused = false;
        }
      });
  }

  private backToOpponentsList(): void {
    if (this.isOnline) {
      this.router.navigate(['/online-opponents']);
    } else {
      this.router.navigate(['/offline-opponents']);
    }
  }

  private handleSprites(): void {
    // Ball moves first so that players debug icons seem more accurate when game is paused
    this.moveBall();
    let caller = this.ball.caller;
    for (const player of this.players) {
      // Calling and shooting players show this action until it is done
      if (player.state !== PlayerState.Calling && player.state !== PlayerState.Shooting) {
        player.lastBlockId = '';
      }
      player.still = true;
      player.isSprinting = false;
      if (player.canExecuteCode) {
        // Before anything, if a teammate has called for the ball long enough...
        if (caller && this.ball.owner?.ownTeam == caller.ownTeam) {
          // ...make the pass
          this.shoot(player, caller, true);
        }
        try {
          this.executePlayerCode(player);
        } catch (e) {
          console.log(e)
        }
        this.handlePlayerCollisions(player);
      }
      if (player.state !== PlayerState.Falling && player.still) {
        player.energy = player.energy + 2 * Math.random();
      }
      this.lastBlockIds.emit(this.players.slice(0, 4).map(player => player.lastBlockId));
    }
    this.drawSprites();
  }

  // See https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/eval#Never_use_eval!
  private executePlayerCode(player: Player): void {
    let code: string;
    if (player.state === PlayerState.Entering) {
      code = this.enteringCode;
    } else if (player.state === PlayerState.Celebrating) {
      code = this.celebratingCode;
    } else if (player.ownTeam) {
      code = this.ownCode;
    } else {
      code = this.oppCode;
    }
    return Function('"use strict";return (function(game, player){ ' + code + ' })')()
      (this, player);
  }

  private handlePlayerCollisions(player: Player): void {
    for (const otherPlayer of this.players.filter(it => it !== player && it.canHaveCollisions)) {
      const isOpponent = player.ownTeam !== otherPlayer.ownTeam;
      const collisionDist = isOpponent ? opponentsCollisionDist : teammatesCollisionDist;
      if (this.computeDistance(player.coord, otherPlayer.coord) < collisionDist) {
        const middleX = (player.coord.x + otherPlayer.coord.x) / 2;
        const middleY = (player.coord.y + otherPlayer.coord.y) / 2;
        let angleFromPlayerToOther = this.computeAngle(player.coord, otherPlayer.coord);
        // Add +/- 22.5°
        angleFromPlayerToOther += (Math.random() - 0.5) * Math.PI / 4;
        player.coord.x = middleX - collisionDist * 1.1 / 2 * Math.cos(angleFromPlayerToOther);
        player.coord.y = middleY - collisionDist * 1.1 / 2 * Math.sin(angleFromPlayerToOther);
        otherPlayer.coord.x = middleX + collisionDist * 1.1 / 2 * Math.cos(angleFromPlayerToOther);
        otherPlayer.coord.y = middleY + collisionDist * 1.1 / 2 * Math.sin(angleFromPlayerToOther);
        if (isOpponent && this.ball.owner === otherPlayer) {
          this.tryToStealBall(otherPlayer, player, angleFromPlayerToOther);
        } else if (isOpponent && this.ball.owner === player) {
          this.tryToStealBall(player, otherPlayer, -angleFromPlayerToOther);
        }
      }
    }
  }

  private tryToStealBall(owner: Player, thief: Player, angleFromThiefToOwner: number): void {
    // Thief should be running towards owner +/- 45°
    if (thief.still || Math.cos(angleFromThiefToOwner - thief.angle) < Math.cos(Math.PI / 4)) {
      return;
    }
    if (owner.canBePushed) {
      owner.state = PlayerState.Pushed;
    }
    // -1 if thief arrives from front, 1 if he arrives from behind
    const frontFacing = Math.cos(owner.angle - thief.angle);
    const collisionLoss = 5 * (frontFacing - 3); // from -20 to -10
    owner.energy = owner.energy + Math.random() * collisionLoss;
    if (owner.energy === 0) {
      this.ball.owner = thief;
      owner.state = PlayerState.Falling;
    }
  }

  private moveBall(): void {
    if (this.ball.owner) {
      this.ball.owningTime++;
    } else {
      this.ball.computeMovement();
      this.checkIfBallIfOffLimits();
      this.checkIfBallHasBeenCaught();
    }
    if (!this.gameHalted) {
      this.checkIfGoalScored();
    }
  }

  private checkIfBallIfOffLimits(): void {
    if (this.ball.coord.x < widthMargin) {
      this.ball.coord.x = widthMargin;
    }
    if (this.ball.coord.x > canvasWidth - widthMargin) {
      this.ball.coord.x = canvasWidth - widthMargin;
    }
    if (this.ball.coord.y < 0) {
      this.ball.coord.y = 0;
    }
    if (this.ball.coord.y > canvasHeight) {
      this.ball.coord.y = canvasHeight;
    }

    // If a goal has been scored (thus game is halted)
    if (this.gameHalted
      // and if the ball is behind the goal line
      && (this.ball.coord.y < oppGoal.y + goalDetectionMargin || this.ball.coord.y > ownGoal.y - goalDetectionMargin)) {
      const goalCenterX = ownGoal.x;
      // Don't let the ball escape the goal
      if (this.ball.coord.x < goalCenterX - goalWidth / 2) {
        this.ball.coord.x = goalCenterX - goalWidth / 2;
      }

      if (this.ball.coord.x > goalCenterX + goalWidth / 2) {
        this.ball.coord.x = goalCenterX + goalWidth / 2;
      }
    }
  }

  private checkIfBallHasBeenCaught(): void {
    const playersNearBall = this.players
      // A falling or celebrating player can't catch the ball
      .filter(it => it.state !== PlayerState.Falling && it.state !== PlayerState.Celebrating)
      // Only players close to the ball can catch it
      .filter(it => this.computeDistance(this.ball.coord, it.coord) < ballCatchingDistance)
      // If rolling, ball should be rolling towards player +/- 90°
      .filter(it => (this.ball.still || Math.cos(this.computeAngle(this.ball.coord, it.coord) - this.ball.angle) > Math.cos(Math.PI / 2)))
      // The closest player is the most likely to catch the ball
      .sort((a, b) => this.computeDistance(this.ball.coord, a.coord) - this.computeDistance(this.ball.coord, b.coord));

    for (const playerNearBall of playersNearBall) {
      // Can't catch ball if it is too fast
      if (Math.random() * shotVelocityMax > this.ball.velocity) {
        this.ball.owner = playerNearBall;
        break;
      }
    }
  }

  private checkIfGoalScored(): void {
    const goalCenterX = ownGoal.x;
    if (this.ball.coord.x > goalCenterX - goalWidth / 2 && this.ball.coord.x < goalCenterX + goalWidth / 2) {
      if (this.ball.coord.y < oppGoal.y + goalDetectionMargin) {
        this.scoreGoal(true);
      } else if (this.ball.coord.y > ownGoal.y - goalDetectionMargin) {
        this.scoreGoal(false);
      }
    }
  }

  private scoreGoal(forOwnTeam: boolean): void {
    if (forOwnTeam) {
      this.ownScore++;
    } else {
      this.oppScore++;
    }
    this.playGoalCelebration();
    const scorer = this.ball.owner ?? this.ball.formerOwner;
    this.ball.owner = null;
    for (const player of this.players) {
      if (player.ownTeam === forOwnTeam) {
        if (player === scorer) {
          this.celebratingCode = `game.move(player, {x: ${player.coord.x + 100}, y: ${player.coord.y}}, true);`;
          player.state = PlayerState.Celebrating;
        } else {
          player.state = PlayerState.CoCelebrating;
        }
      } else {
        player.state = PlayerState.Crying;
      }
    }
    this.ownTeamWillStart = !forOwnTeam;
    this.gameHalted = true;
    this.positionPlayersAndBallBeforeKickOff();
    this.openKickOffPopup();
  }

  private drawSprites(): void {
    this.fieldContext.drawImage(this.field, 0, 0, 456, 554, 0, 0, this.fieldContext.canvas.width, this.fieldContext.canvas.height);
    this.drawFieldLighting();
    this.drawMark();

    // Draw sprites from top to bottom (including the ball)
    const sprites: Sprite[] = [];
    sprites.push(...this.players);
    sprites.push(this.ball);

    // If players are still entering, other players wait before beginning the greeting anim
    let enteringPlayers = this.players.filter(player => player.state == PlayerState.Entering);
    if (enteringPlayers.length > 0) {
      let greetingPlayers = this.players.filter(player => player.state == PlayerState.Greeting);
      greetingPlayers.forEach(player => player.currentFrame = 0);
    }

    for (const sprite of sprites.sort((a, b) => a.offsetCoord.y - b.offsetCoord.y)) {
      sprite.animate(this.gameClock);
      if (!sprite.image.complete || sprite.image.naturalWidth === 0) {
        continue;
      }
      const currentFrame = Math.floor(sprite.currentFrame);
      this.fieldContext.drawImage(
        sprite.image,
        sprite.width * sprite.animData.frames[currentFrame].col,
        sprite.height * sprite.animData.frames[currentFrame].row,
        sprite.width, sprite.height,
        Math.round(sprite.offsetCoord.x) - sprite.widthBaseOffset,
        Math.round(sprite.offsetCoord.y) - sprite.heightBaseOffset,
        sprite.width, sprite.height);
      if (sprite instanceof Player && !this.gameHalted) {
        this.drawEnergyBar(sprite);
      }
    }

    this.drawSpotlight();
    this.drawWeather();
  }

  private drawFieldLighting(): void {
    if (this.fieldTheme === 'morning') {
      return;
    }

    this.fieldContext.save();
    if (this.fieldTheme === 'afternoon') {
      this.fieldContext.globalCompositeOperation = 'multiply';
      this.fieldContext.fillStyle = 'rgba(255, 174, 72, 0.2)';
    } else {
      this.fieldContext.globalCompositeOperation = 'multiply';
      this.fieldContext.fillStyle = 'rgba(8, 30, 58, 0.58)';
    }
    this.fieldContext.fillRect(0, 0, canvasWidth, canvasHeight);

    if (this.fieldTheme === 'night') {
      this.fieldContext.globalCompositeOperation = 'screen';
      const moonlight = this.fieldContext.createLinearGradient(0, 0, canvasWidth, canvasHeight);
      moonlight.addColorStop(0, 'rgba(78, 139, 178, 0.18)');
      moonlight.addColorStop(1, 'rgba(25, 61, 96, 0.06)');
      this.fieldContext.fillStyle = moonlight;
      this.fieldContext.fillRect(0, 0, canvasWidth, canvasHeight);
    }
    this.fieldContext.restore();
  }

  private drawWeather(): void {
    if (this.weatherMode === 'rain') {
      this.fieldContext.save();
      const brightField = this.fieldTheme === 'morning' || this.fieldTheme === 'afternoon';
      this.fieldContext.strokeStyle = brightField
        ? 'rgba(22, 76, 142, 0.72)'
        : 'rgba(195, 230, 255, 0.72)';
      this.fieldContext.lineWidth = 1.6;
      const phase = this.gameClock * 7;
      for (let index = 0; index < 72; index++) {
        const x = (index * 67 + phase) % canvasWidth;
        const y = (index * 43 + phase * 2) % canvasHeight;
        this.fieldContext.beginPath();
        this.fieldContext.moveTo(x, y);
        this.fieldContext.lineTo(x - 6, y + 18);
        this.fieldContext.stroke();

        if (index % 9 === 0) {
          this.fieldContext.beginPath();
          this.fieldContext.ellipse(x - 6, y + 19, 4, 1.5, 0, 0, Math.PI * 2);
          this.fieldContext.stroke();
        }
      }
      this.fieldContext.restore();
      return;
    }

    if (this.weatherMode === 'fog') {
      const fog = this.fieldContext.createLinearGradient(0, 0, canvasWidth, canvasHeight);
      fog.addColorStop(0, 'rgba(225, 235, 238, 0.12)');
      fog.addColorStop(0.45, 'rgba(235, 242, 244, 0.34)');
      fog.addColorStop(1, 'rgba(210, 225, 230, 0.16)');
      this.fieldContext.fillStyle = fog;
      this.fieldContext.fillRect(0, 0, canvasWidth, canvasHeight);
    }
  }

  private ensureAudioContext(): AudioContext | undefined {
    if (!this.audioContext) {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) {
        return undefined;
      }
      this.audioContext = new AudioContextConstructor();
    }
    return this.audioContext;
  }

  private createCrowdNoiseBuffer(context: AudioContext, seconds: number): AudioBuffer {
    const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let smoothedNoise = 0;
    for (let index = 0; index < samples.length; index++) {
      smoothedNoise = smoothedNoise * 0.92 + (Math.random() * 2 - 1) * 0.08;
      const wave = Math.sin(index / context.sampleRate * Math.PI * 2 * 1.7);
      samples[index] = smoothedNoise * (0.72 + wave * 0.18);
    }
    return buffer;
  }

  private startStadiumAmbience(): void {
    if (this.ambientSource || !this.soundEnabled) {
      return;
    }
    const context = this.ensureAudioContext();
    if (!context) {
      return;
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = this.createCrowdNoiseBuffer(context, 4);
    source.loop = true;
    filter.type = 'bandpass';
    filter.frequency.value = 850;
    filter.Q.value = 0.35;
    const startAt = context.currentTime;
    gain.gain.setValueAtTime(0.015, startAt);
    gain.gain.linearRampToValueAtTime(0.1, startAt + 6);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    this.ambientSource = source;
    this.ambientGain = gain;
  }

  private stopStadiumAmbience(): void {
    this.ambientSource?.stop();
    this.ambientSource?.disconnect();
    this.ambientGain?.disconnect();
    this.ambientSource = undefined;
    this.ambientGain = undefined;
  }

  private playGoalCelebration(): void {
    if (!this.soundEnabled) {
      return;
    }
    const context = this.ensureAudioContext();
    if (!context) {
      return;
    }

    const startAt = context.currentTime;
    const masterGain = context.createGain();
    masterGain.gain.setValueAtTime(0.0001, startAt);
    masterGain.gain.exponentialRampToValueAtTime(0.14, startAt + 0.04);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 1.8);
    masterGain.connect(context.destination);

    [392, 523.25, 659.25].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      oscillator.type = index === 0 ? 'square' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, startAt);
      oscillator.frequency.linearRampToValueAtTime(frequency * 1.08, startAt + 0.65);
      oscillator.connect(masterGain);
      oscillator.start(startAt + index * 0.08);
      oscillator.stop(startAt + 1.8);
    });

    const cheer = context.createBufferSource();
    const cheerFilter = context.createBiquadFilter();
    const cheerGain = context.createGain();
    cheer.buffer = this.createCrowdNoiseBuffer(context, 2.2);
    cheerFilter.type = 'bandpass';
    cheerFilter.frequency.value = 1400;
    cheerGain.gain.setValueAtTime(0.05, startAt);
    cheerGain.gain.linearRampToValueAtTime(0.3, startAt + 0.18);
    cheerGain.gain.exponentialRampToValueAtTime(0.001, startAt + 2.2);
    cheer.connect(cheerFilter).connect(cheerGain).connect(context.destination);
    cheer.start(startAt);
  }

  private showGoalNotice(): void {
    this.clearGoalNoticeTimer();
    this.goalNoticeVisible = true;
    this.goalNoticeTimer = window.setTimeout(() => {
      this.goalNoticeVisible = false;
      this.goalNoticeTimer = undefined;
      this.kickOff();
    }, 1800);
  }

  private clearGoalNoticeTimer(): void {
    if (this.goalNoticeTimer !== undefined) {
      window.clearTimeout(this.goalNoticeTimer);
      this.goalNoticeTimer = undefined;
    }
  }

  private drawMark(): void {
    let player: Player;
    let mark: HTMLImageElement;
    const scorer = this.players.find(player => player.state === PlayerState.Celebrating);
    if (scorer) {
      player = scorer;
      mark = this.scorerMark;
    } else if (this.ball.owner) {
      player = this.ball.owner;
      mark = this.ownerMark;
      const centerX = Math.round(player.offsetCoord.x);
      const centerY = Math.round(player.offsetCoord.y) - 18;
      const pulse = 2 + Math.sin(this.gameClock / 3) * 2;
      this.fieldContext.save();
      this.fieldContext.beginPath();
      this.fieldContext.arc(centerX, centerY, 22 + pulse, 0, Math.PI * 2);
      this.fieldContext.strokeStyle = '#ffd400';
      this.fieldContext.lineWidth = 3;
      this.fieldContext.stroke();
      this.fieldContext.fillStyle = '#202020';
      this.fieldContext.fillRect(centerX - 23, centerY - 39, 46, 15);
      this.fieldContext.fillStyle = '#ffffff';
      this.fieldContext.font = 'bold 9px Arial';
      this.fieldContext.textAlign = 'center';
      this.fieldContext.fillText('BALON', centerX, centerY - 28);
      this.fieldContext.restore();
    } else {
      return;
    }

    this.fieldContext.drawImage(
      mark,
      Math.round(player.offsetCoord.x) - mark.width / 2,
      Math.round(player.offsetCoord.y) - mark.height / 2);
  }

  private drawEnergyBar(player: Player): void {
    const x0 = Math.round(player.offsetCoord.x) - 15;
    const y0 = Math.round(player.offsetCoord.y) - 52;
    // Create a huge gradient, centered on the energy position, so that the energy bar color appears uniform
    const gradient = this.fieldContext.createLinearGradient(x0 - 1000 * player.energy, y0, x0 + 1000 * (100 - player.energy), y0);
    gradient.addColorStop(0, 'red');
    gradient.addColorStop(0.3, 'orange');
    gradient.addColorStop(1, 'lime');
    this.fieldContext.strokeRect(x0, y0, energyBarWidth, energyBarHeight);
    this.fieldContext.fillStyle = 'darkslategray';
    this.fieldContext.fillRect(x0 + 1, y0 + 1, energyBarWidth - 2, energyBarHeight - 2);
    this.fieldContext.fillStyle = gradient;
    this.fieldContext.fillRect(x0 + 1, y0 + 1, (energyBarWidth - 2) * player.energy / 100, energyBarHeight - 2);
  }

  private drawSpotlight(): void {
    const scorer = this.players.find(player => player.state === PlayerState.Celebrating);
    if(!scorer) {
      return;
    }

    const spotlightSourceOffset = 200;
    const distanceBetweenSpotlightSourceAndScorer = this.getDistance({x: canvasWidth/2, y: -spotlightSourceOffset}, {x: scorer.offsetCoord.x, y: scorer.offsetCoord.y - 12});
    const distanceBetweenSpotlightSourceAndField = distanceBetweenSpotlightSourceAndScorer * spotlightSourceOffset / (spotlightSourceOffset + scorer.offsetCoord.y - 12);
    this.fieldContext.beginPath();
    this.fieldContext.moveTo(canvasWidth/2, -spotlightSourceOffset);
    this.fieldContext.lineTo(scorer.offsetCoord.x - 28, scorer.offsetCoord.y - 12);
    this.fieldContext.lineTo(scorer.offsetCoord.x + 28, scorer.offsetCoord.y - 12);
    this.fieldContext.closePath();
    const gradient = this.fieldContext.createRadialGradient(canvasWidth/2, -spotlightSourceOffset, distanceBetweenSpotlightSourceAndField, canvasWidth/2, -spotlightSourceOffset, distanceBetweenSpotlightSourceAndScorer);
    gradient.addColorStop(0, '#f8ff00C0');
    gradient.addColorStop(1, '#f8ff0020');
    this.fieldContext.fillStyle = gradient;
    this.fieldContext.fill();
  }

  private move(player: Player, target: SpriteCoord | Player, isSprinting: boolean): void {
    const targetCoord = this.getSpritePosition(target);
    // When entering, stop on target and greet
    if (player.state === PlayerState.Entering && this.computeDistance(player.coord, targetCoord) < 2) {
      player.state = PlayerState.Greeting;
      return;
      // else if not entering
    } else if (player.state !== PlayerState.Entering
      // and not running to score a goal
      && !(this.ball.owner === player && targetCoord === this.getGoal(player, false))
      // and close enough to the target
      && this.computeDistance(player.coord, targetCoord) < moveThreshold
    ) {
      // don't go closer
      return;
    }
    const directAngle = this.computeAngle(player.coord, targetCoord);
    const correctedAngle = this.computeAngleToAvoidCollisions(player, directAngle);
    let velocity = this.ball.owner === player ? ballOwnerVelocity : nonBallOwnerVelocity;
    if (isSprinting) {
      velocity *= sprintingVelocityFactor;
    }
    player.coord.x += velocity * Math.cos(correctedAngle);
    player.coord.y += velocity * Math.sin(correctedAngle);
    player.angle = correctedAngle;
    player.still = false;
    if (isSprinting && player.state !== PlayerState.Entering && player.state !== PlayerState.Celebrating) {
      player.energy = player.energy - 2 * Math.random();
      player.isSprinting = true;
    }
    if (player.energy === 0) {
      player.state = PlayerState.Falling;
      if (this.ball.owner === player) {
        this.ball.owner = null;
        this.ball.coord.y = this.ball.coord.y - 7; // move ball up so that it is drawn before falling player
      }
    }
  }

  private computeAngleToAvoidCollisions(player: Player, directAngle: number): number {
    // Don't avoid collision if one doesn't have the ball
    if (this.ball.owner !== player) {
      return directAngle;
    }
    const closestOpp = this.getPlayer(player, false, null, null, true, player.coord);
    // If all opponents are falling, no collision to avoid
    if (closestOpp.state === PlayerState.Falling) {
      return directAngle;
    }
    const closestOppDistance = this.computeDistance(player.coord, closestOpp.coord);
    // Don't avoid collision if opponent is far
    if (closestOppDistance > opponentsAvoidDist) {
      return directAngle;
    }
    const closestOppAngle = this.computeAngle(player.coord, closestOpp.coord);
    // If opponent is at more than 90° from direct angle don't avoid him
    if (Math.cos(directAngle - closestOppAngle) <= 0) {
      return directAngle;
    }
    if (directAngle === closestOppAngle) {
      // If opponent is in front, choose right or left randomly
      return Math.random() > 0.5 ? directAngle + Math.PI / 2 : directAngle - Math.PI / 2;
      // Else new angle at 90° from opponent angle to avoid him
    } else if (Math.sin(directAngle - closestOppAngle) > 0) {
      return closestOppAngle + Math.PI / 2;
    } else {
      return closestOppAngle - Math.PI / 2;
    }
  }

  private shoot(player: Player, target: SpriteCoord | Player, passingToCaller = false): void {
    if (this.ball.owner !== player) {
      return;
    }

    // When player just received ball, he can't make a pass yet
    if (this.ball.owningTime < 5) {
      return;
    }

    // Don't pass the ball to a falling player
    if (target instanceof Player && target.state == PlayerState.Falling) {
      return;
    }

    const targetCoord = this.getSpritePosition(target);
    // Don't shoot at player own position
    if (this.computeDistance(player.coord, targetCoord) === 0) {
      return;
    }
    const perfectAngle = this.computeAngle(player.coord, targetCoord);
    // Add angle error
    const randomizedAngle = perfectAngle + shotAngleErrorMargin / 90 * Math.PI * (Math.random() - 0.5);
    this.ball.angle = randomizedAngle;
    this.ball.owner.angle = randomizedAngle;

    let velocity;
    if (targetCoord === ownGoal || targetCoord === oppGoal) {
      // When shooting to a goal, use max velocity
      velocity = shotVelocityMax;
    } else {
      // Otherwise compute exact velocity to send the ball exactly on target
      velocity = Math.min(shotVelocityMax, this.getPerfectVelocity(player, targetCoord));
    }
    // Add velocity error
    this.ball.velocity = velocity * (1 + shotVelocityErrorMargin * (2 * Math.random() - 1));
    this.ball.owner = null;

    // Remove all callers
    this.ball.resetCallers();
    this.players.forEach(player => {
      if (player.state == PlayerState.Calling) player.state = PlayerState.Playing;
    })

    player.state = passingToCaller ? PlayerState.PassingToCaller : PlayerState.Shooting;
  }

  private getPerfectVelocity(player: Player, targetCoord: SpriteCoord): number {
    const totalDist = this.computeDistance(player.coord, targetCoord);
    // totalDist = 1 + 2 + 3 + ... + perfectVelocity
    // totalDist = perfectVelocity * (1 + perfectVelocity) / 2
    // perfectVelocity² + perfectVelocity - 2 * totalDist = 0
    return (Math.sqrt(8 * totalDist) - 1) / 2;
  }

  private isClosest(player: Player, posRef: SpriteCoord | Player): boolean {
    const closestTeammate = this.getPlayer(player, true, null, null, true, posRef);
    // If all teammates are falling, I'm the closest
    if (closestTeammate.state == PlayerState.Falling) {
      return true;
    }
    const posRefCoord = this.getSpritePosition(posRef);
    return this.computeDistance(player.coord, posRefCoord) <= this.computeDistance(closestTeammate.coord, posRefCoord);
  }

  private getDistance(targetA: SpriteCoord | Player, targetB: SpriteCoord | Player): number {
    return this.computeDistance(this.getSpritePosition(targetA), this.getSpritePosition(targetB));
  }

  private getMiddle(pos1: SpriteCoord | Player, pos2: SpriteCoord | Player): SpriteCoord {
    return {
      x: (this.getSpritePosition(pos1).x + this.getSpritePosition(pos2).x) / 2,
      y: (this.getSpritePosition(pos1).y + this.getSpritePosition(pos2).y) / 2
    };
  }

  private playerIsRoleAndSide(player: Player, isAtkRole: boolean | null, isRightSide: boolean | null): boolean {
    return (isAtkRole === null || isAtkRole === player.isAtkRole) &&
      (isRightSide === null || isRightSide === player.isRightSide);
  }

  private itemInGrid(invertCoord: boolean,
    item: SpriteCoord | Player,
    col: 0 | 1 | 2 | 3 | 4 | 5,
    row: 0 | 1 | 2 | 3 | 4 | 5): boolean {
    const newCol = col === 0 ? 0 : (invertCoord ? 6 - col : col);
    const newRow = row === 0 ? 0 : (invertCoord ? 6 - row : row);
    const itemCoord = this.getSpritePosition(item);
    if (newCol !== 0 &&
      (itemCoord.x < columns[newCol - 1].start || itemCoord.x > columns[newCol - 1].end)) {
      return false;
    }
    if (newRow !== 0 &&
      (itemCoord.y < rows[newRow - 1].start || itemCoord.y > rows[newRow - 1].end)) {
      return false;
    }
    return true;
  }

  private computeDistance(coordA: SpriteCoord, coordB: SpriteCoord): number {
    return Math.sqrt((coordB.x - coordA.x) ** 2 + (coordB.y - coordA.y) ** 2);
  }

  private computeAngle(from: SpriteCoord, to: SpriteCoord): number {
    return Math.atan2(to.y - from.y, to.x - from.x);
  }

  private getPlayer(player: Player,
    isOwnTeam: boolean,
    isAtkRole: boolean | null,
    isRightSide: boolean | null,
    isNear: boolean,
    posRef: SpriteCoord | Player): Player {

    // Filter by position (role, side and team)
    let filteredPlayers = this.players
      .filter(it => isAtkRole === null || isAtkRole === it.isAtkRole)
      .filter(it => isRightSide === null || isRightSide === it.isRightSide)
      .filter(it => it.ownTeam === (isOwnTeam ? player.ownTeam : !player.ownTeam));

    if (filteredPlayers.length === 1) {
      return filteredPlayers[0];
    }

    // Discard current player
    filteredPlayers = filteredPlayers.filter(it => it !== player);

    if (filteredPlayers.length === 1) {
      return filteredPlayers[0];
    }

    const posRefCoord = this.getSpritePosition(posRef);
    return filteredPlayers
      // Discard the position reference if it is a player
      .filter(it => posRef instanceof Player ? (it !== posRef) : true)
      .sort((playerA, playerB) => {
        // If a player is falling, sort it out
        if (playerA.state === PlayerState.Falling && playerB.state !== PlayerState.Falling) {
          return 1;
        } else if (playerB.state === PlayerState.Falling && playerA.state !== PlayerState.Falling) {
          return -1;
        } else {
          // Otherwise sort by distance to posRefCoord
          return isNear ?
            this.computeDistance(posRefCoord, playerA.coord) - this.computeDistance(posRefCoord, playerB.coord) :
            this.computeDistance(posRefCoord, playerB.coord) - this.computeDistance(posRefCoord, playerA.coord);
        }
      })[0];
  }

  private getGoal(player: Player, own: boolean): SpriteCoord {
    if (player.ownTeam && own || !player.ownTeam && !own) {
      return ownGoal;
    } else {
      return oppGoal;
    }
  }

  private getGridPosition(invertCoord: boolean, col: 1 | 2 | 3 | 4 | 5, row: 1 | 2 | 3 | 4 | 5): SpriteCoord {
    const newCol = invertCoord ? 6 - col : col;
    const newRow = invertCoord ? 6 - row : row;
    return {
      x: (columns[newCol - 1].start + columns[newCol - 1].end) / 2,
      y: (rows[newRow - 1].start + rows[newRow - 1].end) / 2
    };
  }

  private getTargetPosition(player: Player): SpriteCoord {
    const col = player.isRightSide ? 4 : 2;
    const row = player.isAtkRole ? 2 : 5;
    return this.getGridPosition(!player.ownTeam, col, row);
  }

  private getSpritePosition(input: SpriteCoord | Player): SpriteCoord {
    return input instanceof Player ? input.coord : input;
  }

  private callForBall(player: Player) {
    player.angle = this.computeAngle(player.coord, this.ball.coord);
    player.state = PlayerState.Calling;
    this.ball.caller = player;
  }

  private useBlock(player: Player, blockId: string) {
    player.lastBlockId = blockId;
  }
}
