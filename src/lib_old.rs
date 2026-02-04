use wasm_bindgen::prelude::*;
use hecs::{World, Entity};
use glam::{Vec3, Quat, Mat4};
use rapier3d::prelude::*;
use serde::{Serialize, Deserialize};

// --- Components (Serializable) ---
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Transform {
    pub position: Vec3,
    pub rotation: Quat,
    pub scale: Vec3,
}

impl Default for Transform {
    fn default() -> Self {
        Self {
            position: Vec3::ZERO,
            rotation: Quat::IDENTITY,
            scale: Vec3::ONE,
        }
    }
}

impl Transform {
    pub fn to_matrix(&self) -> Mat4 {
        Mat4::from_scale_rotation_translation(self.scale, self.rotation, self.position)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Renderable {
    pub mesh_id: u32,
    pub color: Vec3,
}

// New Component: Material
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Material {
    pub roughness: f32,
    pub metallic: f32,
    pub emission: Vec3,
}

impl Default for Material {
    fn default() -> Self {
        Self { roughness: 0.5, metallic: 0.0, emission: Vec3::ZERO }
    }
}

// New Component: Collider Info (for Inspector)
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum ColliderType {
    Cuboid,
    Sphere,
    Capsule,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct ColliderInfo {
    pub typ: ColliderType,
    pub is_trigger: bool,
}

#[derive(Debug, Clone, Copy)]
pub struct PhysicsBody {
    pub handle: RigidBodyHandle,
}

#[derive(Debug, Clone, Copy)]
pub struct CharacterController {
    pub speed: f32,
}

// --- Editor Data Structures ---
#[derive(Serialize)]
pub struct EntityData {
    pub id: u32, 
    pub name: String,
}

#[derive(Serialize)]
pub struct InspectorData {
    pub position: [f32; 3],
    pub rotation: [f32; 4],
    pub scale: [f32; 3],
    pub renderable: Option<Renderable>,
    pub material: Option<Material>,
    pub collider: Option<ColliderInfo>,
}

// --- Engine ---
#[wasm_bindgen]
pub struct GameEngine {
    world: World,
    render_buffer: Vec<f32>,
    player_entity: Option<Entity>,
    selected_entity: Option<Entity>,

    // Input
    input_x: f32,
    input_z: f32,
    camera_yaw: f32,

    // Physics
    rigid_body_set: RigidBodySet,
    collider_set: ColliderSet,
    integration_parameters: IntegrationParameters,
    physics_pipeline: PhysicsPipeline,
    island_manager: IslandManager,
    broad_phase: BroadPhase,
    narrow_phase: NarrowPhase,
    impulse_joint_set: ImpulseJointSet,
    multibody_joint_set: MultibodyJointSet,
    ccd_solver: CCDSolver,
    gravity: Vector<f32>,
}

#[wasm_bindgen]
impl GameEngine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> GameEngine {
        console_error_panic_hook::set_once();
        
        let mut world = World::new();
        let mut rigid_body_set = RigidBodySet::new();
        let mut collider_set = ColliderSet::new();

        // 1. Static Floor
        let floor_collider = ColliderBuilder::cuboid(20.0, 0.5, 20.0).build();
        let floor_body = RigidBodyBuilder::fixed().translation(vector![0.0, -0.5, 0.0]).build();
        let floor_handle = rigid_body_set.insert(floor_body);
        collider_set.insert_with_parent(floor_collider, floor_handle, &mut rigid_body_set);
        
        world.spawn((
            Transform {
                position: Vec3::new(0.0, -0.5, 0.0),
                scale: Vec3::new(40.0, 1.0, 40.0), 
                ..Default::default()
            },
            Renderable { mesh_id: 0, color: Vec3::new(0.3, 0.3, 0.3) },
            Material { roughness: 0.9, metallic: 0.0, ..Default::default() },
            PhysicsBody { handle: floor_handle },
            ColliderInfo { typ: ColliderType::Cuboid, is_trigger: false },
        ));

        // 2. Player
        let player_body = RigidBodyBuilder::dynamic()
            .translation(vector![0.0, 2.0, 0.0])
            .lock_rotations()
            .linear_damping(5.0)
            .build();
        let player_collider = ColliderBuilder::capsule_y(0.5, 0.3).friction(0.0).build();
        let player_handle = rigid_body_set.insert(player_body);
        collider_set.insert_with_parent(player_collider, player_handle, &mut rigid_body_set);

        let player_entity = world.spawn((
            Transform::default(),
            Renderable { mesh_id: 999, color: Vec3::ZERO }, 
            PhysicsBody { handle: player_handle },
            CharacterController { speed: 15.0 },
            ColliderInfo { typ: ColliderType::Capsule, is_trigger: false },
        ));

        // 3. Shiny Spheres
        for i in 0..5 {
            let x = (js_sys::Math::random() * 10.0 - 5.0) as f32;
            let z = (js_sys::Math::random() * 10.0 - 5.0) as f32;
            
            let rigid_body = RigidBodyBuilder::dynamic()
                .translation(vector![x, 5.0, z])
                .build();
            let collider = ColliderBuilder::ball(0.5).restitution(0.8).build();
            let handle = rigid_body_set.insert(rigid_body);
            collider_set.insert_with_parent(collider, handle, &mut rigid_body_set);

            world.spawn((
                Transform::default(),
                Renderable { mesh_id: 1, color: Vec3::new(1.0, 0.2, 0.2) },
                Material { roughness: 0.1, metallic: 0.8, ..Default::default() }, // Shiny Metal
                PhysicsBody { handle },
                ColliderInfo { typ: ColliderType::Sphere, is_trigger: false },
            ));
        }

        GameEngine {
            world,
            render_buffer: Vec::with_capacity(4096),
            player_entity: Some(player_entity),
            selected_entity: None,
            input_x: 0.0,
            input_z: 0.0,
            camera_yaw: 0.0,
            rigid_body_set,
            collider_set,
            integration_parameters: IntegrationParameters::default(),
            physics_pipeline: PhysicsPipeline::new(),
            island_manager: IslandManager::new(),
            broad_phase: BroadPhase::new(),
            narrow_phase: NarrowPhase::new(),
            impulse_joint_set: ImpulseJointSet::new(),
            multibody_joint_set: MultibodyJointSet::new(),
            ccd_solver: CCDSolver::new(),
            gravity: vector![0.0, -9.81, 0.0],
        }
    }

    // --- Editor API ---

    pub fn get_hierarchy(&self) -> JsValue {
        let entities: Vec<EntityData> = self.world.iter().map(|entity_ref| {
            let e = entity_ref.entity();
            // Try to find a meaningful name (e.g. from a Name component if we had one)
            // For now, infer from components
            let name = if self.world.get::<&CharacterController>(e).is_ok() {
                "Player".to_string()
            } else if let Ok(r) = self.world.get::<&Renderable>(e) {
                match r.mesh_id {
                    0 => "Cube".to_string(),
                    1 => "Sphere".to_string(),
                    _ => format!("Entity_{}", e.to_bits().get()),
                }
            } else {
                 format!("Entity_{}", e.to_bits().get())
            };

            EntityData {
                id: e.to_bits().get() as u32,
                name,
            }
        }).collect();
        serde_wasm_bindgen::to_value(&entities).unwrap()
    }

    pub fn select_entity(&mut self, id: u32) {
        self.selected_entity = Entity::from_bits(id as u64);
    }

    pub fn get_inspector_data(&self) -> JsValue {
        if let Some(e) = self.selected_entity {
            if let Ok(t) = self.world.get::<&Transform>(e) {
                let renderable = self.world.get::<&Renderable>(e).ok().map(|x| *x);
                let material = self.world.get::<&Material>(e).ok().map(|x| *x);
                let collider = self.world.get::<&ColliderInfo>(e).ok().map(|x| *x);

                let data = InspectorData {
                    position: t.position.to_array(),
                    rotation: t.rotation.to_array(),
                    scale: t.scale.to_array(),
                    renderable,
                    material,
                    collider,
                };
                return serde_wasm_bindgen::to_value(&data).unwrap();
            }
        }
        JsValue::NULL
    }

    pub fn update_transform(&mut self, x: f32, y: f32, z: f32) {
        if let Some(e) = self.selected_entity {
            if let Ok(mut t) = self.world.get::<&mut Transform>(e) {
                t.position = Vec3::new(x, y, z);
                if let Ok(body) = self.world.get::<&PhysicsBody>(e) {
                    if let Some(rb) = self.rigid_body_set.get_mut(body.handle) {
                        rb.set_translation(vector![x, y, z], true);
                    }
                }
            }
        }
    }

    pub fn update_material(&mut self, roughness: f32, metallic: f32, r: f32, g: f32, b: f32) {
        if let Some(e) = self.selected_entity {
            if let Ok(mut m) = self.world.get::<&mut Material>(e) {
                m.roughness = roughness;
                m.metallic = metallic;
            }
            if let Ok(mut rend) = self.world.get::<&mut Renderable>(e) {
                rend.color = Vec3::new(r, g, b);
            }
        }
    }
    
    // --- Runtime ---

    pub fn set_camera_yaw(&mut self, yaw: f32) {
        self.camera_yaw = yaw;
    }

    pub fn handle_input(&mut self, key: &str, pressed: bool) {
        let val = if pressed { 1.0 } else { 0.0 };
        match key {
            "ArrowUp" | "w" => self.input_z = -val,
            "ArrowDown" | "s" => self.input_z = val,
            "ArrowLeft" | "a" => self.input_x = -val,
            "ArrowRight" | "d" => self.input_x = val,
            _ => {}
        }
    }

    pub fn update(&mut self, _dt: f32) {
        // 1. FPS Move
        if let Some(e) = self.player_entity {
            if let Ok((body, ctrl)) = self.world.query_one_mut::<(&PhysicsBody, &CharacterController)>(e) {
                if let Some(rb) = self.rigid_body_set.get_mut(body.handle) {
                    let forward = Vec3::new(self.camera_yaw.sin(), 0.0, self.camera_yaw.cos());
                    let right = Vec3::new(self.camera_yaw.cos(), 0.0, -self.camera_yaw.sin());
                    let move_dir = (forward * -self.input_z) + (right * self.input_x);
                    
                    if move_dir.length_squared() > 0.01 {
                        let vel = move_dir.normalize() * ctrl.speed;
                        let current_linvel = rb.linvel();
                        rb.set_linvel(vector![vel.x, current_linvel.y, vel.z], true);
                    }
                }
            }
        }

        // 2. Physics
        self.physics_pipeline.step(
            &self.gravity,
            &self.integration_parameters,
            &mut self.island_manager,
            &mut self.broad_phase,
            &mut self.narrow_phase,
            &mut self.rigid_body_set,
            &mut self.collider_set,
            &mut self.impulse_joint_set,
            &mut self.multibody_joint_set,
            &mut self.ccd_solver,
            None,
            &(),
            &(),
        );

        // 3. Sync
        for (_, (trans, body)) in self.world.query_mut::<(&mut Transform, &PhysicsBody)>() {
            if let Some(rb) = self.rigid_body_set.get(body.handle) {
                let t = rb.translation();
                let r = rb.rotation();
                trans.position = Vec3::new(t.x, t.y, t.z);
                trans.rotation = Quat::from_xyzw(r.i, r.j, r.k, r.w);
            }
        }

        // 4. Render Data
        self.render_buffer.clear();
        self.render_buffer.push(0.0); 
        
        if let Some(e) = self.player_entity {
            if let Ok(t) = self.world.get::<&Transform>(e) {
                self.render_buffer.push(t.position.x);
                self.render_buffer.push(t.position.y);
                self.render_buffer.push(t.position.z);
            } else {
                self.render_buffer.extend_from_slice(&[0.0, 0.0, 0.0]);
            }
        } else {
            self.render_buffer.extend_from_slice(&[0.0, 0.0, 0.0]);
        }

        let mut count = 0.0;
        for (e, (trans, rend)) in self.world.query::<(&Transform, &Renderable)>().iter() {
            if rend.mesh_id == 999 { continue; }

            let mat = trans.to_matrix();
            let cols = mat.to_cols_array();
            self.render_buffer.extend_from_slice(&cols);
            
            // Highlight selected
            let mut color = rend.color;
            if Some(e) == self.selected_entity {
                color = Vec3::new(1.0, 1.0, 0.0); // Yellow highlight
            }
            self.render_buffer.push(color.x);
            self.render_buffer.push(color.y);
            self.render_buffer.push(color.z);
            
            self.render_buffer.push(rend.mesh_id as f32);
            
            count += 1.0;
        }
        self.render_buffer[0] = count;
    }

    pub fn get_render_buffer_ptr(&self) -> *const f32 {
        self.render_buffer.as_ptr()
    }

    pub fn get_render_buffer_len(&self) -> usize {
        self.render_buffer.len()
    }
}
