
import init, { GameEngine } from 'game-engine-web';
import { ScriptSystem } from './script-system';

export function bootstrapGameWorker(registerScripts: () => void) {
    let game: GameEngine | null = null;
    let scriptSystem: ScriptSystem | null = null;
    let lastTime = 0;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ctx: any = self;
    let wasmMemory: WebAssembly.Memory;

    // Handle Messages from Main Thread
    ctx.onmessage = (e: any) => {
        const { type, payload } = e.data;
        if (!game) return;

        switch (type) {
            case 'input':
                game.handle_input(payload.key, payload.pressed);
                break;
            case 'set_camera_yaw':
                game.set_camera_yaw(payload.yaw);
                break;
            case 'set_hit_position':
                game.set_hit_position(payload.x, payload.y);
                break;
            case 'update_view_proj':
                if (payload.mat) {
                     game.set_view_proj(payload.mat);
                }
                break;
        }
    };

    function tick(now: number) {
        if (!game || !scriptSystem || !wasmMemory) return;
        
        const dt = (now - lastTime) / 1000.0;
        lastTime = now;

        game.update(dt);
        scriptSystem.update(dt);

        const wasmFloat32 = new Float32Array(wasmMemory.buffer);

        // 1. Static Buffer
        const staticPtr = game.get_static_render_buffer_ptr();
        const staticLen = game.get_static_render_buffer_len();
        let staticCopy = null;
        
        if (staticLen > 0) {
            staticCopy = wasmFloat32.slice(staticPtr / 4, staticPtr / 4 + staticLen);
        }

        // 2. Dynamic Buffer
        const dynamicPtr = game.get_dynamic_render_buffer_ptr();
        const dynamicLen = game.get_dynamic_render_buffer_len();
        const dynamicCopy = wasmFloat32.slice(dynamicPtr / 4, dynamicPtr / 4 + dynamicLen);
        
        // Send to Main Thread
        const transferList = [dynamicCopy.buffer];
        if (staticCopy) transferList.push(staticCopy.buffer);

        ctx.postMessage({ type: 'render', staticData: staticCopy, dynamicData: dynamicCopy }, transferList);
    }

    async function startWithMemory() {
        const wasm = await init();
        wasmMemory = wasm.memory;
        
        game = new GameEngine();
        scriptSystem = new ScriptSystem(game);
        
        // Register User Scripts
        registerScripts();
        
        console.log("Worker: Game Engine Initialized");

        lastTime = performance.now();
        
        setInterval(() => {
            tick(performance.now());
        }, 16);
    }

    // Start immediately
    startWithMemory();
}
