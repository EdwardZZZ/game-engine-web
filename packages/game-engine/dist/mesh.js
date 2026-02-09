export class Mesh {
    constructor(gl, id, positions, normals, indices, uvs, // UVs (Loc 9)
    joints, // JOINTS_0 (4 bones per vertex)
    weights // WEIGHTS_0 (4 weights per vertex)
    ) {
        Object.defineProperty(this, "vao", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "indexCount", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "id", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.id = id;
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        // Positions (Loc 0)
        const vboPos = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        // Normals (Loc 1)
        const vboNorm = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vboNorm);
        gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
        // UVs (Loc 9) - New!
        if (uvs) {
            const vboUV = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vboUV);
            gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(9);
            gl.vertexAttribPointer(9, 2, gl.FLOAT, false, 0, 0);
        }
        else {
            gl.disableVertexAttribArray(9);
            gl.vertexAttrib2f(9, 0, 0);
        }
        // Joints (Loc 10) - New!
        if (joints) {
            const vboJoints = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vboJoints);
            gl.bufferData(gl.ARRAY_BUFFER, joints, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(10);
            gl.vertexAttribIPointer(10, 4, gl.UNSIGNED_SHORT, 0, 0); // Note: IPointer for integer
        }
        else {
            // Disable attribute if not present? 
            // In WebGL2 with a shared shader, we MUST provide data if the shader reads it.
            // Or use vertexAttribI4ui for constant value.
            // However, to be safe against all drivers, we'll provide a dummy buffer of zeros.
            // But simpler: just disable the array and set a constant default value.
            // gl.disableVertexAttribArray(10);
            // gl.vertexAttribI4ui(10, 0, 0, 0, 0); // Default joints 0
            // Wait, `vertexAttribI4ui` sets a constant value for the attribute.
            // If we don't enable the array, the shader uses this constant.
            // This is the correct way.
            gl.disableVertexAttribArray(10);
            gl.vertexAttribI4ui(10, 0, 0, 0, 0);
        }
        // Weights (Loc 11) - New!
        if (weights) {
            const vboWeights = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vboWeights);
            gl.bufferData(gl.ARRAY_BUFFER, weights, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(11);
            gl.vertexAttribPointer(11, 4, gl.FLOAT, false, 0, 0);
        }
        else {
            gl.disableVertexAttribArray(11);
            gl.vertexAttrib4f(11, 0, 0, 0, 0); // Default weights 0
        }
        // Indices
        if (indices) {
            const ebo = gl.createBuffer();
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
            this.indexCount = indices.length;
        }
        else {
            this.indexCount = positions.length / 3;
        }
        gl.bindVertexArray(null);
    }
}
export class MeshManager {
    constructor(gl) {
        Object.defineProperty(this, "meshes", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: new Map()
        });
        Object.defineProperty(this, "gl", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.gl = gl;
        this.createPrimitives();
    }
    getMesh(id) {
        return this.meshes.get(id);
    }
    addMesh(id, positions, normals, indices, uvs, joints, weights) {
        const mesh = new Mesh(this.gl, id, positions, normals, indices, uvs, joints, weights);
        this.meshes.set(id, mesh);
    }
    createPrimitives() {
        // Mesh 0: Cube
        const cubeData = getCubeData();
        // Explicitly pass undefined for joints/weights to trigger the disableVertexAttribArray logic
        this.addMesh(0, cubeData.positions, cubeData.normals);
        // Mesh 1: Sphere (Procedural)
        const sphereData = getSphereData(0.5, 32, 32);
        this.addMesh(1, sphereData.positions, sphereData.normals, sphereData.indices, sphereData.uvs);
        // Mesh 2: Cylinder (Procedural) - For Cue Stick
        // Radius 0.05, Height 1.0 (Unit height, scale in engine)
        const cylinderData = getCylinderData(0.5, 0.5, 1.0, 16);
        this.addMesh(2, cylinderData.positions, cylinderData.normals, cylinderData.indices);
        // Mesh 3 is reserved for Duck (loaded later)
    }
}
// ... (Primitive Generators remain the same)
function getCylinderData(radiusTop, radiusBottom, height, radialSegments) {
    const positions = [];
    const normals = [];
    const indices = [];
    const halfHeight = height / 2;
    // Generate torso
    for (let y = 0; y <= 1; y++) {
        const v = y;
        const radius = v === 0 ? radiusTop : radiusBottom;
        const py = v === 0 ? halfHeight : -halfHeight;
        for (let x = 0; x <= radialSegments; x++) {
            const u = x / radialSegments;
            const theta = u * Math.PI * 2;
            const px = radius * Math.sin(theta);
            const pz = radius * Math.cos(theta);
            positions.push(px, py, pz);
            normals.push(Math.sin(theta), 0, Math.cos(theta));
        }
    }
    // Indices for torso
    for (let x = 0; x < radialSegments; x++) {
        const p1 = x;
        const p2 = x + 1;
        const p3 = x + radialSegments + 1;
        const p4 = x + radialSegments + 2;
        indices.push(p1, p3, p2);
        indices.push(p2, p3, p4);
    }
    // Caps (simple fan for now, or just leave open? aim stick doesn't need caps strictly)
    // Let's leave caps open for simplicity as it's just a visual stick.
    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        indices: new Uint16Array(indices)
    };
}
function getCubeData() {
    // Non-indexed cube for sharp normals
    const positions = [];
    const normals = [];
    const face = (p1, p2, p3, p4, n) => {
        // Tri 1
        positions.push(...p1, ...p2, ...p3);
        normals.push(...n, ...n, ...n);
        // Tri 2
        positions.push(...p1, ...p3, ...p4);
        normals.push(...n, ...n, ...n);
    };
    const p = [
        [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5], // Front
        [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], // Back
    ];
    // Front, Back, Top, Bottom, Right, Left
    face(p[0], p[1], p[2], p[3], [0, 0, 1]);
    face(p[5], p[4], p[7], p[6], [0, 0, -1]);
    face(p[3], p[2], p[6], p[7], [0, 1, 0]);
    face(p[4], p[5], p[1], p[0], [0, -1, 0]);
    face(p[1], p[5], p[6], p[2], [1, 0, 0]);
    face(p[4], p[0], p[3], p[7], [-1, 0, 0]);
    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals)
    };
}
function getSphereData(radius, widthSegments, heightSegments) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let y = 0; y <= heightSegments; y++) {
        for (let x = 0; x <= widthSegments; x++) {
            const u = x / widthSegments;
            const v = y / heightSegments;
            const theta = u * Math.PI * 2;
            const phi = v * Math.PI;
            const sinPhi = Math.sin(phi);
            const cosPhi = Math.cos(phi);
            const sinTheta = Math.sin(theta);
            const cosTheta = Math.cos(theta);
            const px = -radius * cosTheta * sinPhi;
            const py = radius * cosPhi;
            const pz = radius * sinTheta * sinPhi;
            positions.push(px, py, pz);
            // Normal is normalized position for sphere at origin
            const len = Math.sqrt(px * px + py * py + pz * pz);
            normals.push(px / len, py / len, pz / len);
            // UVs
            uvs.push(u, v);
        }
    }
    for (let y = 0; y < heightSegments; y++) {
        for (let x = 0; x < widthSegments; x++) {
            const p1 = y * (widthSegments + 1) + x;
            const p2 = p1 + 1;
            const p3 = (y + 1) * (widthSegments + 1) + x;
            const p4 = p3 + 1;
            indices.push(p1, p3, p2);
            indices.push(p2, p3, p4);
        }
    }
    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        uvs: new Float32Array(uvs),
        indices: new Uint16Array(indices)
    };
}
