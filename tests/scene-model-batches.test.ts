import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from 'three';
import {SceneModelBatches} from '../src/renderer/scene-model-batches';
import {SelectionOutlines} from '../src/renderer/selection-outlines';
import {nativeMaterialTints} from '../src/renderer/preview-materials';

function populateDenseScene(root:T.Group,geometry:T.BufferGeometry,material:T.Material){
  for(let i=1;i<=48;i++){
    const group=new T.Group();
    group.userData.framingVisible=true;
    group.position.x=-64*i;
    group.add(new T.Mesh(geometry,material));
    root.add(group);
  }
}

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
  models.render(()=>{
    assert.equal(models.root.children.length,0);
    assert.ok(records.every(({object,materials})=>object.visible&&object.material===materials));
  });
  populateDenseScene(root,geometry,solid);
  models.refresh();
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

test('tinted mechanism parts share a batch while ordered transparent parts retain their own material',()=>{
  const root=new T.Group(),models=new SceneModelBatches(root);
  const geometry=new T.BoxGeometry(1,1,1);
  const frame=new T.MeshStandardMaterial({color:0xc8ad86});
  const glow=new T.MeshStandardMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true});
  const glass=new T.MeshStandardMaterial({transparent:true,opacity:.4});
  const originals=Array.from({length:6},(_,i)=>{
    const tint=new T.Color().setRGB((i+1)/6,.4,.7);
    const materials=[frame,glow,glass].map(base=>{
      const copy=base.clone();
      copy.color.multiply(tint);
      nativeMaterialTints.set(copy,{base,color:tint});
      return copy;
    });
    geometry.groups.forEach((group,index)=>group.materialIndex=index%materials.length);
    const mesh=new T.Mesh(geometry,materials),group=new T.Group();
    group.userData.framingVisible=true;group.position.x=i;group.add(mesh);root.add(group);
    return {mesh,tint,materials};
  });
  populateDenseScene(root,geometry,frame);
  try{
    models.render(()=>{
      assert.equal(models.root.children.length,1);
      const batch=models.root.children[0] as T.InstancedMesh<T.BufferGeometry,T.Material[]>;
      assert.equal(batch.count,6);
      assert.equal(batch.material[0],frame);assert.equal(batch.material[1],glow);
      assert.equal(batch.material[2].visible,false);
      originals.forEach(({mesh,tint,materials},i)=>{
        const stored=new T.Color();
        batch.getColorAt(i,stored);
        assert.ok(stored.toArray().every((value,n)=>Math.abs(value-tint.toArray()[n])<1e-6));
        assert.equal(mesh.material[0].visible,false);assert.equal(mesh.material[1].visible,false);
        assert.equal(mesh.material[2],materials[2]);
      });
    });
    for(const {mesh,materials} of originals)assert.equal(mesh.material,materials);
  }finally{
    models.dispose();geometry.dispose();frame.dispose();glow.dispose();glass.dispose();
    originals.forEach(({materials})=>materials.forEach(material=>material.dispose()));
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
