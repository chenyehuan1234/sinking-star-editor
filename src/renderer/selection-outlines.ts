import * as T from 'three';

const corners = [0,1,1,3,3,2,2,0,4,5,5,7,7,6,6,4,0,4,1,5,2,6,3,7];

export class SelectionOutlines {
  readonly mesh = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({color:0xf0c879,toneMapped:false}));
  private objects: T.Object3D[] = [];
  private positions = new T.Float32BufferAttribute([], 3).setUsage(T.DynamicDrawUsage);
  private bounds: T.Box3[] = [];

  constructor(private readonly boxOf: (object:T.Object3D)=>T.Box3) {
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.geometry.setAttribute('position',this.positions);
    this.mesh.raycast = () => {};
  }

  setObjects(objects: T.Object3D[]) {
    if (objects.length === this.objects.length && objects.every((object,index)=>object === this.objects[index])) return;
    this.objects = objects;
    this.bounds = objects.map(()=>new T.Box3());
    const vertices = objects.length * corners.length;
    if (vertices > this.positions.count) {
      this.mesh.geometry.dispose();
      const capacity = 2 ** Math.ceil(Math.log2(objects.length));
      this.positions = new T.Float32BufferAttribute(new Float32Array(capacity * corners.length * 3),3).setUsage(T.DynamicDrawUsage);
      this.mesh.geometry.setAttribute('position',this.positions);
    }
    this.mesh.geometry.setDrawRange(0,vertices);
    this.mesh.visible = vertices > 0;
    this.update(true);
  }

  update(force = false) {
    let dirty = false;
    for (const [index,object] of this.objects.entries()) {
      const box = this.boxOf(object), previous = this.bounds[index];
      if (!force && previous.equals(box)) continue;
      previous.copy(box);
      const offset = index * corners.length;
      const {min,max} = box,empty=box.isEmpty();
      for (const [vertex,corner] of corners.entries()) {
        if(empty)this.positions.setXYZ(offset+vertex,0,0,0);
        else this.positions.setXYZ(offset+vertex,corner&1?max.x:min.x,corner&2?max.y:min.y,corner&4?max.z:min.z);
      }
      this.positions.addUpdateRange(offset * 3,corners.length * 3);
      dirty = true;
    }
    if(dirty)this.positions.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
