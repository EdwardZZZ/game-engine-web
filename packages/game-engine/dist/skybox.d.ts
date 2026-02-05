import { mat4 } from 'gl-matrix';
export declare class SkyboxRenderer {
    private gl;
    private program;
    private vao;
    private texture;
    constructor(gl: WebGL2RenderingContext);
    render(_viewProj: mat4): void;
    renderSky(view: mat4, proj: mat4): void;
    private createCubeVAO;
    private createTexture;
    private createProgram;
}
