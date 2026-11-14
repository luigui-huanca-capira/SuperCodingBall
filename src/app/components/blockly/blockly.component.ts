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

import {Component, ElementRef, isDevMode, OnDestroy, OnInit, TemplateRef, ViewChild} from '@angular/core';

import * as Blockly from 'blockly';
import {Events, WorkspaceSvg} from 'blockly';
import '@blockly/field-slider';
import {CodeService, RecursiveActionEvent} from '../../services/code.service';
import {ActivatedRoute, Router} from '@angular/router';
import {NgbModal, NgbTooltip} from '@ng-bootstrap/ng-bootstrap';
import {DisplayType, GameComponent} from '../game/game.component';
import {OnlineService} from '../../services/online.service';
import {LocalStorageService} from '../../services/local-storage.service';
import {Tooltip} from 'bootstrap';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {TouchDevicesService} from '../../services/touch-devices.service';
import {firstValueFrom} from 'rxjs';
import {Girl1Icon, Girl2Icon, Guy1Icon, Guy2Icon, IDebugIcon} from './debug-icons';
import {CommonModule} from '@angular/common';
import {
  CHARACTER_POSITIONS,
  CharacterPosition,
  DEFAULT_CHARACTER_ID,
  getPlayableCharacter,
  PLAYABLE_CHARACTERS,
  PlayableCharacter
} from '../../models/playable-character';
import {PositionGridCell} from '../../models/playable-character';
import {
  CharacterCustomization,
  DEFAULT_CHARACTER_CUSTOMIZATION,
  HAIR_STYLES,
  OUTFIT_PRESETS,
  recolorCharacterPixels,
  PROFILE_COLORS
} from '../../models/character-customization';
const actionBlockTypes = ['shoot', 'move', 'sprint', 'call_for_ball'];

@Component({
  selector: 'app-blockly',
  imports: [CommonModule, TranslatePipe, NgbTooltip, GameComponent],
  templateUrl: './blockly.component.html',
  styleUrls: ['./blockly.component.scss']
})
export class BlocklyComponent implements OnInit, OnDestroy {
  @ViewChild('gameComponent') gameComponent?: GameComponent;
  @ViewChild('profileCanvas') profileCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('recursiveActionContent') recursiveActionContent?: TemplateRef<any>;
  @ViewChild('stopGameContent') private stopGameContent: any;
  recursiveActionName = {value: ''};
  private workspace?: WorkspaceSvg;
  private _gameLaunched = false;
  get gameLaunched(): boolean {
    return this._gameLaunched;
  }

  set gameLaunched(value: boolean) {
    this._gameLaunched = value;
    this.workspace?.dispose();
    this.workspace = (this._gameLaunched ? this.getViewingWorkspace() : this.getEditingWorkspace());
    this.loadBlocksFromLocalStorage(this.workspace);
  }

  private lastBlockIds = ['', '', '', ''];
  readonly isOnline: boolean;
  private readonly opponentId: string;
  debug: boolean;
  readonly playableCharacters = PLAYABLE_CHARACTERS;
  readonly characterPositions = CHARACTER_POSITIONS;
  readonly hairStyles = HAIR_STYLES;
  readonly profileColors = PROFILE_COLORS;
  readonly outfitPresets = OUTFIT_PRESETS;
  readonly gridIndexes = [1, 2, 3, 4, 5] as const;
  profileDraft: CharacterCustomization = {...DEFAULT_CHARACTER_CUSTOMIZATION};
  profileCustomized = false;
  editingCharacterId = DEFAULT_CHARACTER_ID;

  get selectedCharacter(): PlayableCharacter {
    return getPlayableCharacter(this.localStorageService.getSelectedCharacterId());
  }

  get editingCharacter(): PlayableCharacter {
    return getPlayableCharacter(this.editingCharacterId);
  }

  get selectedCharacterPosition(): CharacterPosition {
    return this.localStorageService.getSelectedCharacterPosition();
  }

  constructor(
    private localStorageService: LocalStorageService,
    private translate: TranslateService,
    public codeService: CodeService,
    private onlineService: OnlineService,
    private router: Router,
    private route: ActivatedRoute,
    public modalService: NgbModal,
    public touchDevicesService: TouchDevicesService
  ) {
    this.debug = isDevMode();
    this.isOnline = this.router.url.includes('/online/');
    this.opponentId = this.route.snapshot.paramMap.get('id') ?? '';
  }

  ngOnInit(): void {
    this.gameLaunched = false;
    this.customizeMyActionsCategory();
  }

  setCategoryTooltips(): void {
    if (!this.touchDevicesService.isTouchDevice()) {
      this.setCategoryTooltip('customIconEvent', 'EVENTS');
      this.setCategoryTooltip('customIconCondition', 'CONDITIONS');
      this.setCategoryTooltip('customIconAction', 'ACTIONS');
      this.setCategoryTooltip('customIconPosition', 'POSITIONS');
      this.setCategoryTooltip('customIconValue', 'VALUES');
      this.setCategoryTooltip('customIconAdvanced', 'ADVANCED');
      this.setCategoryTooltip('customIconMyActions', 'MY_ACTIONS');
    }
  }

  private async setCategoryTooltip(categoryStyle: string, categoryKey: string) {
    const wording = await firstValueFrom(this.translate.get(`BLOCKS.${categoryKey}`));
    const categoryElement = document.getElementsByClassName(categoryStyle).item(0)!!.parentElement!!.parentElement!!;
    Tooltip.getOrCreateInstance(categoryElement, {title: wording, placement: 'auto'});

  }

  private async customizeMyActionsCategory() {
    // The procedure category is created automatically by Blockly
    // We just modify its definition callback to add the 'My Actions' label
    // and a separator between definition and call blocks
    const wording = await firstValueFrom(this.translate.get('BLOCKS.MY_ACTIONS'));
    const procedureCategoryCallback = this.workspace?.getToolboxCategoryCallback('PROCEDURE')!
    this.workspace?.registerToolboxCategoryCallback('PROCEDURE', workspace => {
      const procedureBlocks = procedureCategoryCallback(workspace) as Blockly.utils.toolbox.BlockInfo[];
      const procedureLabel: Blockly.utils.toolbox.LabelInfo = {
        kind: 'label',
        text: wording,
        id: undefined,
      }
      const procedureSeparator: Blockly.utils.toolbox.SeparatorInfo = {
        kind: 'sep',
        gap: 40,
        id: undefined,
        cssconfig: undefined,
      }
      return [procedureLabel, procedureBlocks[0], procedureSeparator].concat(procedureBlocks.slice(1))
    });
  }

  getEditingWorkspace(): Blockly.WorkspaceSvg {
    const blocklyDiv = document.getElementById('blocklyDiv')!;
    const workspace = this.codeService.getWorkspace(blocklyDiv, {
      move: {
        scrollbars: true,
        drag: true,
        wheel: false
      },
      theme: this.codeService.customEditingTheme,
      zoom: {
        controls: false,
        wheel: true,
        pinch: true,
        maxScale: 1,
        minScale: 0.1
      }
    });
    this.setCategoryTooltips();
    return workspace;
  }

  getViewingWorkspace(): Blockly.WorkspaceSvg {
    const blocklyDiv = document.getElementById('blocklyDiv')!;
    return this.codeService.getWorkspace(blocklyDiv, {
      readOnly: true,
      move: {
        scrollbars: true,
        drag: true,
        wheel: false
      },
      theme: this.codeService.customViewingTheme,
      zoom: {
        controls: false,
        wheel: true,
        pinch: true,
        maxScale: 1,
        minScale: 0.1
      }
    });
  }

  ngOnDestroy(): void {
    // Case where component was not completely initialized (e.g. when hitting back on game result modal)
    if (!this.workspace) {
      return;
    }
    // If game is launched, blocks are readonly and should not be saved
    // They have been saved before game launch
    if (!this.gameLaunched) {
      const ownBlocks = CodeService.getBlocksFromWorkspace(this.workspace);
      this.localStorageService.saveBlocks(ownBlocks);
    }
    this.workspace.dispose();
    this.modalService.dismissAll();
  }

  play(): void {
    if (this.workspace) {
      const ownBlocks = CodeService.getBlocksFromWorkspace(this.workspace);
      this.localStorageService.saveBlocks(ownBlocks);
      if (this.isOnline) {
        this.onlineService.updateUserBlocks(ownBlocks);
      }

      if (this.gameComponent?.displayType == DisplayType.Hidden) {
        this.router.navigate([`/play/${this.isOnline ? 'online' : 'offline'}/` + this.opponentId]);
      } else {
        this.gameComponent?.loadOwnCode();
        this.gameLaunched = true;
      }
    }
  }

  openExitConfirmPopup(content: TemplateRef<any>): void {
    this.modalService.open(content)
      .result.then((exitValidated: boolean) => {
        if (exitValidated) {
          this.backToOpponentsList();
        }
      }, () => { });
  }

  backToOpponentsList(): void {
    if (this.gameLaunched) {
      this.gameComponent?.stopGame();
      this.gameLaunched = false;
    }
    if (this.isOnline) {
      this.router.navigate(['/online-opponents']);
    } else {
      this.router.navigate(['/offline-opponents']);
    }
  }

  openDeletePopup(content: TemplateRef<any>): void {
    this.modalService.open(content)
      .result.then((deletionValidated: boolean) => {
        if (deletionValidated) {
          this.workspace?.clear();
          this.workspace?.setScale(1);
        }
      }, () => { });
  }

  openHowTo(content: TemplateRef<any>): void {
    const resumeAfterHelp = this.gameLaunched && this.gameComponent && !this.gameComponent.gamePaused;
    if (this.gameLaunched && this.gameComponent) {
      this.gameComponent.gamePaused = true;
    }

    this.modalService.open(content, {size: 'lg', scrollable: true})
      .result.then(() => {
        if (resumeAfterHelp) {
          this.gameComponent!.gamePaused = false;
        }
      }, () => {
        if (resumeAfterHelp) {
          this.gameComponent!.gamePaused = false;
        }
      });
  }

  selectCharacter(character: PlayableCharacter): void {
    this.localStorageService.setSelectedCharacterId(character.id);
    this.profileDraft = this.localStorageService.getCharacterCustomization(character.id);
    this.profileCustomized = this.localStorageService.hasCharacterCustomization(character.id);
  }

  openProfileEditor(content: TemplateRef<any>): void {
    this.chooseProfileCharacter(this.selectedCharacter.id);
    this.modalService.open(content, {centered: true, size: 'lg'}).shown.subscribe(() => this.renderProfilePreview());
  }

  chooseProfileCharacter(characterId: string): void {
    this.editingCharacterId = characterId;
    this.profileDraft = this.localStorageService.getCharacterCustomization(characterId);
    this.profileCustomized = this.localStorageService.hasCharacterCustomization(characterId);
    this.renderProfilePreview();
  }

  updateProfile<K extends keyof CharacterCustomization>(key: K, value: CharacterCustomization[K]): void {
    this.profileDraft = {...this.profileDraft, [key]: value};
    this.profileCustomized = true;
    this.localStorageService.setCharacterCustomization(this.editingCharacter.id, this.profileDraft);
    this.renderProfilePreview();
    this.gameComponent?.refreshSelectedCharacter();
  }

  resetProfile(): void {
    this.localStorageService.resetCharacterCustomization(this.editingCharacter.id);
    this.profileDraft = {...DEFAULT_CHARACTER_CUSTOMIZATION};
    this.profileCustomized = false;
    this.renderProfilePreview();
    this.gameComponent?.refreshSelectedCharacter();
  }

  private renderProfilePreview(): void {
    const canvas = this.profileCanvas?.nativeElement;
    if (!canvas) {
      return;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    const image = new Image();
    const spriteAsset = this.editingCharacter.spriteAsset;
    image.onload = () => {
      context.imageSmoothingEnabled = false;
      if (!this.profileCustomized) {
        context.clearRect(0, 0, 64, 64);
        context.drawImage(image, 0, 24 * 64, 64, 64, 0, 0, 64, 64);
        return;
      }
      const finish = (reference?: ImageData) => {
        context.clearRect(0, 0, 64, 64);
        context.drawImage(image, 0, 24 * 64, 64, 64, 0, 0, 64, 64);
        recolorCharacterPixels(context, 64, 64, this.profileDraft, spriteAsset, reference);
      };
      if (spriteAsset.startsWith('nova')) {
        const reference = new Image();
        reference.onload = () => {
          const referenceCanvas = document.createElement('canvas');
          referenceCanvas.width = 64;
          referenceCanvas.height = 64;
          const referenceContext = referenceCanvas.getContext('2d');
          if (!referenceContext) return finish();
          referenceContext.drawImage(reference, 0, 24 * 64, 64, 64, 0, 0, 64, 64);
          finish(referenceContext.getImageData(0, 0, 64, 64));
        };
        reference.src = 'assets/sprites/girl1.png';
      } else finish();
    };
    image.src = `assets/sprites/${spriteAsset}.png`;
  }

  selectOutfit(preset: typeof OUTFIT_PRESETS[number]): void {
    this.profileDraft = {...this.profileDraft, ...preset};
    this.profileCustomized = true;
    this.localStorageService.setCharacterCustomization(this.editingCharacter.id, this.profileDraft);
    this.renderProfilePreview();
    this.gameComponent?.refreshSelectedCharacter();
  }

  isOutfitSelected(preset: typeof OUTFIT_PRESETS[number]): boolean {
    return this.profileDraft.shirtColor === preset.shirtColor
      && this.profileDraft.shortsColor === preset.shortsColor
      && this.profileDraft.shoesColor === preset.shoesColor;
  }

  selectCharacterPosition(position: CharacterPosition): void {
    this.localStorageService.setSelectedCharacterPosition(position);
    this.localStorageService.setCharacterAtPosition(position, this.selectedCharacter.id);
    this.gameComponent?.refreshSelectedCharacter();
  }

  selectPositionGridCell(col: 1 | 2 | 3 | 4 | 5, row: 1 | 2 | 3 | 4 | 5): void {
    this.localStorageService.setPositionGridCell(this.selectedCharacterPosition, {col, row});
    this.gameComponent?.refreshSelectedCharacter();
  }

  positionGridCell(position: CharacterPosition): PositionGridCell {
    return this.localStorageService.getPositionGridCell(position);
  }

  positionLeft(position: CharacterPosition): number {
    return 6.15 + (this.positionGridCell(position).col - 0.5) * 17.54;
  }

  positionTop(position: CharacterPosition): number {
    return 4.87 + (this.positionGridCell(position).row - 0.5) * 18.05;
  }

  isSelectedGridCell(col: number, row: number): boolean {
    const cell = this.positionGridCell(this.selectedCharacterPosition);
    return cell.col === col && cell.row === row;
  }

  playerAssetAt(position: CharacterPosition, originalAsset: string): string {
    const characterId = this.localStorageService.getCharacterAtPosition(position);
    return characterId ? getPlayableCharacter(characterId).spriteAsset : originalAsset;
  }

  portraitAtPosition(position: CharacterPosition): string {
    const characterId = this.localStorageService.getCharacterAtPosition(position);
    return characterId ? getPlayableCharacter(characterId).portraitAsset : 'assets/icons/user-solid.png';
  }

  loadBlocksFromLocalStorage(workspace: WorkspaceSvg): void {
    const blocks = this.codeService.loadOwnBlocksFromLocalStorage();
    CodeService.loadBlocksInWorkspace(blocks, workspace);
    workspace.zoomToFit();
    workspace.addChangeListener((event: Events.Abstract) => {
      if (event instanceof RecursiveActionEvent) {
        this.recursiveActionName.value = event.recursiveActionName;
        this.modalService.open(this.recursiveActionContent);
        this.workspace?.undo(false)
      }
    });
  }

  undo(): void {
    this.workspace?.undo(false);
  }

  redo(): void {
    this.workspace?.undo(true);
  }

  async loadOpp(): Promise<void> {
    if (this.workspace) {
      const blocks = await this.codeService.loadOppBlocks(
        this.router.url.includes('/online/'),
        this.route.snapshot.paramMap.get('id') ?? ''
      );
      CodeService.loadBlocksInWorkspace(blocks, this.workspace)
      this.workspace.zoomToFit();
    }
  }

  highlightBlocks(blockIds: string[]) {
    this.highlightBlock(blockIds, 0, Girl1Icon, 'Girl1Icon');
    this.highlightBlock(blockIds, 1, Guy1Icon, 'Guy1Icon');
    this.highlightBlock(blockIds, 2, Girl2Icon, 'Girl2Icon');
    this.highlightBlock(blockIds, 3, Guy2Icon, 'Guy2Icon');
  }

  highlightBlock(blockIds: string[], playerNumber: number, playerIcon: IDebugIcon, playerIconType: string) {
    if (this.lastBlockIds[playerNumber] != blockIds[playerNumber]) {
      const oldBlock = this.workspace?.getBlockById(this.lastBlockIds[playerNumber]);
      if (oldBlock) {
        oldBlock.removeIcon(new Blockly.icons.IconType(playerIconType));
      }
      this.lastBlockIds[playerNumber] = blockIds[playerNumber];
      const newBlock = this.workspace?.getBlockById(this.lastBlockIds[playerNumber]);
      if (newBlock && actionBlockTypes.includes(newBlock.type)) {
        newBlock.addIcon(new playerIcon(newBlock));
      }
    }
  }

  stopGame(): void {
    this.modalService.open(this.stopGameContent, {size: 'sm'})
      .result.then((stopValidated: boolean) => {
        if (stopValidated) {
          this.gameLaunched = false;
          this.gameComponent?.stopGame();
        }
      }, () => { });
  }
}
