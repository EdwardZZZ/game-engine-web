import init, { GameEngine } from 'game-engine-web';
import { ScriptSystem } from './script-system';
import { registerAllScripts } from './scripts';

let game: GameEngine | null = null;
let scriptSystem: ScriptSystem | null = null;
let lastTime = 0;

async function start() {
    // 1. Init WASM
    const wasm = await init();
    
    // 2. Create Engine
    game = new GameEngine();
    scriptSystem = new ScriptSystem(game);
    
    // 3. Register Scripts
    registerAllScripts();

    console.log("Worker: Game Engine Initialized");

    // 4. Start Loop
    lastTime = performance.now();
    setInterval(loop, 16); // ~60 FPS
}

function loop() {
    if (!game || !scriptSystem) return;

    const now = performance.now();
    const dt = (now - lastTime) / 1000.0;
    lastTime = now;

    // Update Logic & Physics
    game.update(dt);
    scriptSystem.update(dt);
}

// Handle Messages from Main Thread
self.onmessage = (e) => {
    const { type, payload } = e.data;
    if (!game) return;

    switch (type) {
        case 'input':
            game.handle_input(payload.key, payload.pressed);
            break;
        case 'set_camera_yaw':
            game.set_camera_yaw(payload.yaw);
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

    self.postMessage({ type: 'render', staticData: staticCopy, dynamicData: dynamicCopy }, transferList);
}

// Override loop to use memory
let wasmMemory: WebAssembly.Memory;

async function startWithMemory() {
    const wasm = await init();
    wasmMemory = wasm.memory;
    
    game = new GameEngine();
    scriptSystem = new ScriptSystem(game);
    registerAllScripts();
    
    console.log("Worker: Game Engine Initialized");

    lastTime = performance.now();
    
    setInterval(() => {
        tick(performance.now());
    }, 16);
}

// Start immediately
startWithMemory();
