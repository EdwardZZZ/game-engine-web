import { mat4 } from 'gl-matrix';
export class SkyboxRenderer {
    constructor(gl) {
        Object.defineProperty(this, "gl", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "program", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "vao", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "texture", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.gl = gl;
        this.program = this.createProgram();
        this.vao = this.createCubeVAO();
        this.texture = this.createTexture();
    }
    render(_viewProj) {
        const gl = this.gl;
        gl.useProgram(this.program);
        // Remove translation from ViewMatrix to keep skybox centered
        // We assume viewProj passed here is Proj * View. 
        // We need to reconstruct or pass separate matrices. 
        // For simplicity, we'll extract rotation-only view in the main renderer, 
        // OR we just hack it here by assuming the skybox is infinite.
        // Better: Pass View and Proj separately.
        // Actually, the standard way is:
        // mat4 view = mat4(mat3(camera.viewMatrix)); // Remove translation
        // gl_Position = pos.xyww; // Force z to 1.0
    }
    // New render method accepting separate matrices
    renderSky(view, proj) {
        const gl = this.gl;
        gl.depthFunc(gl.LEQUAL); // Allow skybox to pass at z=1.0
        gl.useProgram(this.program);
        // Remove translation from view
        const viewNoTrans = mat4.clone(view);
        viewNoTrans[12] = 0;
        viewNoTrans[13] = 0;
        viewNoTrans[14] = 0;
        const viewProj = mat4.multiply(mat4.create(), proj, viewNoTrans);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.program, "uViewProj"), false, viewProj);
        gl.bindVertexArray(this.vao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.texture);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
        gl.depthFunc(gl.LESS); // Restore
    }
    createCubeVAO() {
        const gl = this.gl;
        const positions = new Float32Array([
            -1, 1, -1, -1, -1, -1, 1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1,
            -1, -1, 1, -1, -1, -1, -1, 1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1,
            1, -1, -1, 1, -1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, 1, -1, -1,
            -1, -1, 1, -1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, 1, -1, -1, 1,
            -1, 1, -1, 1, 1, -1, 1, 1, 1, 1, 1, 1, -1, 1, 1, -1, 1, -1,
            -1, -1, -1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, -1, 1, 1, -1, 1
        ]);
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        return vao;
    }
    createTexture() {
        const gl = this.gl;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
        // Use a simple procedural placeholder (colored faces) until we have real images
        const faces = [
            [255, 100, 100, 255], // Right (Red-ish)
            [100, 255, 100, 255], // Left (Green-ish)
            [100, 100, 255, 255], // Top (Blue-ish)
            [100, 100, 100, 255], // Bottom (Grey)
            [255, 255, 100, 255], // Back (Yellow-ish)
            [255, 100, 255, 255] // Front (Purple-ish)
        ];
        for (let i = 0; i < 6; i++) {
            gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(faces[i]));
        }
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    }
    createProgram() {
        const gl = this.gl;
        const vs = `#version 300 es
        layout (location = 0) in vec3 aPos;
        out vec3 TexCoords;
        uniform mat4 uViewProj;
        void main() {
            TexCoords = aPos;
            vec4 pos = uViewProj * vec4(aPos, 1.0);
            gl_Position = pos.xyww; // Force z to w (1.0 after divide)
        }`;
        const fs = `#version 300 es
        precision mediump float;
        out vec4 FragColor;
        in vec3 TexCoords;
        uniform samplerCube skybox;
        void main() {
            FragColor = texture(skybox, TexCoords);
        }`;
        const program = gl.createProgram();
        const v = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(v, vs);
        gl.compileShader(v);
        const f = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(f, fs);
        gl.compileShader(f);
        gl.attachShader(program, v);
        gl.attachShader(program, f);
        gl.linkProgram(program);
        return program;
    }
}
