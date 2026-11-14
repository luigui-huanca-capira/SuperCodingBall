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

import {Injectable, isDevMode} from '@angular/core';
import {
  CharacterPosition,
  DEFAULT_CHARACTER_ID,
  DEFAULT_CHARACTER_POSITION,
  DEFAULT_POSITION_GRID,
  PositionGridCell
} from '../models/playable-character';
import {
  CharacterCustomization,
  DEFAULT_CHARACTER_CUSTOMIZATION
} from '../models/character-customization';
import {FieldTheme, GameSpeed, WeatherMode} from '../models/game-settings';

type CharacterAssignments = Partial<Record<CharacterPosition, string>>;
const characterPositions: CharacterPosition[] = [
  'attacker-left',
  'attacker-right',
  'defender-left',
  'defender-right'
];

@Injectable({
  providedIn: 'root'
})
export class LocalStorageService {
  getTrackingDisabledStatus(): boolean {
    return localStorage.getItem('tracking-disabled') === 'true';
  }

  setTrackingDisabledStatus(disabled: boolean): void {
    localStorage.setItem('tracking-disabled', String(disabled));
  }

  getLocalStrategies(): {id: string, won: boolean}[] {
    return [
      'do-nothing',
      '1player-only',
      'all-defenders',
      'defenders-pass-to-attackers',
      'only-passes',
      '3attackers',
      'column',
      'sprinters'
    ].map(opponentId => ({
      id: opponentId,
      won: this.getOfflineWonStatus(opponentId)
    }));
  }

  isStrongEnough(): boolean {
    return this.getLocalStrategies().filter(it => it.won).length >= 3;
  }

  loadBlocks(): string {
    return localStorage.getItem('savedBlocks') || '{}';
  }

  saveBlocks(savedBlocks: string): void {
    if (isDevMode()) {
      console.log(JSON.stringify(JSON.parse(savedBlocks), null, " "));
    }
    localStorage.setItem('savedBlocks', savedBlocks);
  }

  getOfflineWonStatus(opponentId: string): boolean {
    return !!localStorage.getItem(opponentId);
  }

  setOfflineWonStatus(opponentId: string): void {
    localStorage.setItem(opponentId, 'won');
  }

  clearLocalStorage(): void {
    localStorage.clear();
  }

  getAcceleratedGameStatus(): boolean {
    return localStorage.getItem('accelerated') !== 'false';
  }

  setAcceleratedGameStatus(accelerated: boolean): void {
    localStorage.setItem('accelerated', String(accelerated));
  }

  getGameSpeed(): GameSpeed {
    const saved = localStorage.getItem('game-speed');
    if (saved === 'slow' || saved === 'normal' || saved === 'fast') {
      return saved;
    }
    return this.getAcceleratedGameStatus() ? 'fast' : 'normal';
  }

  setGameSpeed(speed: GameSpeed): void {
    localStorage.setItem('game-speed', speed);
    localStorage.setItem('accelerated', String(speed === 'fast'));
  }

  getFieldTheme(): FieldTheme {
    const saved = localStorage.getItem('field-theme');
    if (saved === 'afternoon' || saved === 'night') {
      return saved;
    }
    if (saved === 'night-deep') {
      return 'night';
    }
    return 'morning';
  }

  setFieldTheme(theme: FieldTheme): void {
    localStorage.setItem('field-theme', theme);
  }

  getWeatherMode(): WeatherMode {
    const saved = localStorage.getItem('weather-mode');
    return saved === 'rain' || saved === 'fog' ? saved : 'clear';
  }

  setWeatherMode(weather: WeatherMode): void {
    localStorage.setItem('weather-mode', weather);
  }

  getPositionGridCell(position: CharacterPosition): PositionGridCell {
    const saved = localStorage.getItem('player-position-grid');
    if (saved) {
      try {
        const grid = JSON.parse(saved) as Partial<Record<CharacterPosition, PositionGridCell>>;
        const cell = grid[position];
        if (cell && cell.col >= 1 && cell.col <= 5 && cell.row >= 1 && cell.row <= 5) {
          return cell;
        }
      } catch {
        localStorage.removeItem('player-position-grid');
      }
    }
    return {...DEFAULT_POSITION_GRID[position]};
  }

  setPositionGridCell(position: CharacterPosition, cell: PositionGridCell): void {
    const grid = Object.fromEntries(characterPositions.map(item => [item, this.getPositionGridCell(item)])) as Record<CharacterPosition, PositionGridCell>;
    const previousCell = grid[position];
    const occupiedPosition = characterPositions.find(item =>
      item !== position && grid[item].col === cell.col && grid[item].row === cell.row
    );
    if (occupiedPosition) {
      grid[occupiedPosition] = previousCell;
    }
    grid[position] = cell;
    localStorage.setItem('player-position-grid', JSON.stringify(grid));
  }

  getGameSoundEnabledStatus(): boolean {
    return localStorage.getItem('game-sound-enabled') !== 'false';
  }

  setGameSoundEnabledStatus(enabled: boolean): void {
    localStorage.setItem('game-sound-enabled', String(enabled));
  }

  getSelectedCharacterId(): string {
    return localStorage.getItem('selected-character') ?? DEFAULT_CHARACTER_ID;
  }

  setSelectedCharacterId(characterId: string): void {
    localStorage.setItem('selected-character', characterId);
  }

  getSelectedCharacterPosition(): CharacterPosition {
    return (localStorage.getItem('selected-character-position') as CharacterPosition) ?? DEFAULT_CHARACTER_POSITION;
  }

  setSelectedCharacterPosition(position: CharacterPosition): void {
    localStorage.setItem('selected-character-position', position);
  }

  getCharacterCustomization(characterId: string): CharacterCustomization {
    const saved = localStorage.getItem(`character-customization-v2-${characterId}`);
    if (saved) {
      try {
        return {...DEFAULT_CHARACTER_CUSTOMIZATION, ...JSON.parse(saved) as CharacterCustomization};
      } catch {
        localStorage.removeItem(`character-customization-v2-${characterId}`);
      }
    }
    return {...DEFAULT_CHARACTER_CUSTOMIZATION};
  }

  hasCharacterCustomization(characterId: string): boolean {
    return localStorage.getItem(`character-customization-v2-${characterId}`) !== null;
  }

  setCharacterCustomization(characterId: string, customization: CharacterCustomization): void {
    localStorage.setItem(`character-customization-v2-${characterId}`, JSON.stringify(customization));
  }

  resetCharacterCustomization(characterId: string): void {
    localStorage.removeItem(`character-customization-v2-${characterId}`);
  }

  getCharacterAssignments(): CharacterAssignments {
    const savedAssignments = localStorage.getItem('character-assignments');
    if (savedAssignments) {
      try {
        const assignments = JSON.parse(savedAssignments) as CharacterAssignments;
        const assignedCharacters = new Set<string>();
        let duplicatesRemoved = false;
        for (const position of characterPositions) {
          const characterId = assignments[position];
          if (!characterId) {
            continue;
          }
          if (assignedCharacters.has(characterId)) {
            delete assignments[position];
            duplicatesRemoved = true;
          } else {
            assignedCharacters.add(characterId);
          }
        }
        if (duplicatesRemoved) {
          localStorage.setItem('character-assignments', JSON.stringify(assignments));
        }
        return assignments;
      } catch {
        localStorage.removeItem('character-assignments');
      }
    }

    const legacyCharacter = localStorage.getItem('selected-character');
    if (legacyCharacter && legacyCharacter !== DEFAULT_CHARACTER_ID) {
      return {[this.getSelectedCharacterPosition()]: legacyCharacter};
    }
    return {};
  }

  setCharacterAtPosition(position: CharacterPosition, characterId: string): void {
    const assignments = this.getCharacterAssignments();
    if (characterId === DEFAULT_CHARACTER_ID) {
      delete assignments[position];
    } else {
      for (const assignedPosition of characterPositions) {
        if (assignments[assignedPosition] === characterId) {
          delete assignments[assignedPosition];
        }
      }
      assignments[position] = characterId;
    }
    localStorage.setItem('character-assignments', JSON.stringify(assignments));
  }

  getCharacterAtPosition(position: CharacterPosition): string | undefined {
    return this.getCharacterAssignments()[position];
  }
}
