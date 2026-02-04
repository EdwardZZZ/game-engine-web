import { MonoBehaviour, registerScript } from './script-system';

// --- Demo Scripts ---
export class Rotator extends MonoBehaviour {
    private speed: number = 2.0;
    private angle: number = 0.0;
    private radius: number = 3.0;
    private center: {x:number, z:number} = {x:0, z:0};

    start() {
        console.log(`Rotator started on Entity ${this.entityId}`);
        const pos = this.transform.position;
        this.center = { x: pos.x, z: pos.z };
        if (pos.x * pos.x + pos.z * pos.z < 1.0) {
            this.radius = 0;
        } else {
             this.radius = Math.sqrt(pos.x * pos.x + pos.z * pos.z);
             this.angle = Math.atan2(pos.z, pos.x);
        }
    }

    update(dt: number) {
        if (this.radius > 0.1) {
            this.angle += this.speed * dt;
            const x = Math.cos(this.angle) * this.radius;
            const z = Math.sin(this.angle) * this.radius;
            const y = this.transform.position.y;
            this.transform.position.set(x, y, z);
        } else {
            this.angle += this.speed * dt * 5;
            const y = 5.0 + Math.sin(this.angle) * 1.0;
            this.transform.position.set(0, y, 0);
        }
    }
}

export class Printer extends MonoBehaviour {
    private timer = 0;
    update(dt: number) {
        this.timer += dt;
        if (this.timer > 2.0) {
            console.log(`Entity ${this.entityId} says hello!`);
            this.timer = 0;
        }
    }
}

export function registerAllScripts() {
    registerScript("Rotator", Rotator);
    registerScript("Printer", Printer);
}
