import { mat4, vec3 } from 'gl-matrix';
export declare class Renderer3D {
    private gl;
    private program;
    private shadowProgram;
    private skyboxRenderer;
    private meshManager;
    private instanceBuffer;
    private staticInstanceBuffer;
    private staticCount;
    private labelTextureArray;
    private shadowFBO;
    private shadowMap;
    private shadowMapSize;
    constructor(canvas: HTMLCanvasElement);
    setTextureArray(texture: WebGLTexture): void;
    createTextureArray(layers: (HTMLCanvasElement | HTMLImageElement | null)[]): WebGLTexture;
    private loadModel;
    resize(width: number, height: number): void;
    cameraPos: vec3;
    cameraYaw: number;
    cameraPitch: number;
    updateCamera(dx: number, dy: number): void;
    update(_dt: number): void;
    renderFromBuffers(staticData: Float32Array | null, dynamicData: Float32Array): {
        viewProj: mat4;
        score: number;
        charge: number;
    };
    private bindInstanceAttributes;
    private createProgram;
    private compileShader;
}
