
// Base class for User Scripts (Unity MonoBehaviour style)
export class MonoBehaviour {
    public entityId: number;
    public game: any;

    constructor(entityId: number, game: any) {
        this.entityId = entityId;
        this.game = game;
    }

    start() {}
    update(dt: number) {}

    // --- API Wrappers ---
    get transform() {
        const pos = this.game.get_entity_position(this.entityId);
        return {
            position: {
                x: pos ? pos[0] : 0,
                y: pos ? pos[1] : 0,
                z: pos ? pos[2] : 0,
                set: (x: number, y: number, z: number) => {
                    this.game.set_entity_position(this.entityId, x, y, z);
                }
            }
        };
    }
}

// --- Script Registry ---
export const ScriptRegistry: Record<string, any> = {};

export function registerScript(name: string, cls: any) {
    ScriptRegistry[name] = cls;
}

// --- System ---
export class ScriptSystem {
    private scripts: Map<number, MonoBehaviour> = new Map();
    private game: any;

    constructor(game: any) {
        this.game = game;
    }

    // Called every frame
    update(dt: number) {
        const activeScripts = this.game.get_active_scripts(); // [{id, script}]
        const currentIds = new Set<number>();

        for (const item of activeScripts) {
            currentIds.add(item.id);
            if (!this.scripts.has(item.id)) {
                const ScriptClass = ScriptRegistry[item.script];
                if (ScriptClass) {
                    const instance = new ScriptClass(item.id, this.game);
                    instance.start();
                    this.scripts.set(item.id, instance);
                } else {
                    console.warn(`Script ${item.script} not found in registry`);
                }
            }
        }

        for (const id of this.scripts.keys()) {
            if (!currentIds.has(id)) {
                this.scripts.delete(id);
            }
        }

        for (const script of this.scripts.values()) {
            script.update(dt);
        }
    }
}
