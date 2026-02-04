import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Renderer3D } from './renderer';
import './style.css';

// --- Worker Setup ---
// Vite will compile this into a separate chunk
import GameWorker from './game.worker?worker';

// --- React Components ---

const Hierarchy = ({ gameWorker, onSelect }: any) => {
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

const Inspector = ({ gameWorker, entityId }: any) => {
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
    
    // We don't have direct access to GameEngine anymore
    // const [game, setGame] = useState<GameEngine | null>(null);

    useEffect(() => {
        if (!canvasRef.current) return;

        // 1. Setup Renderer (Main Thread)
        const r = new Renderer3D(canvasRef.current);
        rendererRef.current = r;

        const resize = () => {
            if (canvasRef.current && canvasRef.current.parentElement) {
                const { clientWidth, clientHeight } = canvasRef.current.parentElement;
                canvasRef.current.width = clientWidth;
                canvasRef.current.height = clientHeight;
                r.resize(clientWidth, clientHeight);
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
                const viewProj = r.renderFromBuffers(staticData, dynamicData);
                worker.postMessage({ type: 'update_view_proj', payload: { mat: viewProj } });
            }
        };

        // 3. Input Handling
        const handleKeyDown = (e: KeyboardEvent) => {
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
        
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            document.removeEventListener('mousemove', handleMouseMove);
            worker.terminate();
        }
    }, []);

    const handleCanvasClick = () => {
        canvasRef.current?.requestPointerLock();
    };

    return (
        <div id="editor-container">
            <Hierarchy />
            <div id="scene-view">
                <Toolbar />
                <canvas ref={canvasRef} id="game-canvas" onClick={handleCanvasClick} />
            </div>
            <Inspector />
        </div>
    );
};

const root = createRoot(document.getElementById('root')!);
root.render(<Editor />);
