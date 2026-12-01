import assert from 'node:assert/strict';
import {BoxGeometry,BufferAttribute,BufferGeometry,InstancedMesh,Matrix4,MeshBasicMaterial,Vector3} from 'three';

const side=32;
const axes=[[0,1,2],[1,2,0],[2,0,1]] as const;
const clockwiseFromInside=[0,1,2,0,2,3],counterclockwiseFromInside=[0,2,1,0,3,2];
type Cell=[number,number,number];
const key=(x:number,y:number,z:number)=>x+side*(y+side*z);

function terrain(checkerboard:boolean){
  const occupancy=new Uint8Array(side**3);
  const cells:Cell[]=[];
  for(let z=0;z<side;z++)for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    if(checkerboard&&(x+y+z)%2)continue;
    cells.push([x,y,z]);
    occupancy[key(x,y,z)]=1;
  }
  return {occupancy,cells};
}

function buildInstances(cells:Cell[],box:BoxGeometry,material:MeshBasicMaterial){
  const mesh=new InstancedMesh(box,material,cells.length),matrix=new Matrix4();
  for(let i=0;i<cells.length;i++)mesh.setMatrixAt(i,matrix.makeTranslation(...cells[i]));
  return mesh;
}

function buildSurface({occupancy,cells}:ReturnType<typeof terrain>){
  const vertices:number[]=[],faceCounts=[0,0,0,0,0,0];
  const offsets=[1,side,side**2];
  for(const cell of cells){
    const index=key(...cell);
    for(const [axis,u,v] of axes)for(const sign of [-1,1]){
      const coordinate=cell[axis]+sign;
      if(coordinate>=0&&coordinate<side&&occupancy[index+sign*offsets[axis]])continue;
      faceCounts[2*axis+(sign===1?1:0)]++;
      // These triangles wind counterclockwise when seen from above the face.
      const corners=sign===1?clockwiseFromInside:counterclockwiseFromInside;
      for(const corner of corners){
        const position:Cell=[...cell];
        position[axis]+=sign*.5;
        position[u]+=corner===1||corner===2?.5:-.5;
        position[v]+=corner>=2?.5:-.5;
        vertices.push(...position);
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(Float32Array.from(vertices),3));
  return {geometry,faceCounts};
}

function measure<T>(build:()=>T,dispose:(value:T)=>void){
  dispose(build());
  const times=Array.from({length:21},()=>{
    const before=performance.now(),value=build(),elapsed=performance.now()-before;
    dispose(value);
    return elapsed;
  }).sort((a,b)=>a-b);
  return {p50:times[10],p95:times[19]};
}

const box=new BoxGeometry(),material=new MeshBasicMaterial();
for(const checkerboard of [false,true]){
  const model=terrain(checkerboard),surface=buildSurface(model);
  const expected=checkerboard?model.cells.length:side**2;
  assert.deepEqual(surface.faceCounts,Array(6).fill(expected));
  const position=surface.geometry.getAttribute('position');
  const expectedTriangles=expected*6*2;
  assert.equal(position.count/3,expectedTriangles);
  const keys=new Set<string>(),a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3(),center=new Vector3(),normal=new Vector3();
  const contains=(cell:Vector3)=>cell.toArray().every(v=>v>=0&&v<side)&&model.occupancy[key(cell.x,cell.y,cell.z)]===1;
  for(let i=0;i<position.count;i+=6){
    a.fromBufferAttribute(position,i);
    b.fromBufferAttribute(position,i+1);
    c.fromBufferAttribute(position,i+2);
    normal.crossVectors(b.sub(a),c.sub(a));
    assert.equal(normal.lengthSq(),1);
    center.set(0,0,0);
    for(let j=i;j<i+6;j++)center.add(d.fromBufferAttribute(position,j));
    center.divideScalar(6).addScaledVector(normal,-.5);
    assert.ok(contains(center));
    const name=center.toArray().join(',')+':'+normal.toArray().join(',');
    assert.ok(!keys.has(name));
    keys.add(name);
    assert.ok(!contains(center.add(normal)));
  }
  surface.geometry.dispose();
  console.log(JSON.stringify({
    shape:checkerboard?'checkerboard':'solid',cells:model.cells.length,
    instanced:{triangles:(box.index!.count/3)*model.cells.length,
      instanceBytes:64*model.cells.length,...measure(()=>buildInstances(model.cells,box,material),m=>m.dispose())},
    surface:{triangles:expectedTriangles,positionBytes:position.array.byteLength,
      ...measure(()=>buildSurface(model),result=>result.geometry.dispose())},
  }));
}
box.dispose();
material.dispose();
