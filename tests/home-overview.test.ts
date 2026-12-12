import test from 'node:test';
import assert from 'node:assert/strict';
import {homeOverview} from '../src/home-overview';
import type {HomeProject} from '../src/home-types';

const project:HomeProject={key:'a',name:'小岛',path:'a',modified:4,count:3,cover:'a'};
const level={...project,key:'b',modified:5,singleLevel:true};
const missing={...project,key:'c',modified:9,missing:true};

test('首页从有效记录中选择最近修改的创作，不改变工程目录顺序',()=>{
  const entries=Object.freeze([project,missing,level]);
  assert.deepEqual(homeOverview(entries),{latest:level,projects:1,standalone:1});
  assert.equal(homeOverview([project,{...level,modified:3}]).latest,project);
  assert.equal(homeOverview([project,{...level,modified:4}]).latest,project);
});

test('仅有独立单关时仍可继续创作，丢失的记录不计入工程和单关',()=>{
  assert.deepEqual(homeOverview([level]),{latest:level,projects:0,standalone:1});
  const empty={latest:undefined,projects:0,standalone:0};
  assert.deepEqual(homeOverview([missing,{...level,missing:true}]),empty);
  assert.deepEqual(homeOverview([]),empty);
});
