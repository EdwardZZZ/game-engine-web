import { GameEngine } from 'game-engine-web';
export declare class MonoBehaviour {
    entityId: number;
    game: GameEngine;
    constructor(entityId: number, game: GameEngine);
    start(): void;
    update(_dt: number): void;
    get transform(): {
        position: {
            x: number;
            y: number;
            z: number;
            set: (x: number, y: number, z: number) => void;
        };
    };
}
export declare const ScriptRegistry: Record<string, any>;
export declare function registerScript(name: string, cls: any): void;
export declare class ScriptSystem {
    private scripts;
    private game;
    constructor(game: GameEngine);
    update(dt: number): void;
}
