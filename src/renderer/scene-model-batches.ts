import * as T from 'three';
import {nativeMaterialTints} from './preview-materials';

type Mesh = T.Mesh<T.BufferGeometry, T.Material | T.Material[]>;
type Materials = Mesh['material'];
type Instance = {
  group: T.Group;
  source: Mesh;
  materials: Materials;
  remaining?: T.Material[];
  position: T.Vector3;
  rotation: T.Quaternion;
  scale: T.Vector3;
};
type Batch = {
  mesh: T.InstancedMesh<T.BufferGeometry, Materials>;
  members: Instance[];
};
type Candidate={group:T.Group;source:Mesh;paint:Materials;tint?:T.Color;remaining?:T.Material[]};

const minimumSize = 4;
// Sparse scenes can draw their original meshes without compiling an instance shader.
const minimumSceneObjects = 48;
const chunkSize = 32;
const positiveScale = (scale: T.Vector3) => scale.x > 0 && scale.y > 0 && scale.z > 0;
// The gate glow uses additive blending without depth writes, so its instances can share a pass.
const batchable = (material: T.Material) => material.visible && (
  !material.transparent && !(material instanceof T.MeshPhysicalMaterial && material.transmission > 0) ||
  material.transparent && material.blending === T.AdditiveBlending && !material.depthWrite && material.forceSinglePass
);

/** The original objects still handle picking, editing, and copying. Only painting is batched. */
export class SceneModelBatches {
  readonly root = new T.Group();
  private dirty = true;
  private readonly hidden = new T.MeshBasicMaterial({visible: false});
  private readonly matrix = new T.Matrix4();
  private batches = new Map<string, Batch>();

  constructor(private readonly source: T.Group) {}

  refresh() {
    this.dirty = true;
  }

  private rebuild() {
    this.dirty = false;
    const candidates = new Map<string, Candidate[]>();
    const dense = this.source.children.length >= minimumSceneObjects;
    for (const object of dense ? this.source.children : []) {
      const group = object as T.Group, mesh = group.children[0] as Mesh | undefined;
      if (!group.userData.framingVisible || !group.visible || !positiveScale(group.scale) ||
          group.children.length !== 1 || !mesh?.isMesh || !mesh.visible || !positiveScale(mesh.scale) ||
          !mesh.matrixAutoUpdate || mesh.children.length || mesh.userData.ownedGeometry) continue;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const paintable=materials.filter(batchable);
      if (!paintable.length || Array.isArray(mesh.material) && !mesh.geometry.groups.length) continue;
      const color=nativeMaterialTints.get(paintable[0])?.color;
      const tint=color&&paintable.every(material=>nativeMaterialTints.get(material)?.color.equals(color))?color:undefined;
      const paint=materials.map(material=>batchable(material)?tint?nativeMaterialTints.get(material)!.base:material:this.hidden);
      const remaining=materials.some(material=>material.visible&&!batchable(material))
        ? materials.map(material=>batchable(material)?this.hidden:material) : undefined;
      const {x,y,z} = group.position;
      const key = [mesh.geometry.id, mesh.renderOrder, Array.isArray(mesh.material), ...paint.map(material => material.uuid),
        '/', Math.floor(x / chunkSize), Math.floor(y / chunkSize), Math.floor(z / chunkSize)].join(':');
      let members = candidates.get(key);
      if (!members) candidates.set(key, members = []);
      members.push({group,source:mesh,paint:Array.isArray(mesh.material)?paint:paint[0],tint,remaining});
    }

    const next = new Map<string, Batch>();
    for (const [key, items] of candidates) {
      if (items.length < minimumSize) continue;
      const previous = this.batches.get(key);
      if (previous && items.length === previous.members.length &&
          items.every(({source}, index) => source === previous.members[index].source && source.material === previous.members[index].materials)) {
        next.set(key, previous);
        continue;
      }
      const {source,paint}=items[0];
      const mesh = new T.InstancedMesh(source.geometry, paint, items.length);
      mesh.renderOrder = source.renderOrder;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      const white=items.some(item=>item.tint)?new T.Color(0xffffff):undefined;
      const members = items.map(({group,source,tint,remaining}, index): Instance => {
        this.writeMatrix(mesh, index, group, source);
        if(white)mesh.setColorAt(index,tint??white);
        return {group,source,materials:source.material,remaining,position:group.position.clone(),rotation:group.quaternion.clone(),scale:group.scale.clone()};
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.root.add(mesh);
      next.set(key, {mesh, members});
    }
    for (const [key, batch] of this.batches) {
      if (next.get(key) === batch) continue;
      this.root.remove(batch.mesh);
      batch.mesh.dispose();
    }
    this.batches = next;
  }

  private writeMatrix(mesh: Batch['mesh'], index: number, group: T.Group, source: Mesh) {
    group.updateMatrix();
    source.updateMatrix();
    mesh.setMatrixAt(index, this.matrix.multiplyMatrices(group.matrix, source.matrix));
  }

  render(draw: () => void) {
    // Reflections cannot share an InstancedMesh with positive-scale objects.
    if (!this.dirty) for (const {members} of this.batches.values())
      if (members.some(({group}) => !positiveScale(group.scale))) { this.refresh(); break; }
    if (this.dirty) this.rebuild();

    for (const {mesh, members} of this.batches.values()) {
      let changed = false;
      for (let index = 0; index < members.length; index++) {
        const {group, source, position, rotation, scale} = members[index];
        if (!position.equals(group.position) || !rotation.equals(group.quaternion) || !scale.equals(group.scale)) {
          position.copy(group.position);
          rotation.copy(group.quaternion);
          scale.copy(group.scale);
          this.writeMatrix(mesh, index, group, source);
          mesh.instanceMatrix.addUpdateRange(index * 16, 16);
          changed = true;
        }
      }
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
    try {
      for (const {members} of this.batches.values()) for (const {source,remaining} of members) {
        if (remaining) source.material = remaining;
        else source.visible = false;
      }
      draw();
    }
    finally {
      for (const {members} of this.batches.values()) for (const {source,materials,remaining} of members) {
        if (remaining) source.material = materials;
        else source.visible = true;
      }
    }
  }

  dispose() {
    for (const {mesh} of this.batches.values()) mesh.dispose();
    this.batches.clear();
    this.root.clear();
    this.hidden.dispose();
  }
}
