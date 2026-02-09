export declare class Mesh {
    vao: WebGLVertexArrayObject;
    indexCount: number;
    id: number;
    constructor(gl: WebGL2RenderingContext, id: number, positions: Float32Array, normals: Float32Array, indices?: Uint16Array, uvs?: Float32Array, // UVs (Loc 9)
    joints?: Uint16Array, // JOINTS_0 (4 bones per vertex)
    weights?: Float32Array);
}
export declare class MeshManager {
    private meshes;
    private gl;
    constructor(gl: WebGL2RenderingContext);
    getMesh(id: number): Mesh | undefined;
    addMesh(id: number, positions: Float32Array, normals: Float32Array, indices?: Uint16Array, uvs?: Float32Array, joints?: Uint16Array, weights?: Float32Array): void;
    private createPrimitives;
}
