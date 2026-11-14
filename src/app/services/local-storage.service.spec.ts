import {beforeEach, describe, expect, it} from 'vitest';
import {DEFAULT_CHARACTER_ID, DEFAULT_CHARACTER_POSITION} from '../models/playable-character';
import {LocalStorageService} from './local-storage.service';

describe('LocalStorageService maintenance settings', () => {
  let service: LocalStorageService;

  beforeEach(() => {
    localStorage.clear();
    service = new LocalStorageService();
  });

  it('enables sound by default and persists the mute preference', () => {
    expect(service.getGameSoundEnabledStatus()).toBe(true);
    service.setGameSoundEnabledStatus(false);
    expect(service.getGameSoundEnabledStatus()).toBe(false);
  });

  it('uses the classic character and default position when no selection exists', () => {
    expect(service.getSelectedCharacterId()).toBe(DEFAULT_CHARACTER_ID);
    expect(service.getSelectedCharacterPosition()).toBe(DEFAULT_CHARACTER_POSITION);
  });

  it('persists the selected character and position', () => {
    service.setSelectedCharacterId('nova');
    service.setSelectedCharacterPosition('defender-left');
    expect(service.getSelectedCharacterId()).toBe('nova');
    expect(service.getSelectedCharacterPosition()).toBe('defender-left');
  });

  it('uses morning, clear weather and the legacy speed as defaults', () => {
    localStorage.setItem('accelerated', 'false');
    expect(service.getFieldTheme()).toBe('morning');
    expect(service.getWeatherMode()).toBe('clear');
    expect(service.getGameSpeed()).toBe('normal');
  });

  it('persists the field, weather and speed preferences', () => {
    service.setFieldTheme('night');
    service.setWeatherMode('rain');
    service.setGameSpeed('slow');
    expect(service.getFieldTheme()).toBe('night');
    expect(service.getWeatherMode()).toBe('rain');
    expect(service.getGameSpeed()).toBe('slow');
  });

  it('stores unique grid positions and swaps an occupied cell', () => {
    service.setPositionGridCell('attacker-left', {col: 3, row: 3});
    service.setPositionGridCell('attacker-right', {col: 3, row: 3});
    expect(service.getPositionGridCell('attacker-right')).toEqual({col: 3, row: 3});
    expect(service.getPositionGridCell('attacker-left')).toEqual({col: 4, row: 2});
  });

  it('saves and restores a customized profile for each character', () => {
    const profile = {
      hairStyle: 'mohawk' as const,
      hairColor: '#8b5cf6',
      shirtColor: '#2563eb',
      shortsColor: '#f4f7fb',
      shoesColor: '#ff8a1f'
    };
    expect(service.hasCharacterCustomization('nova')).toBe(false);
    service.setCharacterCustomization('nova', profile);
    expect(service.hasCharacterCustomization('nova')).toBe(true);
    expect(service.getCharacterCustomization('nova')).toEqual(profile);
    expect(service.getCharacterCustomization('leo')).not.toEqual(profile);
  });

  it('restores the original profile', () => {
    const original = service.getCharacterCustomization('leo');
    service.setCharacterCustomization('leo', {...original, shirtColor: '#ef476f'});
    service.resetCharacterCustomization('leo');
    expect(service.hasCharacterCustomization('leo')).toBe(false);
    expect(service.getCharacterCustomization('leo')).toEqual(original);
  });

  it('moves a special character instead of duplicating it', () => {
    service.setCharacterAtPosition('attacker-left', 'nova');
    service.setCharacterAtPosition('defender-right', 'nova');
    expect(service.getCharacterAtPosition('attacker-left')).toBeUndefined();
    expect(service.getCharacterAtPosition('defender-right')).toBe('nova');
  });

  it('removes a custom assignment when the classic character is selected', () => {
    service.setCharacterAtPosition('attacker-right', 'leo');
    service.setCharacterAtPosition('attacker-right', DEFAULT_CHARACTER_ID);
    expect(service.getCharacterAtPosition('attacker-right')).toBeUndefined();
  });

  it('cleans duplicate assignments loaded from previous versions', () => {
    localStorage.setItem('character-assignments', JSON.stringify({
      'attacker-left': 'nova',
      'defender-left': 'nova'
    }));
    expect(service.getCharacterAssignments()).toEqual({'attacker-left': 'nova'});
  });

  it('recovers from invalid assignment data', () => {
    localStorage.setItem('character-assignments', '{invalid');
    expect(service.getCharacterAssignments()).toEqual({});
    expect(localStorage.getItem('character-assignments')).toBeNull();
  });
});
