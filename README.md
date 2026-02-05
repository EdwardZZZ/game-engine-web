# Game Engine Web

[中文文档](#chinese-readme)

A high-performance Web Game Engine built with **Rust**, **WebAssembly**, **WebGL2**, and **React**.
This engine adopts a **Multithreaded Architecture**, running the game logic and physics in a Web Worker while handling rendering on the Main Thread to ensure smooth performance.

## 🚀 Features

- **Rust & WebAssembly**: Core game logic and physics powered by Rust for near-native performance.
- **Multithreaded Architecture**:
  - **Logic Thread (Worker)**: Handles ECS, Physics (Rapier3D), and Scripting.
  - **Main Thread**: Handles WebGL2 Rendering and Input capture.
- **ECS (Entity Component System)**: Built on `hecs` for efficient entity management.
- **TypeScript SDK**: A clean `game-engine-sdk` package for developers to build games easily.
- **Script System**: Unity-like `MonoBehaviour` scripting system for game logic.
- **Physics**: Integrated 3D physics using `rapier3d`.

## 📂 Project Structure

- **`src/`**: Rust Core (Game Engine logic, Physics, Wasm bindings).
- **`packages/game-engine/`**: The **Game Engine SDK**. This is what developers use to build games.
- **`www/`**: A Demo Game Application showcasing how to use the engine.

## 🛠️ Prerequisites

- **Rust**: [Install Rust](https://www.rust-lang.org/tools/install)
- **wasm-pack**: `cargo install wasm-pack`
- **Node.js**: [Install Node.js](https://nodejs.org/) (v16+)

## 📦 Building & Running

1.  **Build the Rust Core (Wasm)**
    ```bash
    wasm-pack build --target web
    ```

2.  **Build the SDK**
    ```bash
    cd packages/game-engine
    npm install
    npm run build
    ```

3.  **Run the Demo (www)**
    ```bash
    cd ../../www
    npm install
    npm run dev
    ```

    Open `http://localhost:5173` to see the game engine in action.

## 🎮 Developing with the SDK

The engine is designed as an SDK. You can create your own game by importing `game-engine-sdk`.

### 1. Define Game Scripts
Create scripts by extending `MonoBehaviour`:

```typescript
import { MonoBehaviour, registerScript } from 'game-engine-sdk';

class Rotator extends MonoBehaviour {
    update(dt: number) {
        const pos = this.transform.position;
        // Update logic...
        this.transform.position.set(pos.x, pos.y, pos.z);
    }
}

registerScript("Rotator", Rotator);
```

### 2. Bootstrap the Worker
In your `game.worker.ts`:

```typescript
import { bootstrapGameWorker } from 'game-engine-sdk';
import { registerAllScripts } from './scripts'; // Your script registry

bootstrapGameWorker(registerAllScripts);
```

### 3. Setup the Renderer
In your main React component:

```typescript
import { Renderer3D } from 'game-engine-sdk';

// ... inside useEffect
const renderer = new Renderer3D(canvasElement);
// The renderer handles the visualization of the state sent from the worker
```

---

<a id="chinese-readme"></a>
# Game Engine Web (Web 游戏引擎)

这是一个基于 **Rust**、**WebAssembly**、**WebGL2** 和 **React** 构建的高性能 Web 游戏引擎。
该引擎采用 **多线程架构**，在 Web Worker 中运行游戏逻辑和物理模拟，而在主线程中处理渲染，以确保流畅的帧率和性能。

## 🚀 特性

- **Rust & WebAssembly**: 核心游戏逻辑和物理引擎由 Rust 驱动，提供接近原生的性能。
- **多线程架构**:
  - **逻辑线程 (Worker)**: 处理 ECS、物理 (Rapier3D) 和 脚本系统。
  - **主线程**: 处理 WebGL2 渲染和用户输入。
- **ECS (实体组件系统)**: 基于 `hecs` 构建，高效管理游戏实体。
- **TypeScript SDK**: 提供了封装良好的 `game-engine-sdk` 包，开发者可以快速构建游戏业务。
- **脚本系统**: 类似 Unity 的 `MonoBehaviour` 脚本系统，方便编写业务逻辑。
- **物理引擎**: 集成 `rapier3d` 进行 3D 物理模拟。

## 📂 项目结构

- **`src/`**: Rust 核心代码 (游戏引擎逻辑, 物理, Wasm 绑定)。
- **`packages/game-engine/`**: **游戏引擎 SDK**。开发者调用此 SDK 来开发游戏。
- **`www/`**: 一个 Demo 游戏应用，展示了如何使用该引擎。

## 🛠️ 前置要求

- **Rust**: [安装 Rust](https://www.rust-lang.org/tools/install)
- **wasm-pack**: `cargo install wasm-pack`
- **Node.js**: [安装 Node.js](https://nodejs.org/) (v16+)

## 📦 构建与运行

1.  **构建 Rust 核心 (Wasm)**
    ```bash
    wasm-pack build --target web
    ```

2.  **构建 SDK**
    ```bash
    cd packages/game-engine
    npm install
    npm run build
    ```

3.  **运行 Demo (www)**
    ```bash
    cd ../../www
    npm install
    npm run dev
    ```

    打开 `http://localhost:5173` 查看运行效果。

## 🎮 使用 SDK 开发

本引擎设计为 SDK 模式。你可以通过导入 `game-engine-sdk` 来创建自己的游戏。

### 1. 定义游戏脚本
继承 `MonoBehaviour` 来创建脚本：

```typescript
import { MonoBehaviour, registerScript } from 'game-engine-sdk';

class Rotator extends MonoBehaviour {
    update(dt: number) {
        const pos = this.transform.position;
        // 更新逻辑...
        this.transform.position.set(pos.x, pos.y, pos.z);
    }
}

registerScript("Rotator", Rotator);
```

### 2. 启动 Worker
在你的 `game.worker.ts` 中：

```typescript
import { bootstrapGameWorker } from 'game-engine-sdk';
import { registerAllScripts } from './scripts'; // 你的脚本注册逻辑

bootstrapGameWorker(registerAllScripts);
```

### 3. 设置渲染器
在你的 React 主组件中：

```typescript
import { Renderer3D } from 'game-engine-sdk';

// ... 在 useEffect 中
const renderer = new Renderer3D(canvasElement);
// 渲染器会自动处理从 Worker 发送过来的状态数据并进行渲染
```
