use wasm_bindgen::prelude::*;
use crate::engine::GameEngine;
use crate::components::*;
use hecs::Entity;
use rapier3d::prelude::*;

#[derive(serde::Serialize)]
pub struct EntityData {
    pub id: u32, 
    pub name: String,
}

#[derive(serde::Serialize)]
pub struct InspectorData {
    pub position: [f32; 3],
    pub rotation: [f32; 4],
    pub scale: [f32; 3],
    pub renderable: Option<Renderable>,
    pub material: Option<Material>,
    pub collider: Option<ColliderInfo>,
    pub script: Option<Script>,
}

// Helper struct for Scene Serialization
#[derive(serde::Serialize, serde::Deserialize)]
struct SceneData {
    pub entities: Vec<SceneEntity>,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct SceneEntity {
    pub transform: Option<Transform>,
    pub renderable: Option<Renderable>,
    pub material: Option<Material>,
    pub collider: Option<ColliderInfo>,
    pub script: Option<Script>,
    pub character_controller: Option<CharacterController>,
    // PhysicsBody is runtime-only, we recreate it from ColliderInfo + Transform
}

#[wasm_bindgen]
impl GameEngine {
    pub fn get_hierarchy(&self) -> JsValue {
        let entities: Vec<EntityData> = self.world.iter().map(|entity_ref| {
            let e = entity_ref.entity();
            let name = if self.world.get::<&CharacterController>(e).is_ok() {
                "Player".to_string()
            } else if let Ok(r) = self.world.get::<&Renderable>(e) {
                match r.mesh_id {
                    0 => "Cube".to_string(),
                    1 => "Sphere".to_string(),
                    3 => "Duck".to_string(),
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
                let script = self.world.get::<&Script>(e).ok().as_deref().cloned();

                let data = InspectorData {
                    position: t.position.to_array(),
                    rotation: t.rotation.to_array(),
                    scale: t.scale.to_array(),
                    renderable,
                    material,
                    collider,
                    script,
                };
                return serde_wasm_bindgen::to_value(&data).unwrap();
            }
        }
        JsValue::NULL
    }

    pub fn update_transform(&mut self, x: f32, y: f32, z: f32) {
        if let Some(e) = self.selected_entity {
            if let Ok(mut t) = self.world.get::<&mut Transform>(e) {
                t.position = glam::Vec3::new(x, y, z);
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
                rend.color = glam::Vec3::new(r, g, b);
            }
        }
    }
    
    pub fn add_script(&mut self, script_name: String) {
        if let Some(e) = self.selected_entity {
            let _ = self.world.insert_one(e, Script { name: script_name });
        }
    }

    // --- Script System Interface ---
    pub fn get_active_scripts(&self) -> JsValue {
        #[derive(serde::Serialize)]
        struct ActiveScript {
            id: u32,
            script: String,
        }
        
        let scripts: Vec<ActiveScript> = self.world.query::<&Script>().iter().map(|(e, s)| {
            ActiveScript {
                id: e.to_bits().get() as u32,
                script: s.name.clone(),
            }
        }).collect();
        
        serde_wasm_bindgen::to_value(&scripts).unwrap()
    }

    // --- Script API (Runtime) ---
    pub fn get_entity_position(&self, id: u32) -> Option<Vec<f32>> {
        let e = Entity::from_bits(id as u64)?;
        if let Ok(t) = self.world.get::<&Transform>(e) {
            Some(t.position.to_array().to_vec())
        } else {
            None
        }
    }

    pub fn set_entity_position(&mut self, id: u32, x: f32, y: f32, z: f32) {
        if let Some(e) = Entity::from_bits(id as u64) {
            if let Ok(mut t) = self.world.get::<&mut Transform>(e) {
                t.position = glam::Vec3::new(x, y, z);
                if let Ok(body) = self.world.get::<&PhysicsBody>(e) {
                    if let Some(rb) = self.rigid_body_set.get_mut(body.handle) {
                        rb.set_translation(vector![x, y, z], true);
                    }
                }
            }
        }
    }

    // --- Scene Management ---

    pub fn save_scene(&self) -> String {
        let mut scene_data = SceneData { entities: Vec::new() };

        for (_e, (transform, renderable, material, collider, script, ctrl)) in self.world.query::<(
            Option<&Transform>,
            Option<&Renderable>,
            Option<&Material>,
            Option<&ColliderInfo>,
            Option<&Script>,
            Option<&CharacterController>
        )>().iter() {
            scene_data.entities.push(SceneEntity {
                transform: transform.cloned(),
                renderable: renderable.cloned(),
                material: material.cloned(),
                collider: collider.cloned(),
                script: script.cloned(),
                character_controller: ctrl.cloned(),
            });
        }

        serde_json::to_string(&scene_data).unwrap_or("{}".to_string())
    }

    pub fn load_scene(&mut self, json: String) {
        let scene_data: SceneData = match serde_json::from_str(&json) {
            Ok(data) => data,
            Err(_) => return, // Handle error gracefully
        };

        // Clear existing world
        self.world.clear();
        self.rigid_body_set = RigidBodySet::new();
        self.collider_set = ColliderSet::new();
        self.selected_entity = None;
        self.player_entity = None; // Will re-find player

        // Rebuild world
        for entity_data in scene_data.entities {
            // 1. Create Physics Body if needed
            let mut body_handle = None;
            
            if let (Some(transform), Some(collider_info)) = (entity_data.transform, entity_data.collider) {
                let rb_type = if entity_data.character_controller.is_some() {
                    RigidBodyType::Dynamic
                } else if entity_data.renderable.map(|r| r.mesh_id == 0 && r.color.x < 0.4).unwrap_or(false) {
                    // Hacky check for floor: Grey Cube
                    RigidBodyType::Fixed
                } else {
                    RigidBodyType::Dynamic
                };

                let mut rb_builder = RigidBodyBuilder::new(rb_type)
                    .translation(vector![transform.position.x, transform.position.y, transform.position.z])
                    .rotation(vector![transform.rotation.x, transform.rotation.y, transform.rotation.z]);
                
                if entity_data.character_controller.is_some() {
                    rb_builder = rb_builder.lock_rotations().linear_damping(5.0);
                }

                let rb = rb_builder.build();
                let handle = self.rigid_body_set.insert(rb);
                body_handle = Some(handle);

                // Create Collider
                let collider = match collider_info.typ {
                    EditorColliderType::Cuboid => ColliderBuilder::cuboid(0.5, 0.5, 0.5), // Ideally store size in collider info or transform scale
                    EditorColliderType::Sphere => ColliderBuilder::ball(0.5),
                    EditorColliderType::Capsule => ColliderBuilder::capsule_y(0.5, 0.3),
                };
                
                // Adjust collider size based on transform scale (Basic approximation)
                // Real engine would store collider size separately.
                // For floor (Cube), we hardcoded 20.0 size in new(). Here we lose that info if we don't store it.
                // For MVP: If it's the floor (mesh_id 0, y < -0.4), make it big.
                let mut final_collider = collider.build();
                if let Some(r) = entity_data.renderable {
                    if r.mesh_id == 0 && transform.position.y < -0.1 {
                         final_collider = ColliderBuilder::cuboid(20.0, 0.5, 20.0).build();
                    }
                }

                self.collider_set.insert_with_parent(final_collider, handle, &mut self.rigid_body_set);
            }

            // 2. Spawn Entity
            let mut builder = hecs::EntityBuilder::new();
            if let Some(c) = entity_data.transform { builder.add(c); }
            if let Some(c) = entity_data.renderable { builder.add(c); }
            if let Some(c) = entity_data.material { builder.add(c); }
            if let Some(c) = entity_data.collider { builder.add(c); }
            if let Some(c) = entity_data.script { builder.add(c); }
            if let Some(c) = entity_data.character_controller { builder.add(c); }
            if let Some(handle) = body_handle { builder.add(PhysicsBody { handle }); }
            
            let e = self.world.spawn(builder.build());

            // 3. Restore Special References
            if entity_data.character_controller.is_some() {
                self.player_entity = Some(e);
            }
        }
    }
}
