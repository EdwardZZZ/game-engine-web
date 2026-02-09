import { mat4, vec3 } from 'gl-matrix';
import { GltfLoader } from 'gltf-loader-ts';
import { MeshManager } from './mesh';
import { SkyboxRenderer } from './skybox';
export class Renderer3D {
    constructor(canvas) {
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
        Object.defineProperty(this, "shadowProgram", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "skyboxRenderer", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "meshManager", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "instanceBuffer", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "staticInstanceBuffer", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "staticCount", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: 0
        });
        // Texture Array for Ball Labels
        Object.defineProperty(this, "labelTextureArray", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        // Shadow Map Resources
        Object.defineProperty(this, "shadowFBO", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "shadowMap", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "shadowMapSize", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: 4096
        });
        Object.defineProperty(this, "cameraPos", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: vec3.fromValues(0, 2, 0)
        });
        Object.defineProperty(this, "cameraYaw", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: Math.PI
        });
        Object.defineProperty(this, "cameraPitch", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: -0.5
        });
        const gl = canvas.getContext('webgl2');
        if (!gl)
            throw new Error("WebGL2 not supported");
        this.gl = gl;
        this.program = this.createProgram(VS_SOURCE, FS_SOURCE);
        this.shadowProgram = this.createProgram(VS_SHADOW, FS_SHADOW);
        this.skyboxRenderer = new SkyboxRenderer(gl);
        this.meshManager = new MeshManager(gl);
        this.instanceBuffer = gl.createBuffer();
        this.staticInstanceBuffer = gl.createBuffer();
        // Setup Label Textures - Default placeholder (will be replaced by setTextureArray)
        this.labelTextureArray = gl.createTexture(); // Placeholder
        // Setup Shadow Map
        this.shadowMap = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadowMapSize, this.shadowMapSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        this.shadowFBO = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowMap, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.enable(gl.DEPTH_TEST);
        gl.clearColor(0.1, 0.1, 0.1, 1.0);
        this.loadModel();
    }
    setTextureArray(texture) {
        this.labelTextureArray = texture;
    }
    createTextureArray(layers) {
        const gl = this.gl;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        const width = 256;
        const height = 256;
        const layerCount = layers.length;
        // Allocate storage
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, width, height, layerCount);
        layers.forEach((layer, i) => {
            if (layer) {
                // Upload canvas/image
                gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, layer);
            }
            else {
                // White default
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, width, height);
                gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
            }
        });
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    }
    async loadModel() {
        const loader = new GltfLoader();
        try {
            // Load Duck model
            const asset = await loader.load('https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Duck/glTF-Binary/Duck.glb');
            const gltf = asset.gltf;
            const mesh = gltf.meshes[0];
            const prim = mesh.primitives[0];
            const accessors = gltf.accessors;
            const bufferViews = gltf.bufferViews;
            const buffers = asset.glbData ? [asset.glbData] : [];
            const getAccessorData = (accessorIdx) => {
                const accessor = accessors[accessorIdx];
                const bufferView = bufferViews[accessor.bufferView];
                const buffer = buffers[bufferView.buffer];
                const byteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
                const byteLength = accessor.count * getComponentSize(accessor.componentType) * getNumComponents(accessor.type);
                return new Float32Array(buffer.buffer, buffer.byteOffset + byteOffset, byteLength / 4);
            };
            const getIndexData = (accessorIdx) => {
                const accessor = accessors[accessorIdx];
                const bufferView = bufferViews[accessor.bufferView];
                const buffer = buffers[bufferView.buffer];
                const byteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
                return new Uint16Array(buffer.buffer, buffer.byteOffset + byteOffset, accessor.count);
            };
            if (prim.attributes.POSITION !== undefined && prim.attributes.NORMAL !== undefined) {
                const pos = getAccessorData(prim.attributes.POSITION);
                const norm = getAccessorData(prim.attributes.NORMAL);
                let indices = undefined;
                if (prim.indices !== undefined) {
                    indices = getIndexData(prim.indices);
                }
                // NO JOINTS/WEIGHTS for Duck
                this.meshManager.addMesh(3, pos, norm, indices);
                console.log("GLTF Duck Loaded & Parsed!");
            }
        }
        catch (e) {
            console.error("Failed to load GLTF", e);
        }
    }
    resize(width, height) {
        this.gl.viewport(0, 0, width, height);
    }
    updateCamera(dx, dy) {
        const sensitivity = 0.002;
        this.cameraYaw -= dx * sensitivity;
        this.cameraPitch -= dy * sensitivity;
        this.cameraPitch = Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, this.cameraPitch));
    }
    update(_dt) {
        // No animation update needed for Duck
    }
    renderFromBuffers(staticData, dynamicData) {
        const gl = this.gl;
        // 1. Update Static Buffer if provided
        if (staticData && staticData.length > 0) {
            this.staticCount = staticData[0];
            const rawStatic = staticData.subarray(1); // Skip count
            gl.bindBuffer(gl.ARRAY_BUFFER, this.staticInstanceBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, rawStatic, gl.STATIC_DRAW);
        }
        // 2. Parse Dynamic Data
        const dynamicCount = dynamicData[0];
        // Metadata: Score(1), Charge(2), PlayerPos(3,4,5)
        const score = dynamicData[1];
        const charge = dynamicData[2];
        const playerPos = [dynamicData[3], dynamicData[4], dynamicData[5]];
        const rawDynamic = dynamicData.subarray(6); // Skip metadata
        // --- No more hacks! Texture Index is now passed from Rust engine via "Metallic" slot ---
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, rawDynamic, gl.DYNAMIC_DRAW);
        // 3. Prepare Globals
        const lightDir = vec3.normalize(vec3.create(), [0.5, 1.0, 0.3]);
        const lightPos = vec3.scale(vec3.create(), lightDir, 20.0);
        // Fix shadow center to origin (0,0,0) to cover the whole table consistently
        const shadowCenter = vec3.fromValues(0, 0, 0);
        vec3.add(lightPos, shadowCenter, lightPos);
        const lightView = mat4.lookAt(mat4.create(), lightPos, shadowCenter, [0, 1, 0]);
        // Increase ortho size to cover table (20x10) + cushions fully
        const orthoSize = 25.0;
        const lightProj = mat4.ortho(mat4.create(), -orthoSize, orthoSize, -orthoSize, orthoSize, 1.0, 100.0);
        const lightSpaceMatrix = mat4.multiply(mat4.create(), lightProj, lightView);
        const knownMeshIds = [0, 1, 2, 3];
        // --- Helper to Draw Instances ---
        const drawSceneInstances = (shader) => {
            const locTargetID = gl.getUniformLocation(shader, "uTargetMeshID");
            const drawBatches = [
                { buffer: this.staticInstanceBuffer, count: this.staticCount },
                { buffer: this.instanceBuffer, count: dynamicCount }
            ];
            for (const batch of drawBatches) {
                if (batch.count === 0)
                    continue;
                gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
                for (const meshId of knownMeshIds) {
                    const mesh = this.meshManager.getMesh(meshId);
                    if (!mesh)
                        continue;
                    gl.bindVertexArray(mesh.vao);
                    // Re-bind attributes because buffer binding changed? 
                    // No, VAO remembers attributes but NOT the buffer binding for generic attributes?
                    // Actually, vertexAttribPointer binds the CURRENTLY bound ARRAY_BUFFER to the VAO attribute.
                    // So we MUST call bindInstanceAttributes every time we switch the instance buffer source.
                    // Note: bindInstanceAttributes will use the CURRENTLY BOUND ARRAY_BUFFER.
                    this.bindInstanceAttributes(gl);
                    gl.uniform1f(locTargetID, meshId);
                    if (meshId === 0)
                        gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.indexCount, batch.count);
                    else
                        gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0, batch.count);
                }
            }
        };
        // --- Pass 1: Shadow Map ---
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.viewport(0, 0, this.shadowMapSize, this.shadowMapSize);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.shadowProgram);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.shadowProgram, "uLightSpaceMatrix"), false, lightSpaceMatrix);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK); // Standard shadow mapping (Cull Back, Render Front)
        drawSceneInstances(this.shadowProgram);
        gl.cullFace(gl.BACK);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        // --- Pass 2: Main Render ---
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const aspect = gl.canvas.width / gl.canvas.height;
        const proj = mat4.perspective(mat4.create(), 60 * Math.PI / 180, aspect, 0.1, 100.0);
        const eyeHeight = 0.5;
        vec3.set(this.cameraPos, playerPos[0], playerPos[1] + eyeHeight, playerPos[2]);
        const target = vec3.create();
        target[0] = this.cameraPos[0] + Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch);
        target[1] = this.cameraPos[1] + Math.sin(this.cameraPitch);
        target[2] = this.cameraPos[2] + Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch);
        const view = mat4.lookAt(mat4.create(), this.cameraPos, target, [0, 1, 0]);
        const viewProj = mat4.multiply(mat4.create(), proj, view);
        // Update ViewProj in Rust (Wait, we can't call Rust from here. Worker must do it.)
        // But we have ViewProj here. We should return it or Worker should calculate it?
        // Worker calculates logic. Renderer calculates ViewProj? 
        // Usually Renderer -> Worker: "Here is Camera Input". Worker -> Renderer: "Here is what to draw".
        // But Culling happens in Worker. So Worker needs Camera Matrix.
        // Main Thread (Renderer) has Camera Controller.
        // So Main Thread should calculate ViewProj and send to Worker?
        // Or send Camera Pos/Yaw/Pitch to Worker, and Worker calculates ViewProj?
        // Worker already has `set_camera_yaw`. It needs Pos and Pitch too.
        // Or just send ViewProj matrix from Main to Worker every frame.
        // Let's do that in `main.tsx`.
        this.skyboxRenderer.renderSky(view, proj);
        gl.useProgram(this.program);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.program, "uViewProj"), false, viewProj);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.program, "uLightSpaceMatrix"), false, lightSpaceMatrix);
        gl.uniform3fv(gl.getUniformLocation(this.program, "uLightDir"), lightDir);
        gl.uniform3fv(gl.getUniformLocation(this.program, "uViewPos"), this.cameraPos);
        // Bind Label Texture Array
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.labelTextureArray);
        gl.uniform1i(gl.getUniformLocation(this.program, "uAlbedoMap"), 1);
        const lights = [
            { pos: [2.0, 3.0, 2.0], color: [1.0, 0.0, 0.0], radius: 10.0 },
            { pos: [-2.0, 2.0, -2.0], color: [0.0, 0.0, 1.0], radius: 10.0 }
        ];
        for (let i = 0; i < lights.length; i++) {
            gl.uniform3fv(gl.getUniformLocation(this.program, `uPointLights[${i}].pos`), lights[i].pos);
            gl.uniform3fv(gl.getUniformLocation(this.program, `uPointLights[${i}].color`), lights[i].color);
            gl.uniform1f(gl.getUniformLocation(this.program, `uPointLights[${i}].radius`), lights[i].radius);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
        gl.uniform1i(gl.getUniformLocation(this.program, "uShadowMap"), 0);
        drawSceneInstances(this.program);
        // Return ViewProj so main can send it to worker
        // Also return score/charge to update UI
        return { viewProj, score, charge };
    }
    bindInstanceAttributes(gl) {
        // REMOVED: gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer); 
        // We assume the correct buffer is already bound before calling this function.
        const stride = 64; // 16 floats * 4 bytes
        // Loc 2: Pos (3)
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 0);
        gl.vertexAttribDivisor(2, 1);
        // Loc 3: Rot (4)
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 12);
        gl.vertexAttribDivisor(3, 1);
        // Loc 4: Scale (3)
        gl.enableVertexAttribArray(4);
        gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, 28);
        gl.vertexAttribDivisor(4, 1);
        // Loc 5: Color (3)
        gl.enableVertexAttribArray(5);
        gl.vertexAttribPointer(5, 3, gl.FLOAT, false, stride, 40);
        gl.vertexAttribDivisor(5, 1);
        // Loc 6: MeshID (1)
        gl.enableVertexAttribArray(6);
        gl.vertexAttribPointer(6, 1, gl.FLOAT, false, stride, 52);
        gl.vertexAttribDivisor(6, 1);
        // Loc 7: Roughness (1)
        gl.enableVertexAttribArray(7);
        gl.vertexAttribPointer(7, 1, gl.FLOAT, false, stride, 56);
        gl.vertexAttribDivisor(7, 1);
        // Loc 8: Metallic (1) -> USED AS TEXTURE INDEX
        gl.enableVertexAttribArray(8);
        gl.vertexAttribPointer(8, 1, gl.FLOAT, false, stride, 60);
        gl.vertexAttribDivisor(8, 1);
    }
    createProgram(vs, fs) {
        const gl = this.gl;
        const program = gl.createProgram();
        const v = this.compileShader(gl.VERTEX_SHADER, vs);
        const f = this.compileShader(gl.FRAGMENT_SHADER, fs);
        gl.attachShader(program, v);
        gl.attachShader(program, f);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program));
        }
        return program;
    }
    compileShader(type, src) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            throw new Error(gl.getShaderInfoLog(shader));
        }
        return shader;
    }
}
// Helpers
function getComponentSize(type) {
    switch (type) {
        case 5126: return 4;
        case 5123: return 2;
        case 5121: return 1;
        default: return 0;
    }
}
function getNumComponents(type) {
    switch (type) {
        case 'SCALAR': return 1;
        case 'VEC2': return 2;
        case 'VEC3': return 3;
        case 'VEC4': return 4;
        default: return 0;
    }
}
// --- SHADERS ---
const VS_SHADOW = `#version 300 es
layout(location=0) in vec3 aPos;

layout(location=2) in vec3 aInstancePos;
layout(location=3) in vec4 aInstanceRot;
layout(location=4) in vec3 aInstanceScale;
layout(location=6) in float aMeshID;

uniform mat4 uLightSpaceMatrix;
uniform float uTargetMeshID;

mat4 buildModel(vec3 t, vec4 r, vec3 s) {
    float x = r.x, y = r.y, z = r.z, w = r.w;
    float x2 = x + x, y2 = y + y, z2 = z + z;
    float xx = x * x2, xy = x * y2, xz = x * z2;
    float yy = y * y2, yz = y * z2, zz = z * z2;
    float wx = w * x2, wy = w * y2, wz = w * z2;

    return mat4(
        (1.0 - (yy + zz)) * s.x, (xy + wz) * s.x, (xz - wy) * s.x, 0.0,
        (xy - wz) * s.y, (1.0 - (xx + zz)) * s.y, (yz + wx) * s.y, 0.0,
        (xz + wy) * s.z, (yz - wx) * s.z, (1.0 - (xx + yy)) * s.z, 0.0,
        t.x, t.y, t.z, 1.0
    );
}

void main() {
    if (abs(aMeshID - uTargetMeshID) > 0.1) {
        gl_Position = vec4(0.0);
        return;
    }
    mat4 model = buildModel(aInstancePos, aInstanceRot, aInstanceScale);
    gl_Position = uLightSpaceMatrix * model * vec4(aPos, 1.0);
}
`;
const FS_SHADOW = `#version 300 es
precision mediump float;
void main() {
    // Depth is written automatically
}
`;
const VS_SOURCE = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=9) in vec2 aUV;

layout(location=2) in vec3 aInstancePos;
layout(location=3) in vec4 aInstanceRot;
layout(location=4) in vec3 aInstanceScale;
layout(location=5) in vec3 aColor;
layout(location=6) in float aMeshID;
layout(location=7) in float aRoughness;
layout(location=8) in float aMetallic; // Used as Texture Index

uniform mat4 uViewProj;
uniform mat4 uLightSpaceMatrix;
uniform float uTargetMeshID;

out vec3 vColor;
out vec3 vNormal;
out vec3 vFragPos;
out vec4 vFragPosLightSpace;
out float vRoughness;
out float vTexIndex;
out vec2 vUV;

mat4 buildModel(vec3 t, vec4 r, vec3 s) {
    float x = r.x, y = r.y, z = r.z, w = r.w;
    float x2 = x + x, y2 = y + y, z2 = z + z;
    float xx = x * x2, xy = x * y2, xz = x * z2;
    float yy = y * y2, yz = y * z2, zz = z * z2;
    float wx = w * x2, wy = w * y2, wz = w * z2;

    return mat4(
        (1.0 - (yy + zz)) * s.x, (xy + wz) * s.x, (xz - wy) * s.x, 0.0,
        (xy - wz) * s.y, (1.0 - (xx + zz)) * s.y, (yz + wx) * s.y, 0.0,
        (xz + wy) * s.z, (yz - wx) * s.z, (1.0 - (xx + yy)) * s.z, 0.0,
        t.x, t.y, t.z, 1.0
    );
}

void main() {
    if (abs(aMeshID - uTargetMeshID) > 0.1) {
        gl_Position = vec4(0.0);
        return;
    }

    mat4 model = buildModel(aInstancePos, aInstanceRot, aInstanceScale);
    vec4 worldPos = model * vec4(aPos, 1.0);
    gl_Position = uViewProj * worldPos;
    
    vFragPos = vec3(worldPos);
    vColor = aColor;
    vNormal = mat3(model) * aNormal; 
    vRoughness = aRoughness;
    vTexIndex = aMetallic;
    vUV = aUV;
    vFragPosLightSpace = uLightSpaceMatrix * worldPos;
}
`;
const FS_SOURCE = `#version 300 es
precision mediump float;
precision mediump sampler2DArray;

in vec3 vColor;
in vec3 vNormal;
in vec3 vFragPos;
in vec4 vFragPosLightSpace;
in float vRoughness;
in float vTexIndex;
in vec2 vUV;

uniform vec3 uLightDir;
uniform vec3 uViewPos;
uniform mediump sampler2DShadow uShadowMap;
uniform mediump sampler2DArray uAlbedoMap; // Layer 0: Default, 1: GDP, 2: XLP

struct PointLight {
    vec3 pos;
    vec3 color;
    float radius;
};
uniform PointLight uPointLights[2]; 

out vec4 FragColor;

float ShadowCalculation(vec4 fragPosLightSpace, vec3 normal, vec3 lightDir) {
    vec3 projCoords = fragPosLightSpace.xyz / fragPosLightSpace.w;
    projCoords = projCoords * 0.5 + 0.5;
    if(projCoords.z > 1.0) return 0.0;
    
    // Bias: Increased slightly for standard back-face culling to prevent acne
    // But kept relatively small because resolution is high (4096)
    float bias = max(0.002 * (1.0 - dot(normal, lightDir)), 0.0002); 
    float shadow = 0.0;
    vec2 texelSize = 1.0 / vec2(textureSize(uShadowMap, 0));
    
    // 5x5 PCF Kernel for smoother shadows
    for(int x = -2; x <= 2; ++x) {
        for(int y = -2; y <= 2; ++y) {
            float pcfDepth = texture(uShadowMap, vec3(projCoords.xy + vec2(x, y) * texelSize, projCoords.z - bias));
            shadow += pcfDepth;
        }
    }
    shadow /= 25.0;
    return 1.0 - shadow;
}

void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(uViewPos - vFragPos);
    
    vec3 lightDir = normalize(uLightDir);
    vec3 halfwayDir = normalize(lightDir + viewDir);
    float shadow = ShadowCalculation(vFragPosLightSpace, normal, lightDir);
    
    // Texture Sampling
    vec4 texColor = texture(uAlbedoMap, vec3(vUV, vTexIndex));
    
    // Mix texture with instance color
    // If TexIndex is 0 (Pure White Texture), result is vColor.
    // If TexIndex is 1 or 2 (Label), we want the texture to dominate or multiply?
    // Our labels have colored backgrounds. So we should probably just multiply.
    // Layer 0 is white, so 1.0 * vColor = vColor.
    // Layer 1 is White BG + Text. 1.0 * vColor = vColor (which is white for white ball).
    // Layer 2 is Red BG + Text. Red * Red Ball Color = Red.
    // BUT: If the label texture has black text, multiplying by white color -> black text.
    // If label texture has white text on red bg, multiplying by red color -> red text on red bg? No.
    // Red Ball Color is (1, 0, 0).
    // XLP Texture: Red BG (1, 0, 0), White Text (1, 1, 1).
    // (1, 0, 0) * (1, 0, 0) = (1, 0, 0) -> Red BG.
    // (1, 1, 1) * (1, 0, 0) = (1, 0, 0) -> RED TEXT! Invisible!
    
    // Fix: If TexIndex > 0.5, we should ignore vColor (or use it tint-only if we designed texture to be grayscale).
    // But since we generated colored textures for labels, we should just use texColor directly for those.
    
    vec3 albedo;
    if (vTexIndex > 0.5) {
        albedo = texColor.rgb;
    } else {
        albedo = vColor * texColor.rgb;
    }

    vec3 ambient = 0.1 * albedo;
    float diff = max(dot(normal, lightDir), 0.0);
    // Metallic assumed 0 for balls
    vec3 diffuse = diff * albedo; 
    
    float shininess = (1.0 - vRoughness) * 128.0;
    float spec = pow(max(dot(normal, halfwayDir), 0.0), shininess);
    vec3 specularColor = vec3(0.3); // Fixed specular for plastic balls
    vec3 specular = spec * specularColor;
    
    vec3 result = ambient + (1.0 - shadow) * (diffuse + specular);
    
    for(int i = 0; i < 2; i++) {
        vec3 plDir = uPointLights[i].pos - vFragPos;
        float dist = length(plDir);
        plDir = normalize(plDir);
        float att = 1.0 / (1.0 + 0.1 * dist + 0.01 * dist * dist);
        if (dist < uPointLights[i].radius) {
            vec3 plHalfway = normalize(plDir + viewDir);
            float plDiff = max(dot(normal, plDir), 0.0);
            float plSpec = pow(max(dot(normal, plHalfway), 0.0), shininess);
            vec3 plDiffuse = plDiff * albedo * uPointLights[i].color;
            vec3 plSpecular = plSpec * specularColor * uPointLights[i].color;
            result += (plDiffuse + plSpecular) * att;
        }
    }
    
    result = pow(result, vec3(1.0/2.2));
    FragColor = vec4(result, 1.0);
}
`;
