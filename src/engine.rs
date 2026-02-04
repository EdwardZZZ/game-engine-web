use wasm_bindgen::prelude::*;
use hecs::{World, Entity};
use glam::{Vec3, Quat, Mat4};
use rapier3d::prelude::*;
use crate::components::*;

#[wasm_bindgen]
pub struct GameEngine {
    pub(crate) world: World,
    dynamic_render_buffer: Vec<f32>,
    static_render_buffer: Vec<f32>,
    static_dirty: bool,
    view_proj: Mat4,
    
    pub(crate) player_entity: Option<Entity>,
    pub(crate) selected_entity: Option<Entity>, // Made public(crate) for editor.rs

    // Input
    input_x: f32,
    input_z: f32,
    camera_yaw: f32,

    // Physics
    accumulator: f32, // Fixed timestep accumulator
    pub(crate) rigid_body_set: RigidBodySet,
    pub(crate) collider_set: ColliderSet,
    pub(crate) integration_parameters: IntegrationParameters,
    pub(crate) physics_pipeline: PhysicsPipeline,
    pub(crate) island_manager: IslandManager,
    pub(crate) broad_phase: BroadPhase,
    pub(crate) narrow_phase: NarrowPhase,
    pub(crate) impulse_joint_set: ImpulseJointSet,
    pub(crate) multibody_joint_set: MultibodyJointSet,
    pub(crate) ccd_solver: CCDSolver,
    pub(crate) gravity: Vector<f32>,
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
            Renderable { mesh_id: 0, color: Vec3::new(0.3, 0.3, 0.3), is_static: true },
            Material { roughness: 0.9, metallic: 0.0, ..Default::default() },
            PhysicsBody { handle: floor_handle },
            ColliderInfo { typ: EditorColliderType::Cuboid, is_trigger: false },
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
            Renderable { mesh_id: 999, color: Vec3::ZERO, is_static: false }, 
            PhysicsBody { handle: player_handle },
            CharacterController { speed: 15.0 },
            ColliderInfo { typ: EditorColliderType::Capsule, is_trigger: false },
        ));

        // 3. Shiny Spheres
        for _ in 0..5 {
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
                Renderable { mesh_id: 1, color: Vec3::new(1.0, 0.2, 0.2), is_static: false },
                Material { roughness: 0.1, metallic: 0.8, ..Default::default() }, 
                PhysicsBody { handle },
                ColliderInfo { typ: EditorColliderType::Sphere, is_trigger: false },
            ));
        }

        GameEngine {
            world,
            dynamic_render_buffer: Vec::with_capacity(4096),
            static_render_buffer: Vec::with_capacity(4096),
            static_dirty: true, // Init dirty to fill once
            view_proj: Mat4::IDENTITY,
            player_entity: Some(player_entity),
            selected_entity: None,
            input_x: 0.0,
            input_z: 0.0,
            camera_yaw: 0.0,
            accumulator: 0.0,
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

    // --- Input & Update ---

    pub fn set_view_proj(&mut self, mat: &[f32]) {
        if mat.len() == 16 {
            self.view_proj = Mat4::from_cols_array(mat.try_into().unwrap());
        }
    }

    pub fn set_camera_yaw(&mut self, yaw: f32) {
        self.camera_yaw = yaw;
    }

    pub fn handle_input(&mut self, key: &str, pressed: bool) {
        let val = if pressed { 1.0 } else { 0.0 };
        match key {
            "ArrowUp" | "w" => self.input_z = -val,
            "ArrowDown" | "s" => self.input_z = val,
            "ArrowLeft" | "a" => self.input_x = val,
            "ArrowRight" | "d" => self.input_x = -val,
            _ => {}
        }
    }

    pub fn update(&mut self, dt: f32) {
        // 1. Logic (Controller)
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

        // 2. Physics Step (Fixed Timestep)
        let fixed_dt = 1.0 / 60.0;
        self.accumulator += dt;

        while self.accumulator >= fixed_dt {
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
            self.accumulator -= fixed_dt;
        }

        // 3. Sync Physics -> ECS
        for (_, (trans, body)) in self.world.query_mut::<(&mut Transform, &PhysicsBody)>() {
            if let Some(rb) = self.rigid_body_set.get(body.handle) {
                let t = rb.translation();
                let r = rb.rotation();
                trans.position = Vec3::new(t.x, t.y, t.z);
                trans.rotation = Quat::from_xyzw(r.i, r.j, r.k, r.w);
            }
        }
        
        // 4. Update ViewProj from Main (handled via set_view_proj)
        // If view_proj is Identity (initial frame), don't cull everything
        if self.view_proj == Mat4::IDENTITY {
             // Maybe set a default valid one or disable culling
        }

        // 5. Serialize Render Data
        self.serialize_render_data();
    }

    fn is_visible(&self, pos: Vec3, radius: f32) -> bool {
        // If ViewProj is not set yet (Identity), assume visible to avoid initial black screen
        if self.view_proj == Mat4::IDENTITY {
            return true;
        }

        let planes = [
            self.view_proj.row(3) + self.view_proj.row(0), // Left
            self.view_proj.row(3) - self.view_proj.row(0), // Right
            self.view_proj.row(3) + self.view_proj.row(1), // Bottom
            self.view_proj.row(3) - self.view_proj.row(1), // Top
            self.view_proj.row(3) + self.view_proj.row(2), // Near
            self.view_proj.row(3) - self.view_proj.row(2), // Far
        ];

        for plane in planes.iter() {
            let p = Vec3::new(plane.x, plane.y, plane.z);
            let len = p.length();
            let normal = p / len;
            let dist = plane.w / len;
            
            if normal.dot(pos) + dist < -radius {
                return false;
            }
        }
        true
    }

    fn serialize_render_data(&mut self) {
        self.dynamic_render_buffer.clear();
        self.dynamic_render_buffer.push(0.0); // Count placeholder
        
        // Player Pos for Camera
        if let Some(e) = self.player_entity {
            if let Ok(t) = self.world.get::<&Transform>(e) {
                self.dynamic_render_buffer.extend_from_slice(&t.position.to_array());
            } else {
                self.dynamic_render_buffer.extend_from_slice(&[0.0, 0.0, 0.0]);
            }
        } else {
            self.dynamic_render_buffer.extend_from_slice(&[0.0, 0.0, 0.0]);
        }

        if self.static_dirty {
            self.static_render_buffer.clear();
            self.static_render_buffer.push(0.0); // Count placeholder
        } else {
            // If not dirty, clear buffer so we don't send anything
            // We rely on the client keeping the previous static buffer
            self.static_render_buffer.clear();
        }

        let mut dynamic_count = 0.0;
        let mut static_count = 0.0;

        for (e, (trans, rend)) in self.world.query::<(&Transform, &Renderable)>().iter() {
            if rend.mesh_id == 999 { continue; } // Invisible

            // Culling for dynamic objects
            if !rend.is_static {
                 // Scale can be non-uniform, take max component as rough radius
                 let radius = trans.scale.max_element();
                 // Note: Ideally we should add mesh bounding sphere radius too.
                 // For now, assume unit sphere mesh scaled by trans.scale.
                 if !self.is_visible(trans.position, radius) {
                     continue;
                 }
            }

            // Culling for static objects (Floor)
            // The floor is huge (40x40), so simple point culling might fail if center is off-screen but edges are visible.
            // For now, let's SKIP culling for static objects or implement AABB culling.
            // Since floor is static, we only check it once when dirty? No, static buffer is built once.
            // If we cull it out, it's gone forever until dirty again.
            // SO: DO NOT CULL STATIC OBJECTS IN THIS SIMPLE IMPLEMENTATION unless we rebuild static buffer on view change.
            // But we only rebuild static buffer when 'static_dirty' is true.
            // If we cull here, and camera moves, we won't see it again because we don't rebuild static buffer!
            // FIX: Remove culling for static objects here, or trigger static rebuild on camera move (expensive).
            // Better: Just don't cull static objects for now.
            
            // Decide which buffer to use
            let (buffer, count_ptr) = if rend.is_static {
                if !self.static_dirty { continue; } 
                (&mut self.static_render_buffer, &mut static_count)
            } else {
                (&mut self.dynamic_render_buffer, &mut dynamic_count)
            };

            // OPTIMIZATION: Send TRS instead of Mat4 (16 floats -> 10 floats)
            // Pos (3)
            buffer.extend_from_slice(&trans.position.to_array());
            // Rot (4)
            buffer.extend_from_slice(&trans.rotation.to_array());
            // Scale (3)
            buffer.extend_from_slice(&trans.scale.to_array());
            
            // Highlight selected
            let mut color = rend.color;
            if Some(e) == self.selected_entity {
                color = Vec3::new(1.0, 1.0, 0.0);
            }
            buffer.extend_from_slice(&color.to_array());
            buffer.push(rend.mesh_id as f32);
            
            let (roughness, metallic) = if let Ok(m) = self.world.get::<&Material>(e) {
                (m.roughness, m.metallic)
            } else {
                (0.5, 0.0)
            };
            buffer.push(roughness);
            buffer.push(metallic);
            
            *count_ptr += 1.0;
        }

        self.dynamic_render_buffer[0] = dynamic_count;
        if self.static_dirty {
            self.static_render_buffer[0] = static_count;
            self.static_dirty = false;
        }
    }

    pub fn get_dynamic_render_buffer_ptr(&self) -> *const f32 {
        self.dynamic_render_buffer.as_ptr()
    }

    pub fn get_dynamic_render_buffer_len(&self) -> usize {
        self.dynamic_render_buffer.len()
    }

    pub fn get_static_render_buffer_ptr(&self) -> *const f32 {
        self.static_render_buffer.as_ptr()
    }

    pub fn get_static_render_buffer_len(&self) -> usize {
        self.static_render_buffer.len()
    }
}
