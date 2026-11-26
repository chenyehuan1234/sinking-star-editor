import * as T from 'three';

type Mesh = T.Mesh<T.BufferGeometry, T.Material | T.Material[]>;
type Materials = Mesh['material'];
type Instance = {
  group: T.Group;
  source: Mesh;
  materials: Materials;
  position: T.Vector3;
  rotation: T.Quaternion;
  scale: T.Vector3;
};
type Batch = {
  mesh: T.InstancedMesh<T.BufferGeometry, Materials>;
  members: Instance[];
  transparentMaterials?: T.Material[];
};

const minimumSize = 4;
const chunkSize = 32;
const positiveScale = (scale: T.Vector3) => scale.x > 0 && scale.y > 0 && scale.z > 0;
const opaque = (material: T.Material) =>
  material.visible && !material.transparent && !(material instanceof T.MeshPhysicalMaterial && material.transmission > 0);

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
    const candidates = new Map<string, {group: T.Group; source: Mesh}[]>();
    for (const object of this.source.children) {
      const group = object as T.Group, mesh = group.children[0] as Mesh | undefined;
      if (!group.userData.framingVisible || !group.visible || !positiveScale(group.scale) ||
          group.children.length !== 1 || !mesh?.isMesh || !mesh.visible || !positiveScale(mesh.scale) ||
          !mesh.matrixAutoUpdate || mesh.children.length || mesh.userData.ownedGeometry) continue;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (!materials.some(opaque)) continue;
      const {x,y,z} = group.position;
      const key = [mesh.geometry.id, mesh.renderOrder, ...materials.map(material => material.uuid),
        '/', Math.floor(x / chunkSize), Math.floor(y / chunkSize), Math.floor(z / chunkSize)].join(':');
      let members = candidates.get(key);
      if (!members) candidates.set(key, members = []);
      members.push({group, source: mesh});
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
      const source = items[0].source, sourceMaterials = source.material;
      if (Array.isArray(sourceMaterials) && !source.geometry.groups.length) continue;
      const paint = Array.isArray(sourceMaterials) ? sourceMaterials.map(material => opaque(material) ? material : this.hidden) : sourceMaterials;
      const transparentMaterials = Array.isArray(sourceMaterials) && sourceMaterials.some(material => material.visible && !opaque(material))
        ? sourceMaterials.map(material => opaque(material) ? this.hidden : material) : undefined;
      const mesh = new T.InstancedMesh(source.geometry, paint, items.length);
      mesh.renderOrder = source.renderOrder;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      const members = items.map(({group, source}, index): Instance => {
        this.writeMatrix(mesh, index, group, source);
        return {group, source, materials:source.material, position: group.position.clone(), rotation: group.quaternion.clone(), scale: group.scale.clone()};
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.root.add(mesh);
      next.set(key, {mesh, members, transparentMaterials});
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
      for (const [index, item] of members.entries()) {
        const {group, source, position, rotation, scale} = item;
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
      for (const {members, transparentMaterials} of this.batches.values()) for (const {source} of members) {
        if (transparentMaterials) source.material = transparentMaterials;
        else source.visible = false;
      }
      draw();
    }
    finally {
      for (const {members, transparentMaterials} of this.batches.values()) for (const {source,materials} of members) {
        if (transparentMaterials) source.material = materials;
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
