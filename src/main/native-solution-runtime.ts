import {spawn,type ChildProcess} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {sha256} from '../core/package';
import {solutionStepLimit} from '../solution';
import {nativeReplayControls,nativeReplayLabels,type NativeReplayLabels} from './native-solution-controls';

const programHash='69ddb71fb6768a097f9bff204201f3a9ce960f1a325f5ed3a5c9160dc64a6ae8';
const unsupported='此游戏版本暂不支持游戏内解法回放。';
const invalidHistory='这份原版记录的时间线暂不支持游戏内回放。';
const codeRva=0x1140000,loadOffset=0x18b,mailboxRva=0x10e0100;

// Assembled from native-solution-step.s. Loading does not require an assembler
// on the player's machine. This and the appended section are tied to programHash.
const stepCode=Buffer.from([
  '4881ec8800000048894c24704889542478488b8424b00000004889442420e84d5d14ff48898424800000004c8d15ce00',
  'faff488b5424784883ba203f0000080f852e0100004c8b9a283f00004d85db0f841e010000418b4a0485c90f84120100',
  '0049394b180f85080100004c8b826841000049ffc84939c80f87f500000031c041870285c0752a418b420885c00f8493',
  '000000448d48ff4139c9770a4529c174054489c8eb0b4531c9f0450fb14a08eb754531c985c0790549ffc8eb0341ffc1',
  '4939c873614d69c0e00100004d0343200f57c00f114424300f114424400f114424500f11442460488b058ae75dff4889',
  '442448488b0586e75dff4889442450488d4424304889442428c644242001488b4c2470e848ef1cff488b5424784c8d15',
  'dcfff9ffeb0741837a0c00753a488b8a300800004885c97e2e4c8b823808000041bb0000803f4d8b0831c04180b93803',
  '000000410f45c34189816c0300004983c00848ffc975df8b82684100004189420ceb0841c7420c00000000488b842480',
  '0000004881c488000000c348c7826841000001000000c3909090909090909090',
].join(''),'hex');

export function nativePlaybackSupported(source:Buffer){return sha256(source)===programHash;}

/** Only call with locally captured bytes. Community shares use the portable replay schema. */
export function nativePlaybackSteps(history:Buffer){
  if(history.length<70||history.length>8*1024*1024||history.readUInt32LE(0)!==73||history.readBigUInt64LE(8)!==25n)
    throw Error(invalidHistory);
  const types=history.readBigUInt64LE(16);
  if(types<1n||types>256n)throw Error(invalidHistory);
  let p=24;
  for(let i=0;i<Number(types);i++){
    if(p+16>history.length)throw Error(invalidHistory);
    const size=history.readBigUInt64LE(p);
    if(size<1n||size>128n)throw Error(invalidHistory);
    p+=16+Number(size);
  }
  if(p+47>history.length||history[p+24]!==8)throw Error(invalidHistory);
  const cursor=history.readBigUInt64LE(p+4),stored=history.readBigUInt64LE(p+12),count=history.readBigUInt64LE(p+39);
  if(count<1n||count>BigInt(solutionStepLimit)||cursor!==count+1n||stored<cursor||stored>BigInt(solutionStepLimit+1))throw Error(invalidHistory);
  return Number(count);
}

export function patchNativePlayback(source:Buffer,runtime:Buffer){
  if(!nativePlaybackSupported(source))throw Error(unsupported);
  const peek=(offset:number,hex:string)=>runtime.subarray(offset,offset+hex.length/2).toString('hex')===hex;
  const pe=runtime.readUInt32LE(0x3c),opt=pe+24,table=opt+runtime.readUInt16LE(pe+20);
  const sections=runtime.readUInt16LE(pe+6),newSection=table+sections*40;
  const sectionAlignment=runtime.readUInt32LE(opt+32),fileAlignment=runtime.readUInt32LE(opt+36);
  const codeSize=Math.ceil(stepCode.length/fileAlignment)*fileAlignment;
  const data=table+2*40;
  if(runtime.length!==source.length||runtime.length%fileAlignment!==0||
    sectionAlignment!==0x1000||fileAlignment!==0x200||runtime.readUInt32LE(opt+56)!==codeRva||
    newSection+40>runtime.readUInt32LE(opt+60)||!runtime.subarray(newSection,newSection+40).every(byte=>byte===0)||
    runtime.toString('ascii',data,data+5)!=='.data'||runtime.readUInt32LE(data+8)+runtime.readUInt32LE(data+12)!==mailboxRva||
    mailboxRva+32>runtime.readUInt32LE(data+40+12)||
    !peek(0x408d2d,'e83ec4e7ff')||!peek(0x289182,'e86905fcff')||!peek(0x3744f0,'4157415641554154'))throw Error(unsupported);
  const playable=Buffer.alloc(runtime.length+codeSize);
  runtime.copy(playable);
  stepCode.copy(playable,runtime.length);
  playable.write('.sstar',newSection,'ascii');
  playable.writeUInt32LE(stepCode.length,newSection+8);
  playable.writeUInt32LE(codeRva,newSection+12);
  playable.writeUInt32LE(codeSize,newSection+16);
  playable.writeUInt32LE(runtime.length,newSection+20);
  playable.writeUInt32LE(0x60000020,newSection+36); // executable, readable, code
  playable.writeUInt16LE(sections+1,pe+6);
  playable.writeUInt32LE(playable.readUInt32LE(opt+4)+codeSize,opt+4);
  playable.writeUInt32LE(codeRva+sectionAlignment,opt+56);
  playable.writeInt32LE(codeRva-0x409932,0x408d2e);
  playable.writeInt32LE(codeRva+loadOffset-0x289d87,0x289183);
  // Game commands, including normal movement and undo, use the player action queue.
  playable[0x3744f0]=0xc3;
  playable.writeUInt32LE(playable.readUInt32LE(data+8)+32,data+8);
  return playable;
}

export async function attachNativePlaybackControls(game:ChildProcess,file:string,steps:number,labels:NativeReplayLabels=nativeReplayLabels){
  const pid=game.pid;
  if(!pid||!Number.isInteger(steps)||steps<1||steps>solutionStepLimit)throw Error(invalidHistory);
  const input=new Promise<void>((resolve,reject)=>{
    const error=()=>Error('无法为独立游戏窗口启动解法控制。');
    // Keep the encoded helper under Windows' process command-line length limit.
    const source=gzipSync(nativeReplayControls).toString('base64');
    const command=[
      "$ErrorActionPreference='Stop'",
      `$data=[IO.MemoryStream]::new([Convert]::FromBase64String('${source}'))`,
      "$reader=[IO.StreamReader]::new([IO.Compression.GZipStream]::new($data,[IO.Compression.CompressionMode]::Decompress))",
      "$source=$reader.ReadToEnd();$reader.Dispose()",
      "Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.dll','System.Windows.Forms.dll','System.Drawing.dll'",
      `[ReplayControls]::Run([int]$env:SSTAR_REPLAY_PID,$env:SSTAR_REPLAY_FILE,${steps},${mailboxRva},$env:SSTAR_REPLAY_STEP,$env:SSTAR_REPLAY_HELP)`,
    ].join('\r\n');
    const helper=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Sta','-EncodedCommand',Buffer.from(command,'utf16le').toString('base64')],{
      windowsHide:true,stdio:['ignore','pipe','ignore'],env:{...process.env,SSTAR_REPLAY_PID:String(pid),SSTAR_REPLAY_FILE:file,
        SSTAR_REPLAY_STEP:labels.step,SSTAR_REPLAY_HELP:labels.instructions},
    });
    let output='';
    const timeout=setTimeout(()=>{helper.kill();reject(error());},8000);
    const clear=()=>clearTimeout(timeout);
    helper.once('error',()=>{clear();reject(error());});
    helper.once('exit',()=>{clear();reject(error());});
    helper.stdout?.on('data',chunk=>{
      output+=chunk.toString();
      if(!output.includes('READY'))return;
      clear();helper.stdout?.destroy();helper.unref();resolve();
    });
    game.once('exit',()=>{if(helper.exitCode===null)helper.kill();});
  });
  await input;
}
