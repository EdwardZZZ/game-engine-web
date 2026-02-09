use glam::{Vec3, Quat, Mat4};
use serde::{Serialize, Deserialize};
use rapier3d::prelude::RigidBodyHandle;

// --- Basic Components ---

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
    pub is_static: bool,
    pub texture_id: u32, // 0: None/Default, 1+: Texture Layer Index
}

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

// --- Physics Components ---

#[derive(Debug, Clone, Copy)]
pub struct PhysicsBody {
    pub handle: RigidBodyHandle,
}

// Renamed to avoid collision with Rapier's ShapeType and ColliderShape
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum EditorColliderType {
    Cuboid,
    Sphere,
    Capsule,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct ColliderInfo {
    pub typ: EditorColliderType,
    pub is_trigger: bool,
}

// --- Gameplay Components ---

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct CharacterController {
    pub speed: f32,
}

// --- Scripting ---
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Script {
    pub name: String, // e.g. "Rotator", "EnemyAI"
}
