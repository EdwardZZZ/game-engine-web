import { useEffect, useState, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Renderer3D } from 'game-engine-sdk';
import './style.css';

// --- Worker Setup ---
// Vite will compile this into a separate chunk
import GameWorker from './game.worker?worker';

// --- React Components ---

const Hierarchy = () => {
    // Placeholder: Hierarchy needs async data from worker
    // For now, static or disabled
    return (
        <div id="hierarchy">
            <div id="hierarchy-header">Hierarchy (Worker Mode)</div>
            <ul id="entity-list">
                {/* Async hierarchy TODO */}
                <li style={{color: '#888', padding: '10px'}}>Hierarchy unavailable in Multithreaded mode</li>
            </ul>
        </div>
    );
};

const Inspector = () => {
    // Placeholder: Inspector needs async data
    return (
        <div id="inspector">
            <div className="inspector-header">Inspector (Worker Mode)</div>
            <div style={{padding: '10px', color: '#888'}}>
                Inspector unavailable in Multithreaded mode
            </div>
        </div>
    );
};

const Toolbar = ({ onSave, onLoad }: any) => {
    return (
        <div style={{
            position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)',
            background: '#333', padding: '5px 10px', borderRadius: '5px', display: 'flex', gap: '10px'
        }}>
            <button onClick={onSave} disabled>Save (WIP)</button>
            <button onClick={onLoad} disabled>Load (WIP)</button>
        </div>
    );
};

const HitPositionSelector = ({ onUpdate }: { onUpdate: (x: number, y: number) => void }) => {
    const [hitPos, setHitPos] = useState({ x: 0, y: 0 });
    const radius = 40;
    
    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        
        let x = (e.clientX - rect.left - centerX) / (radius);
        let y = (e.clientY - rect.top - centerY) / (radius);
        
        // Clamp to circle
        const dist = Math.sqrt(x*x + y*y);
        if (dist > 1) {
            x /= dist;
            y /= dist;
        }
        
        setHitPos({ x, y });
        // Invert Y for engine (Screen Y is down, Engine Y is up)
        onUpdate(x, -y);
    };

    return (
        <div style={{
            position: 'absolute', bottom: 20, right: 20,
            width: `${radius * 2}px`, height: `${radius * 2}px`,
            background: 'rgba(255, 255, 255, 0.8)',
            borderRadius: '50%',
            border: '2px solid #333',
            pointerEvents: 'auto',
            cursor: 'crosshair',
            boxShadow: '0 0 10px rgba(0,0,0,0.5)'
        }} onClick={handleClick} title="Click to set cue ball hit position (Spin)">
            {/* Crosshair lines */}
            <div style={{
                position: 'absolute', top: '50%', left: 0, width: '100%', height: '1px', background: '#ccc'
            }} />
            <div style={{
                position: 'absolute', left: '50%', top: 0, width: '1px', height: '100%', background: '#ccc'
            }} />
            
            {/* Hit Marker */}
            <div style={{
                position: 'absolute',
                top: '50%', left: '50%',
                width: '8px', height: '8px',
                background: 'red',
                borderRadius: '50%',
                transform: `translate(-50%, -50%) translate(${hitPos.x * radius}px, ${hitPos.y * radius}px)`,
                pointerEvents: 'none'
            }} />
        </div>
    );
};

const Editor = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const workerRef = useRef<Worker | null>(null);
    const rendererRef = useRef<Renderer3D | null>(null);
    
    // UI State
    const [score, setScore] = useState(0);
    const [charge, setCharge] = useState(0);

    // UI State Refs to avoid re-renders if value is same
    const scoreRef = useRef(0);
    const chargeRef = useRef(0);

    // We don't have direct access to GameEngine anymore
    // const [game, setGame] = useState<GameEngine | null>(null);

    useEffect(() => {
        if (!canvasRef.current) return;

        // 1. Setup Renderer (Main Thread)
        const r = new Renderer3D(canvasRef.current);
        rendererRef.current = r;

        // --- Generate and Upload Textures ---
        const createLabelTexture = (text: string | null, bgColor: string, textColor: string) => {
            const width = 256;
            const height = 256;
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d')!;
            
            // Background
            ctx.fillStyle = bgColor;
            ctx.fillRect(0, 0, width, height);
            
            // Text
            if (text) {
                ctx.fillStyle = textColor;
                ctx.font = 'bold 100px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                
                // Flip Y manually for texture upload consistency if needed
                // But since we use texImage2D/texSubImage3D, the orientation depends on UNPACK_FLIP_Y_WEBGL.
                // Renderer3D default doesn't set it, so (0,0) is bottom-left.
                // Canvas (0,0) is top-left. So image is upside down in WebGL.
                // We flip it here.
                ctx.translate(0, height);
                ctx.scale(1, -1);

                // Draw centered
                ctx.translate(width/2, height/2);
                ctx.scale(1, -1); // Flip text back so it reads correctly
                ctx.fillText(text, 0, 0);
            }
            return canvas;
        };

        const tex0 = createLabelTexture(null, '#FFFFFF', '#000000'); // Default White
        // Removed GDP/XLP textures as per request
        // const tex1 = createLabelTexture('GDP', '#FFFFFF', '#000000'); // White Ball
        // const tex2 = createLabelTexture('XLP', '#FF0000', '#FFFFFF'); // Red Ball

        const textureArray = r.createTextureArray([tex0]); // Only one default layer
        r.setTextureArray(textureArray);

        // Track focus state
        const handleFocus = () => {
            workerRef.current?.postMessage({ type: 'input', payload: { key: 'focus', pressed: true } });
        };
        const handleBlur = () => {
            workerRef.current?.postMessage({ type: 'input', payload: { key: 'focus', pressed: false } });
        };
        window.addEventListener('focus', handleFocus);
        window.addEventListener('blur', handleBlur);

        const resize = () => {
            if (canvasRef.current && canvasRef.current.parentElement) {
                const { clientWidth, clientHeight } = canvasRef.current.parentElement;
                // Only resize if dimensions actually changed to avoid flickering
                if (canvasRef.current.width !== clientWidth || canvasRef.current.height !== clientHeight) {
                    canvasRef.current.width = clientWidth;
                    canvasRef.current.height = clientHeight;
                    r.resize(clientWidth, clientHeight);
                }
            }
        };
        window.addEventListener('resize', resize);
        resize();

        // 2. Setup Worker (Game Logic Thread)
        const worker = new GameWorker();
        workerRef.current = worker;

        worker.onmessage = (e) => {
            const { type, staticData, dynamicData } = e.data;
            if (type === 'render') {
                // data is Float32Array transferred from worker
                const result = r.renderFromBuffers(staticData, dynamicData);
                worker.postMessage({ type: 'update_view_proj', payload: { mat: result.viewProj } });
                
                // Update UI - Only if changed!
                if (result.score !== scoreRef.current) {
                    setScore(result.score);
                    scoreRef.current = result.score;
                }
                
                // For charge, it's a float. Check threshold.
                if (Math.abs(result.charge - chargeRef.current) > 0.01) {
                    setCharge(result.charge);
                    chargeRef.current = result.charge;
                }
            }
        };

        // 3. Input Handling
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === " ") e.preventDefault();
            worker.postMessage({ type: 'input', payload: { key: e.key, pressed: true } });
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            worker.postMessage({ type: 'input', payload: { key: e.key, pressed: false } });
        };
        const handleMouseMove = (e: MouseEvent) => {
            if (document.pointerLockElement === canvasRef.current) {
                r.updateCamera(e.movementX, e.movementY);
                // Send new Camera Yaw to Worker for player movement direction
                worker.postMessage({ type: 'set_camera_yaw', payload: { yaw: r.cameraYaw } });
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        document.addEventListener('mousemove', handleMouseMove);
        
        // Initial focus state
        if (document.hasFocus()) {
            handleFocus();
        } else {
            handleBlur();
        }
        
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            document.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('focus', handleFocus);
            window.removeEventListener('blur', handleBlur);
            worker.terminate();
        }
    }, []);

    const handleCanvasClick = () => {
        canvasRef.current?.requestPointerLock();
    };

    const updateHitPos = (x: number, y: number) => {
        workerRef.current?.postMessage({ type: 'set_hit_position', payload: { x, y } });
    };

    // Memoize the scene view to prevent React from re-rendering/touching the canvas DOM
    // during UI updates. This eliminates flickering caused by React reconciliation.
    const sceneView = useMemo(() => (
        <div id="scene-view">
            <Toolbar />
            <canvas ref={canvasRef} id="game-canvas" onClick={handleCanvasClick} />
        </div>
    ), []);

    return (
        <div id="editor-container">
            <div id="ui-layer" style={{
                position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 10
            }}>
                <div style={{
                    position: 'absolute', top: 20, right: 20, 
                    color: 'white', fontSize: '24px', fontWeight: 'bold',
                    textShadow: '2px 2px 2px black'
                }}>
                    Score: {score}
                </div>
                
                <div style={{
                    position: 'absolute', bottom: 50, left: '50%', transform: 'translateX(-50%)',
                    width: '300px', height: '20px', background: '#333',
                    border: '2px solid white', borderRadius: '10px', overflow: 'hidden'
                }}>
                    <div style={{
                        width: `${charge * 100}%`, height: '100%',
                        background: `linear-gradient(90deg, yellow, red)`,
                        transition: 'width 0.1s linear'
                    }} />
                </div>
                {charge > 0 && (
                    <div style={{
                        position: 'absolute', bottom: 75, left: '50%', transform: 'translateX(-50%)',
                        color: 'white', fontWeight: 'bold', textShadow: '1px 1px 1px black'
                    }}>
                        POWER
                    </div>
                )}
                <HitPositionSelector onUpdate={updateHitPos} />
            </div>

            <Hierarchy />
            {sceneView}
            <Inspector />
        </div>
    );
};

const root = createRoot(document.getElementById('root')!);
root.render(<Editor />);
