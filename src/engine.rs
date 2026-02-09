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
    pub(crate) white_ball_body: Option<RigidBodyHandle>, // Handle to the white ball
    pub(crate) cue_entity: Option<Entity>, // The billiard cue
    pub(crate) selected_entity: Option<Entity>, // Made public(crate) for editor.rs

    // Input
    input_x: f32,
    input_z: f32,
    input_shoot: bool, // Space key currently pressed?
    is_focused: bool,  // Is the game window focused?
    charge_level: f32, // 0.0 to 1.0
    hit_x: f32,        // -1.0 to 1.0 (Left/Right on ball)
    hit_y: f32,        // -1.0 to 1.0 (Down/Up on ball)
    
    // Game State
    score: u32,
    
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

        // --- 1. Billiard Table ---
        
        // Table Bed (Green)
        // Size: 10x20 (approx 1:2). Thickness 0.5.
        // Position: y=-0.25 (top surface at 0.0)
        let bed_size = Vec3::new(10.0, 0.5, 20.0);
        let bed_collider = ColliderBuilder::cuboid(bed_size.x / 2.0, bed_size.y / 2.0, bed_size.z / 2.0)
            .restitution(0.5)
            .friction(0.8)
            .build();
        let bed_body = RigidBodyBuilder::fixed()
            .translation(vector![0.0, -0.25, 0.0])
            .build();
        let bed_handle = rigid_body_set.insert(bed_body);
        collider_set.insert_with_parent(bed_collider, bed_handle, &mut rigid_body_set);
        
        world.spawn((
            Transform {
                position: Vec3::new(0.0, -0.25, 0.0),
                scale: bed_size, 
                ..Default::default()
            },
            Renderable { mesh_id: 0, color: Vec3::new(0.1, 0.6, 0.2), is_static: true, texture_id: 0 }, // Green
            Material { roughness: 0.8, metallic: 0.0, ..Default::default() },
            PhysicsBody { handle: bed_handle },
            ColliderInfo { typ: EditorColliderType::Cuboid, is_trigger: false },
        ));

        // Cushions (Bumpers) - Darker Green
        let cushion_width = 1.0;
        let cushion_height = 0.8;
        let table_w = 10.0;
        let table_l = 20.0;

        // Helper to add cushion
        let mut add_cushion = |pos: Vec3, size: Vec3| {
            let collider = ColliderBuilder::cuboid(size.x / 2.0, size.y / 2.0, size.z / 2.0)
                .restitution(0.8) // Bouncy cushions
                .friction(0.5)
                .build();
            let body = RigidBodyBuilder::fixed()
                .translation(vector![pos.x, pos.y, pos.z])
                .build();
            let handle = rigid_body_set.insert(body);
            collider_set.insert_with_parent(collider, handle, &mut rigid_body_set);
            
            world.spawn((
                Transform { position: pos, scale: size, ..Default::default() },
                Renderable { mesh_id: 0, color: Vec3::new(0.05, 0.4, 0.1), is_static: true, texture_id: 0 },
                Material { roughness: 0.5, metallic: 0.0, ..Default::default() },
                PhysicsBody { handle },
                ColliderInfo { typ: EditorColliderType::Cuboid, is_trigger: false },
            ));
        };

        // Table Dimensions
        // Bed: 10x20. Bounds: x[-5,5], z[-10,10]
        let table_half_w = 5.0;
        let table_half_l = 10.0;
        let cushion_depth = 1.0;
        let cushion_h = 0.8;
        
        // Pockets: Corners (±5, ±10) and Sides (±5, 0).
        // Radius approx 0.8.
        // We need to split cushions to leave gaps for pockets.
        // Gap size ~ 1.0 (diameter)
        let gap = 1.0;
        
        // Top/Bottom Rails (Along X, at ±Z)
        // Split into 2 segments? No, Top/Bottom usually have 2 corner pockets.
        // So 1 segment between corners.
        // Length = 10.0 (Width) - Gap (Corners). 
        // Corner pocket is at corner. Gap is diagonal?
        // Simplified: Shorten rails by gap/2 at each end.
        let rail_x_len = (table_half_w * 2.0) - gap;
        
        // Top Rail (z = -10.5)
        add_cushion(Vec3::new(0.0, 0.0, -table_half_l - cushion_depth/2.0), Vec3::new(rail_x_len, cushion_h, cushion_depth));
        // Bottom Rail (z = 10.5)
        add_cushion(Vec3::new(0.0, 0.0, table_half_l + cushion_depth/2.0), Vec3::new(rail_x_len, cushion_h, cushion_depth));

        // Side Rails (Along Z, at ±X)
        // Split into 2 segments by Side Pocket (at Z=0).
        // Each segment length = (20.0 / 2) - gap/2 - gap/2 = 10.0 - gap.
        let rail_z_len = table_half_l - gap;
        
        // Left Top (x = -5.5, z = -5.0)
        let side_x = -table_half_w - cushion_depth/2.0;
        add_cushion(Vec3::new(side_x, 0.0, -table_half_l/2.0), Vec3::new(cushion_depth, cushion_h, rail_z_len));
        // Left Bottom (x = -5.5, z = 5.0)
        add_cushion(Vec3::new(side_x, 0.0, table_half_l/2.0), Vec3::new(cushion_depth, cushion_h, rail_z_len));
        
        // Right Top (x = 5.5, z = -5.0)
        let side_x_r = table_half_w + cushion_depth/2.0;
        add_cushion(Vec3::new(side_x_r, 0.0, -table_half_l/2.0), Vec3::new(cushion_depth, cushion_h, rail_z_len));
        // Right Bottom (x = 5.5, z = 5.0)
        add_cushion(Vec3::new(side_x_r, 0.0, table_half_l/2.0), Vec3::new(cushion_depth, cushion_h, rail_z_len));

        // Visual Pockets (Black Cylinders/Holes)
        // We use Cylinder mesh (id 2) scaled up and colored black
        // Scale Y is height (unit 1). Scale X/Z is radius (unit 1).
        // Pocket radius 0.6. Scale X/Z = 1.2.
        let pocket_mesh_id = 2; // Cylinder
        let pocket_radius_scale = 1.5;
        let pocket_color = Vec3::new(0.05, 0.05, 0.05); // Black
        
        let mut add_pocket = |x: f32, z: f32| {
             world.spawn((
                Transform { 
                    position: Vec3::new(x, 0.01, z), // Slightly above surface to avoid z-fighting
                    scale: Vec3::new(pocket_radius_scale, 0.05, pocket_radius_scale), // Flat disk
                    ..Default::default() 
                },
                Renderable { mesh_id: pocket_mesh_id, color: pocket_color, is_static: true, texture_id: 0 },
                Material { roughness: 0.9, metallic: 0.0, ..Default::default() },
                // No physics body, just visual. Logic handles falling.
            ));
        };

        // Corners - Centered on the corner gap
        add_pocket(-table_half_w - 0.1, -table_half_l - 0.1); // Top Left
        add_pocket(table_half_w + 0.1, -table_half_l - 0.1);  // Top Right
        add_pocket(-table_half_w - 0.1, table_half_l + 0.1);  // Bottom Left
        add_pocket(table_half_w + 0.1, table_half_l + 0.1);   // Bottom Right
        
        // Sides - Centered on the rail gap
        add_pocket(-table_half_w - 0.2, 0.0); // Middle Left
        add_pocket(table_half_w + 0.2, 0.0);  // Middle Right


        // --- 2. Balls & Cue ---
        
        // Cue Stick Entity (Spawn BEFORE closure to avoid borrow conflict)
        let cue_length = 10.0; // Same as table width
        let cue_entity = world.spawn((
            Transform {
                scale: Vec3::new(0.04, cue_length, 0.04), 
                ..Default::default()
            },
            Renderable { mesh_id: 2, color: Vec3::new(0.6, 0.4, 0.2), is_static: false, texture_id: 0 }, // Brown wood
            Material { roughness: 0.3, metallic: 0.0, ..Default::default() },
            // No PhysicsBody, it's a ghost object controlled by logic
        ));

        let ball_radius = 0.3;
        let ball_mass = 1.0; 
        
        let mut create_ball = |x: f32, z: f32, color: Vec3, texture_id: u32| -> RigidBodyHandle {
            let body = RigidBodyBuilder::dynamic()
                .translation(vector![x, ball_radius + 0.01, z]) 
                .linear_damping(0.5) 
                .angular_damping(0.5)
                .ccd_enabled(true) 
                .build();
            let collider = ColliderBuilder::ball(ball_radius)
                .restitution(0.9) 
                .friction(0.3)
                .density(2.0)
                .build();
            let handle = rigid_body_set.insert(body);
            collider_set.insert_with_parent(collider, handle, &mut rigid_body_set);

            world.spawn((
                Transform { 
                    position: Vec3::new(x, ball_radius, z), 
                    scale: Vec3::splat(ball_radius * 2.0), 
                    ..Default::default() 
                },
                Renderable { mesh_id: 1, color, is_static: false, texture_id },
                Material { roughness: 0.1, metallic: 0.1, ..Default::default() }, 
                PhysicsBody { handle },
                ColliderInfo { typ: EditorColliderType::Sphere, is_trigger: false },
            ));
            handle
        };

        // White Ball (Cue Ball) - Texture ID 0 (Default)
        let white_ball_handle = create_ball(0.0, 5.0, Vec3::new(0.95, 0.95, 0.95), 0);

        // Rack of Balls (Triangle) at z = -5.0
        let start_z = -5.0;
        let spacing = ball_radius * 2.0 + 0.02;
        let row_offset = spacing * 0.866; // sin(60)

        let colors = [
            Vec3::new(1.0, 0.0, 0.0), // Red
            Vec3::new(1.0, 1.0, 0.0), // Yellow
            Vec3::new(0.0, 0.0, 1.0), // Blue
            Vec3::new(0.5, 0.0, 0.5), // Purple
            Vec3::new(1.0, 0.5, 0.0), // Orange
            Vec3::new(0.0, 0.5, 0.0), // Green
            Vec3::new(0.5, 0.0, 0.0), // Maroon
            Vec3::new(0.1, 0.1, 0.1), // Black (8-ball)
        ];

        let mut color_idx = 0;
        for row in 0..5 {
            let balls_in_row = row + 1;
            let row_z = start_z - (row as f32 * row_offset);
            let row_start_x = -((balls_in_row - 1) as f32 * spacing) / 2.0;
            
            for i in 0..balls_in_row {
                let x = row_start_x + (i as f32 * spacing);
                // Simple color cycling
                let color = if row == 2 && i == 1 {
                    colors[7] // Black in middle of 3rd row
                } else {
                    colors[color_idx % 7]
                };

                // Red Ball (First one) - Texture ID 0 (Default)
                // We reverted the label assignment
                let texture_id = 0;

                create_ball(x, row_z, color, texture_id);
                color_idx += 1;
            }
        }

        // --- 3. Camera / Player ---
        // Invisible "Fly Cam"
        let player_body = RigidBodyBuilder::dynamic()
            .translation(vector![0.0, 10.0, 15.0]) // High up, looking down
            .lock_rotations()
            .gravity_scale(0.0) // Flying
            .linear_damping(5.0)
            .build();
        let player_collider = ColliderBuilder::ball(0.5).build(); // Just a small collider
        let player_handle = rigid_body_set.insert(player_body);
        collider_set.insert_with_parent(player_collider, player_handle, &mut rigid_body_set);

        let player_entity = world.spawn((
            Transform::default(),
            Renderable { mesh_id: 999, color: Vec3::ZERO, is_static: false, texture_id: 0 }, // Invisible
            PhysicsBody { handle: player_handle },
            CharacterController { speed: 10.0 },
            ColliderInfo { typ: EditorColliderType::Sphere, is_trigger: false },
        ));

        GameEngine {
            world,
            dynamic_render_buffer: Vec::with_capacity(4096),
            static_render_buffer: Vec::with_capacity(4096),
            static_dirty: true,
            view_proj: Mat4::IDENTITY,
            player_entity: Some(player_entity),
            white_ball_body: Some(white_ball_handle),
            cue_entity: Some(cue_entity),
            selected_entity: None,
            input_shoot: false, 
            is_focused: true, // Default to true, updated by event
            charge_level: 0.0,
            input_x: 0.0,
            input_z: 0.0,
            hit_x: 0.0,
            hit_y: 0.0,
            score: 0,
            camera_yaw: std::f32::consts::PI,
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

    pub fn set_hit_position(&mut self, x: f32, y: f32) {
        self.hit_x = x;
        self.hit_y = y;
    }

    pub fn handle_input(&mut self, key: &str, pressed: bool) {
        let val = if pressed { 1.0 } else { 0.0 };
        match key {
            "ArrowUp" | "w" => self.input_z = -val,
            "ArrowDown" | "s" => self.input_z = val,
            "ArrowLeft" | "a" => self.input_x = val,
            "ArrowRight" | "d" => self.input_x = -val,
            " " => self.input_shoot = pressed,
            "focus" => self.is_focused = pressed,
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
                        // Flying mode: control Y too? Nah, just XZ plane fly for now, gravity is 0.
                        rb.set_linvel(vector![vel.x, current_linvel.y, vel.z], true);
                    } else {
                        // Dampen velocity if no input
                        let current_linvel = rb.linvel();
                        rb.set_linvel(vector![current_linvel.x * 0.9, current_linvel.y * 0.9, current_linvel.z * 0.9], true);
                    }
                }
            }
        }

        // Shooting Logic (Charge & Release)
        if self.input_shoot {
            // Charging
            self.charge_level += dt * 0.5; // 2 seconds to full charge
            if self.charge_level > 1.0 { self.charge_level = 1.0; }
        } else {
            // Not pressing space. If we have charge, shoot!
            if self.charge_level > 0.0 {
                if let Some(white_handle) = self.white_ball_body {
                    if let Some(rb) = self.rigid_body_set.get_mut(white_handle) {
                        // Shoot in camera direction
                        let forward = Vec3::new(self.camera_yaw.sin(), 0.0, self.camera_yaw.cos());
                        let right = Vec3::new(self.camera_yaw.cos(), 0.0, -self.camera_yaw.sin());
                        let up = Vec3::new(0.0, 1.0, 0.0);
                        
                        // Calculate offset from center
                        let ball_radius = 0.3; 
                        
                        // hit_x, hit_y are -1 to 1.
                        let hx = self.hit_x.clamp(-0.9, 0.9);
                        let hy = self.hit_y.clamp(-0.9, 0.9);
                        
                        let offset_right = right * (hx * ball_radius);
                        let offset_up = up * (hy * ball_radius);
                        
                        // The 'depth' part of the hit point on the sphere surface (back of the ball)
                        // We assume we hit the back half.
                        let r2 = ball_radius * ball_radius;
                        let dx2 = (hx * ball_radius).powi(2);
                        let dy2 = (hy * ball_radius).powi(2);
                        let dz = (r2 - dx2 - dy2).max(0.0).sqrt();
                        
                        let offset_back = -forward * dz;
                        
                        let hit_point_rel = offset_right + offset_up + offset_back;
                        
                        // Apply impulse
                        let max_impulse = 40.0;
                        let impulse_mag = max_impulse * self.charge_level;
                        let impulse_vec = forward * impulse_mag;
                        
                        let offset = vector![hit_point_rel.x, hit_point_rel.y, hit_point_rel.z];
                        let p_vec = rb.translation() + offset;
                        let p = Point::new(p_vec.x, p_vec.y, p_vec.z);

                        rb.apply_impulse_at_point(vector![impulse_vec.x, impulse_vec.y, impulse_vec.z], p, true);
                    }
                }
                self.charge_level = 0.0; // Reset
            }
        }

            // Update Cue Stick Position/Rotation
        if let Some(cue_e) = self.cue_entity {
            // Check if balls are moving
            let mut balls_moving = false;
            // Check visibility based on focus and movement
            if !self.is_focused {
                // If not focused, hide cue
                if let Ok(mut cue_trans) = self.world.get::<&mut Transform>(cue_e) {
                     cue_trans.scale = Vec3::ZERO; 
                }
            } else {
                // Iterate all dynamic bodies to check velocity
                // This might be slow if many bodies, but we have ~16 balls.
                // Check if white ball is moving first?
                if let Some(white_handle) = self.white_ball_body {
                     if let Some(rb) = self.rigid_body_set.get(white_handle) {
                         if rb.linvel().norm_squared() > 0.01 {
                             balls_moving = true;
                         }
                     }
                }
                // Check other balls? Ideally yes. But checking white ball is usually enough for "can I shoot?"
                // Actually user asked "only when balls stopped".
                // Let's check white ball for now. If white ball stopped, we can shoot.
                // But if other balls moving, we usually wait in pool.
                // Let's iterate all dynamic bodies.
                for (_, body) in self.rigid_body_set.iter() {
                    if body.is_dynamic() && body.linvel().norm_squared() > 0.01 {
                        balls_moving = true;
                        break;
                    }
                }
    
                if balls_moving {
                    // Hide cue stick
                    if let Ok(mut cue_trans) = self.world.get::<&mut Transform>(cue_e) {
                         cue_trans.scale = Vec3::ZERO; // Hide by scaling to zero
                    }
                } else {
                    if let Some(white_handle) = self.white_ball_body {
                        let mut white_pos = Vec3::ZERO;
                        if let Some(rb) = self.rigid_body_set.get(white_handle) {
                            let t = rb.translation();
                            white_pos = Vec3::new(t.x, t.y, t.z);
                        }
    
                        if let Ok(mut cue_trans) = self.world.get::<&mut Transform>(cue_e) {
                            // Restore scale
                            let cue_length = 10.0;
                            cue_trans.scale = Vec3::new(0.04, cue_length, 0.04); 
    
                            // Direction from camera (yaw)
                            let forward = Vec3::new(self.camera_yaw.sin(), 0.0, self.camera_yaw.cos());
                            
                            // Offset: Behind the ball
                            // Animation: Pull back based on charge_level
                            // Gap: 0.05 (Close to ball)
                            let gap = 0.05;
                            let base_dist = (cue_length / 2.0) + 0.3 + gap; // Half length + ball radius + gap
                            let pull_back = self.charge_level * 0.5; // Pull back
                            
                            // We need to account for the horizontal projection of the stick length because of the pitch
                            let pitch_rad = 10.0f32.to_radians();
                            let horizontal_len_offset = (cue_length / 2.0) * pitch_rad.cos();
                            let vertical_len_offset = (cue_length / 2.0) * pitch_rad.sin();
                            
                            let dist_from_center = 0.3 + gap + horizontal_len_offset + pull_back;
                            
                            let cue_pos = white_pos - (forward * dist_from_center);
                            
                            // Height: Tip should be at white_pos.y (ball center height)
                            // Center Y = Tip Y + vertical_len_offset
                            // Tip Y = white_pos.y
                            let cue_height = white_pos.y + vertical_len_offset; 
                            
                            cue_trans.position = Vec3::new(cue_pos.x, cue_height, cue_pos.z);
                            
                            // Rotation: 
                            // Yaw around Y
                            let yaw_quat = Quat::from_rotation_y(self.camera_yaw);
                            // Pitch down 90 (to horizontal) + 10 degrees
                            let pitch_angle = (90.0 + 10.0) as f32;
                            let pitch_quat = Quat::from_rotation_x(pitch_angle.to_radians());
                            
                            cue_trans.rotation = yaw_quat * pitch_quat;
                        }
                    }
                }
            }
        }

        // Pocket Logic (Distance Check)
        // Pockets: Corners (±5, ±10) and Sides (±5, 0). 
        // Note: Table bed is 10x20. Bounds are x:[-5,5], z:[-10,10].
        // Pocket locations need to be generous.
        let pockets = [
            Vec3::new(-5.0, 0.0, -10.0), // Top-Left
            Vec3::new(5.0, 0.0, -10.0),  // Top-Right
            Vec3::new(-5.0, 0.0, 10.0),  // Bottom-Left
            Vec3::new(5.0, 0.0, 10.0),   // Bottom-Right
            Vec3::new(-5.0, 0.0, 0.0),   // Middle-Left
            Vec3::new(5.0, 0.0, 0.0),    // Middle-Right
        ];
        let pocket_radius = 0.5; // Slightly larger than ball radius (0.3)

        // We need to collect entities to remove to avoid mutable borrow conflict
        let mut to_remove = Vec::new();
        let mut white_ball_foul = false;

        for (e, (trans, _rend)) in self.world.query::<(&Transform, &Renderable)>().iter() {
            // Only check dynamic balls (mesh_id 1 is colored ball, logic check)
            // Actually renderable.mesh_id == 1 is colored ball. 
            // White ball is also a ball but we stored its handle separately.
            
            // Check if it's a ball (y approx ball_radius)
            if trans.position.y < -1.0 {
                 // Fell off world?
                 to_remove.push(e);
                 continue;
            }
            
            for pocket in pockets.iter() {
                let dist = (trans.position.x - pocket.x).powi(2) + (trans.position.z - pocket.z).powi(2);
                if dist < pocket_radius * pocket_radius {
                    // In pocket!
                    if Some(e) == self.player_entity { continue; } // Don't pocket the camera

                    // Check if it's the white ball
                    // We can check if entity matches component query or just ID comparison if we had it.
                    // But we only have white_ball_body handle.
                    // Easier: Check color? White ball color is (0.95, 0.95, 0.95).
                    // Or just check if it is NOT mesh_id 1? White ball uses mesh_id 1 too.
                    // Let's assume white ball is the one created first? No.
                    
                    // Robust way: Store white ball Entity?
                    // We didn't store it in struct.
                    // But we can check if the RigidBodyHandle matches self.white_ball_body.
                    if let Ok(pb) = self.world.get::<&PhysicsBody>(e) {
                         if Some(pb.handle) == self.white_ball_body {
                             white_ball_foul = true;
                         } else {
                             to_remove.push(e);
                             self.score += 1;
                         }
                    }
                }
            }
        }

        // Handle removals
        for e in to_remove {
            if let Ok(pb) = self.world.get::<&PhysicsBody>(e) {
                self.rigid_body_set.remove(pb.handle, &mut self.island_manager, &mut self.collider_set, &mut self.impulse_joint_set, &mut self.multibody_joint_set, true);
            }
            self.world.despawn(e).ok();
        }

        // Handle White Ball Foul
        if white_ball_foul {
             if let Some(handle) = self.white_ball_body {
                 if let Some(rb) = self.rigid_body_set.get_mut(handle) {
                     rb.set_translation(vector![0.0, 5.0, 5.0], true); // Reset to air drop
                     rb.set_linvel(vector![0.0, 0.0, 0.0], true);
                     rb.set_angvel(vector![0.0, 0.0, 0.0], true);
                 }
                 // Reset score or penalty?
                 if self.score > 0 { self.score -= 1; }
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

    fn is_visible(&self, _pos: Vec3, _radius: f32) -> bool {
        // Frustum culling disabled to fix edge flickering completely
        true
    }

    fn serialize_render_data(&mut self) {
        self.dynamic_render_buffer.clear();
        self.dynamic_render_buffer.push(0.0); // Count placeholder
        
        // Metadata: Score, ChargeLevel (inserted after count, before player pos)
        self.dynamic_render_buffer.push(self.score as f32);
        self.dynamic_render_buffer.push(self.charge_level);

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
            
            let roughness = if let Ok(m) = self.world.get::<&Material>(e) {
                m.roughness
            } else {
                0.5
            };
            buffer.push(roughness);
            // Metallic field repurposed as Texture ID
            buffer.push(rend.texture_id as f32);
            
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
