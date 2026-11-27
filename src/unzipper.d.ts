declare module 'unzipper/lib/Open/directory.js' {
  import type {Readable} from 'node:stream';
  interface Entry {
    pathBuffer:Buffer; type:'File'|'Directory'; flags:number; compressionMethod:number;
    compressedSize:number; uncompressedSize:number; crc32:number;
    offsetToLocalFileHeader:number; externalFileAttributes:number;
  }
  export default function openDirectory(source:{size():Promise<number>;stream(offset:number):Readable},options:{tailSize:number}):Promise<{files:Entry[]}>;
}
