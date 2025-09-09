export interface Message {
  role: 'user' | 'model';
  text: string;
}

export interface InventoryItem {
  name: string;
  description: string;
  quantity: number;
}

export interface ActiveEffect {
  name: string;
  stat: 'health' | 'strength' | 'dexterity';
  modifier: number;
  turnsRemaining: number;
}

export interface CharacterStats {
  health: number;
  strength: number;
  dexterity: number;
  characterClass: string;
  activeEffects: ActiveEffect[];
}

export type GameState = 'setup' | 'playing' | 'gameover' | 'error';
export type CharacterCondition = 'Healthy' | 'Bloodied' | 'Wounded';

export interface AIConfig {
    temperature: number;
}