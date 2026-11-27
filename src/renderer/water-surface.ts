import {DoubleSide,MeshBasicMaterial} from 'three';

export function waterSurfaceMaterial(faded=false){
  return new MeshBasicMaterial({
    color:0x4c8598,side:DoubleSide,transparent:true,opacity:faded?.14:.73,
    depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1,
  });
}
