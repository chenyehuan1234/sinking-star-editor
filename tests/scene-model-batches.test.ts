import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from 'three';
import {SceneModelBatches} from '../src/renderer/scene-model-batches';
import {SelectionOutlines} from '../src/renderer/selection-outlines';

test('repeated meshes batch opaque surfaces and keep each transparent surface on its original mesh',()=>{
  const root=new T.Group();
  const geometry=new T.BoxGeometry(1,1,1);
  const solid=new T.MeshStandardMaterial();
  const glass=new T.MeshStandardMaterial({transparent:true,opacity:.55});
  const models=new SceneModelBatches(root);
  const records=Array.from({length:5},(_,index)=>{
    const group=new T.Group();
    group.position.set(2*index,2,0);
    group.userData.framingVisible=true;
    const materials=[solid,glass,solid,glass,solid,glass];
    const object=new T.Mesh(geometry,materials);
    group.add(object);
    root.add(group);
    return {group,object,materials};
  });
  const matrix=new T.Matrix4();
  try{
    models.render(()=>{
      assert.equal(models.root.children.length,1);
      const batch=models.root.children[0] as T.InstancedMesh<T.BufferGeometry,T.Material[]>;
      assert.equal(batch.count,5);
      assert.equal(batch.material[0],solid);
      assert.equal(batch.material[1].visible,false);
      for(const {object} of records){
        assert.equal(object.material[0].visible,false);
        assert.equal(object.material[1],glass);
      }
      batch.getMatrixAt(4,matrix);
      assert.equal(matrix.elements[12],8);
    });
    for(const {object,materials} of records)assert.equal(object.material,materials);
    records[4].group.position.x=9;
    models.render(()=>{
      const batch=models.root.children[0] as T.InstancedMesh;
      batch.getMatrixAt(4,matrix);
      assert.equal(matrix.elements[12],9);
      assert.ok(batch.boundingSphere!.containsPoint(new T.Vector3(9.5,2,0)));
    });
    records[4].group.scale.x=-1;
    models.render(()=>{
      assert.equal((models.root.children[0] as T.InstancedMesh).count,4);
      assert.equal(records[4].object.material,records[4].materials);
    });
    assert.throws(()=>models.render(()=>{throw Error('renderer error');}),/renderer error/);
    for(const {object,materials} of records)assert.equal(object.material,materials);
  }finally{
    models.dispose();geometry.dispose();solid.dispose();glass.dispose();
  }
});

test('selection outlines follow moving objects and reuse one geometry for the entire selection',()=>{
  const selected=Array.from({length:40},(_,i)=>new T.Object3D().translateX(i*2));
  const bounds=new T.Box3(),half=new T.Vector3(.5,.5,.5);
  const outlines=new SelectionOutlines(object=>bounds.set(object.position.clone().sub(half),object.position.clone().add(half)));
  try{
    outlines.setObjects(selected);
    const attribute=outlines.mesh.geometry.getAttribute('position');
    assert.equal(outlines.mesh.geometry.drawRange.count,40*24);
    assert.equal(attribute.getX(24),1.5);
    selected[1].translateX(8);
    outlines.update();
    assert.equal(outlines.mesh.geometry.getAttribute('position'),attribute);
    assert.equal(attribute.getX(24),9.5);
    outlines.setObjects([]);
    assert.equal(outlines.mesh.visible,false);
    assert.equal(outlines.mesh.geometry.drawRange.count,0);
  }finally{outlines.dispose();}
});
