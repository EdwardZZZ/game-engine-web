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
            </div>

            <Hierarchy />
            {sceneView}
            <Inspector />
        </div>
    );
};

const root = createRoot(document.getElementById('root')!);
root.render(<Editor />);
