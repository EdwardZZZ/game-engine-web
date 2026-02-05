// Base class for User Scripts (Unity MonoBehaviour style)
export class MonoBehaviour {
    constructor(entityId, game) {
        Object.defineProperty(this, "entityId", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "game", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.entityId = entityId;
        this.game = game;
    }
    start() { }
    update(_dt) { }
    // --- API Wrappers ---
    get transform() {
        const pos = this.game.get_entity_position(this.entityId);
        return {
            position: {
                x: pos ? pos[0] : 0,
                y: pos ? pos[1] : 0,
                z: pos ? pos[2] : 0,
                set: (x, y, z) => {
                    this.game.set_entity_position(this.entityId, x, y, z);
                }
            }
        };
    }
}
// --- Script Registry ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ScriptRegistry = {};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function registerScript(name, cls) {
    ScriptRegistry[name] = cls;
}
// --- System ---
export class ScriptSystem {
    constructor(game) {
        Object.defineProperty(this, "scripts", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: new Map()
        });
        Object.defineProperty(this, "game", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.game = game;
    }
    // Called every frame
    update(dt) {
        const activeScripts = this.game.get_active_scripts(); // [{id, script}]
        const currentIds = new Set();
        for (const item of activeScripts) {
            currentIds.add(item.id);
            if (!this.scripts.has(item.id)) {
                const ScriptClass = ScriptRegistry[item.script];
                if (ScriptClass) {
                    const instance = new ScriptClass(item.id, this.game);
                    instance.start();
                    this.scripts.set(item.id, instance);
                }
                else {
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
